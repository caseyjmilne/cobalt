<?php

namespace Cobalt\Tests\Unit\Frontend;

use Cobalt\Document\BuilderMode;
use Cobalt\Document\DocumentMigrator;
use Cobalt\Document\DocumentNormalizer;
use Cobalt\Document\DocumentRepository;
use Cobalt\Document\DocumentValidator;
use Cobalt\Document\OptionDocumentStorage;
use Cobalt\Elements\ElementTypes;
use Cobalt\Fonts\FontCache;
use Cobalt\Frontend\PageRenderer;
use Cobalt\Frontend\PreviewMode;
use Cobalt\Frontend\TestPage;
use Cobalt\Render\CssCompiler;
use Cobalt\Render\DocumentRenderer;
use Cobalt\Tests\Support\TestElements;
use PHPUnit\Framework\TestCase;

/**
 * ?cobalt_preview=1 on a Cobalt page: the preview for users who may edit it, the published page
 * for everyone else.
 */
class PreviewModeTest extends TestCase {

	private const PAGE_ID = 5;

	private const TEST_PAGE_ID = 7;

	/** @var string */
	private $fontDir;

	protected function tearDown(): void {
		exec( 'rm -rf ' . escapeshellarg( $this->fontDir ) );
	}

	protected function setUp(): void {
		cobalt_test_reset_post_meta();
		cobalt_test_reset_options();
		cobalt_test_reset_posts();
		$GLOBALS['cobalt_test_hooks']   = array();
		$GLOBALS['cobalt_test_nocache'] = false;
		$_GET                           = array();
		cobalt_test_add_post( self::PAGE_ID );
		cobalt_test_add_post( self::TEST_PAGE_ID );
		BuilderMode::enable( self::PAGE_ID );

		// Published "Live", then autosaved "Draft".
		$page = PageRendererTest::repository( self::PAGE_ID );
		$page->savePreview( self::document( 'Live', '64px' ) );
		PageRendererTest::publisher()->publish( $page );
		$page->savePreview( self::document( 'Draft', '20px' ) );

		$test = self::testRepository();
		$test->savePreview( self::document( 'Test live', '64px' ) );
		PageRendererTest::publisher()->publish( $test );
		$test->savePreview( self::document( 'Test draft', '20px' ) );

		// Fonts are self-hosted: the "download" serves a stylesheet with one font file.
		$this->fontDir = sys_get_temp_dir() . '/cobalt-fonts-' . uniqid();
		$fonts         = new FontCache(
			$this->fontDir,
			'https://site.test/fonts',
			static fn( string $url ): ?string => 0 === strpos( $url, 'https://fonts.gstatic.com/' ) ? 'WOFF2' : "@font-face { src: url(https://fonts.gstatic.com/s/x.woff2); }"
		);
		( new PageRenderer( array( PageRendererTest::class, 'repository' ), DocumentRenderer::withDefaultElements(), new CssCompiler() ) )->useFonts( $fonts )->register();
		( new TestPage( self::testRepository(), DocumentRenderer::withDefaultElements(), new CssCompiler() ) )->register();
	}

	private static function testRepository(): DocumentRepository {
		$registry = ElementTypes::builtIn();
		return new DocumentRepository( new OptionDocumentStorage(), new DocumentValidator( $registry ), new DocumentMigrator(), new DocumentNormalizer( $registry ) );
	}

	private static function document( string $text, string $fontSize ): array {
		$document = TestElements::fixture( 'minimal' );
		$document['nodes']['n_title1']['props']['content']          = $text;
		$document['nodes']['n_title1']['styles']['base']['fontSize'] = $fontSize;
		return $document;
	}

	/** Runs the request: template_redirect, then the page's head, content and footer. */
	private function visit( int $pageId, ?string $slug = 'about' ): array {
		cobalt_test_set_request( $slug, $pageId, $pageId );
		$output = array();
		foreach ( array( 'template_redirect', 'wp_head', 'wp_footer' ) as $hook ) {
			ob_start();
			foreach ( $GLOBALS['cobalt_test_hooks'][ $hook ] ?? array() as $callbacks ) {
				foreach ( $callbacks as $callback ) {
					call_user_func( $callback );
				}
			}
			$output[ $hook ] = (string) ob_get_clean();
		}
		$output['content'] = apply_filters( 'the_content', '<p>Theme content</p>' );
		return $output;
	}

	public function testVisitorsGetThePublishedPage(): void {
		cobalt_test_log_out();

		$page = $this->visit( self::PAGE_ID );

		$this->assertStringContainsString( '>Live</h1>', $page['content'] );
		$this->assertStringContainsString( 'font-size: 64px', $page['wp_head'] );
		$this->assertSame( '', $page['wp_footer'] );
	}

	public function testLoggedOutWithTheArgumentGetsThePublishedPage(): void {
		cobalt_test_log_out();
		$_GET[ PreviewMode::QUERY_ARG ] = '1';

		$page = $this->visit( self::PAGE_ID );

		$this->assertStringContainsString( '>Live</h1>', $page['content'] );
		$this->assertStringNotContainsString( 'Draft', $page['content'] );
		$this->assertSame( '', $page['wp_footer'], 'No preview bar' );
		$this->assertFalse( $GLOBALS['cobalt_test_nocache'] );
	}

	public function testAUserWhoCannotEditThePageGetsThePublishedPage(): void {
		cobalt_test_set_caps( array( 'read', 'edit_post:99' ) );
		$_GET[ PreviewMode::QUERY_ARG ] = '1';

		$this->assertStringContainsString( '>Live</h1>', $this->visit( self::PAGE_ID )['content'] );
		$this->assertFalse( $GLOBALS['cobalt_test_nocache'] );
	}

	public function testAnEditorWithTheArgumentGetsThePreview(): void {
		cobalt_test_set_caps( array( 'edit_post:' . self::PAGE_ID ) );
		$_GET[ PreviewMode::QUERY_ARG ] = '1';

		$page = $this->visit( self::PAGE_ID );

		$this->assertStringContainsString( '>Draft</h1>', $page['content'] );
		// The CSS is the preview's, compiled for this request.
		$this->assertStringContainsString( 'font-size: 20px', $page['wp_head'] );
		$this->assertStringNotContainsString( 'font-size: 64px', $page['wp_head'] );
	}

	public function testThePreviewIsNeverCached(): void {
		cobalt_test_set_caps( array( 'edit_post:' . self::PAGE_ID ) );
		$_GET[ PreviewMode::QUERY_ARG ] = '1';

		$this->visit( self::PAGE_ID );

		$this->assertTrue( $GLOBALS['cobalt_test_nocache'] );
		$this->assertTrue( defined( 'DONOTCACHEPAGE' ) && DONOTCACHEPAGE );
	}

	public function testThePreviewShowsABarLinkingToThePublishedPage(): void {
		cobalt_test_set_caps( array( 'edit_post:' . self::PAGE_ID ) );
		$_GET[ PreviewMode::QUERY_ARG ] = '1';

		$bar = $this->visit( self::PAGE_ID )['wp_footer'];

		$this->assertStringContainsString( 'class="cobalt-preview-bar"', $bar );
		$this->assertStringContainsString( 'Preview mode — not live', $bar );
		$this->assertStringContainsString( 'position:fixed', $bar );
		$this->assertStringContainsString( 'href="http://site.test/?page_id=5"', $bar );
		$this->assertStringContainsString( 'View the published page', $bar );
	}

	public function testAnEditorWithoutTheArgumentGetsThePublishedPage(): void {
		cobalt_test_set_caps( array( 'edit_post:' . self::PAGE_ID ) );
		$_GET[ PreviewMode::QUERY_ARG ] = '0';

		$page = $this->visit( self::PAGE_ID );

		$this->assertStringContainsString( '>Live</h1>', $page['content'] );
		$this->assertSame( '', $page['wp_footer'] );
		$this->assertFalse( $GLOBALS['cobalt_test_nocache'] );
	}

	public function testThePublishedPageComesFromTheCompiledCache(): void {
		$repository = PageRendererTest::repository( self::PAGE_ID );
		$repository->saveCompiled( array( 'html' => '<p>From the cache</p>', 'css' => '.cached{}', 'fonts' => 'https://fonts.googleapis.com/css2?family=Lobster&display=swap', 'publishedAt' => 1 ) );
		cobalt_test_log_out();

		$page = $this->visit( self::PAGE_ID );

		$this->assertSame( '<div class="cobalt-document alignfull"><p>From the cache</p></div>', $page['content'] );
		$this->assertStringContainsString( '.cached{}', $page['wp_head'] );
		$this->assertStringContainsString( '<link rel="stylesheet" id="cobalt-fonts-css" href="https://site.test/fonts/' . md5( 'https://fonts.googleapis.com/css2?family=Lobster&display=swap' ) . '.css">', $page['wp_head'] );
		$this->assertStringNotContainsString( 'googleapis', $page['wp_head'], 'Visitors never contact Google' );
	}

	public function testACacheFromBeforeFontsIsRecompiled(): void {
		$repository = PageRendererTest::repository( self::PAGE_ID );
		$repository->saveCompiled( array( 'html' => '<p>Old cache</p>', 'css' => '.cached{}', 'publishedAt' => 1 ) );
		cobalt_test_log_out();

		$page = $this->visit( self::PAGE_ID );

		$this->assertStringContainsString( '>Live</h1>', $page['content'] );
		$this->assertStringNotContainsString( 'cobalt-fonts-css', $page['wp_head'], 'The page uses no Google font' );
	}

	public function testANeverPublishedPageShowsTheThemeOutputToVisitorsAndThePreviewToEditors(): void {
		cobalt_test_add_post( 6 );
		BuilderMode::enable( 6 );
		PageRendererTest::repository( 6 )->savePreview( self::document( 'Unpublished', '20px' ) );

		cobalt_test_log_out();
		$page = $this->visit( 6 );
		$this->assertSame( '<p>Theme content</p>', $page['content'] );
		$this->assertSame( '', $page['wp_head'] );

		cobalt_test_set_caps( array( 'edit_post:6' ) );
		$_GET[ PreviewMode::QUERY_ARG ] = '1';
		$page = $this->visit( 6 );
		$this->assertStringContainsString( '>Unpublished</h1>', $page['content'] );
		$this->assertStringContainsString( 'Not published yet', $page['wp_footer'] );
	}

	public function testTheTestPagePreviewNeedsManageOptions(): void {
		$_GET[ PreviewMode::QUERY_ARG ] = '1';

		cobalt_test_set_caps( array( 'edit_post:' . self::TEST_PAGE_ID ) );
		$this->assertStringContainsString( '>Test live</h1>', $this->visit( self::TEST_PAGE_ID, 'test' )['content'] );

		cobalt_test_set_caps( array( 'manage_options' ) );
		$page = $this->visit( self::TEST_PAGE_ID, 'test' );
		$this->assertStringContainsString( '>Test draft</h1>', $page['content'] );
		$this->assertStringContainsString( 'cobalt-preview-bar', $page['wp_footer'] );
	}

	public function testPreviewUrls(): void {
		$this->assertSame( 'http://site.test/?page_id=5&cobalt_preview=1', PreviewMode::url( 'http://site.test/?page_id=5' ) );
		$this->assertSame( 'http://site.test/about/?cobalt_preview=1', PreviewMode::url( 'http://site.test/about/' ) );
	}
}
