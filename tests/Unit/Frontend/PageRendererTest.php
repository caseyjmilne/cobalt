<?php

namespace Cobalt\Tests\Unit\Frontend;

use Cobalt\Classes\ClassRepository;
use Cobalt\Document\BuilderMode;
use Cobalt\Document\DocumentMigrator;
use Cobalt\Document\DocumentNormalizer;
use Cobalt\Document\DocumentRepository;
use Cobalt\Document\DocumentValidator;
use Cobalt\Document\PostMetaDocumentStorage;
use Cobalt\Document\Publisher;
use Cobalt\Elements\ElementTypes;
use Cobalt\Frontend\PageRenderer;
use Cobalt\Render\CssCompiler;
use Cobalt\Render\DocumentRenderer;
use Cobalt\Tests\Support\TestElements;
use PHPUnit\Framework\TestCase;

class PageRendererTest extends TestCase {

	private const PAGE_ID = 5;

	protected function setUp(): void {
		cobalt_test_reset_post_meta();
		cobalt_test_reset_posts();
		$GLOBALS['cobalt_test_hooks'] = array();
		cobalt_test_add_post( self::PAGE_ID );

		$_GET = array();
		self::repository( self::PAGE_ID )->savePreview( TestElements::fixture( 'minimal' ) );
		self::publisher()->publish( self::repository( self::PAGE_ID ) );
		BuilderMode::enable( self::PAGE_ID );

		( new PageRenderer( array( self::class, 'repository' ), DocumentRenderer::withDefaultElements(), new CssCompiler() ) )->register();
	}

	public static function publisher(): Publisher {
		return new Publisher( new ClassRepository( new DocumentNormalizer( ElementTypes::builtIn() ) ), DocumentRenderer::withDefaultElements(), new CssCompiler() );
	}

	public static function repository( int $id ): DocumentRepository {
		$registry = ElementTypes::builtIn();
		return new DocumentRepository( new PostMetaDocumentStorage( $id ), new DocumentValidator( $registry ), new DocumentMigrator(), new DocumentNormalizer( $registry ) );
	}

	private function content( string $original = '<p>Page content</p>' ): string {
		return apply_filters( 'the_content', $original );
	}

	private function head(): string {
		ob_start();
		foreach ( $GLOBALS['cobalt_test_hooks']['wp_head'] ?? array() as $callbacks ) {
			foreach ( $callbacks as $callback ) {
				call_user_func( $callback );
			}
		}
		return (string) ob_get_clean();
	}

	public function testShowsThePagesCobaltDocumentInPlaceOfItsContent(): void {
		cobalt_test_set_request( 'about', self::PAGE_ID, self::PAGE_ID );

		$this->assertSame( '<div class="cobalt-document alignfull"><div class="co-root"><section class="co-n_hero01"><h1 class="co-n_title1">Welcome</h1></section></div></div>', $this->content() );
		$this->assertStringStartsWith( '<style id="cobalt-document-css">', $this->head() );
	}

	public function testInBufferedPagesTheOutputGoesInAfterThePagesFilters(): void {
		cobalt_test_set_request( 'about', self::PAGE_ID, self::PAGE_ID );
		foreach ( $GLOBALS['cobalt_test_hooks']['template_redirect'] as $callbacks ) {
			foreach ( $callbacks as $callback ) {
				call_user_func( $callback );
			}
		}

		ob_start();
		ob_start( 'wp_finalize_template_enhancement_output_buffer' );
		$content = $this->content();
		// What a block theme's template pass does, e.g. wptexturize: it must not reach the output.
		echo str_replace( 'Welcome', 'Changed', $content ); // phpcs:ignore WordPress.Security.EscapeOutput.OutputNotEscaped
		ob_end_flush();
		$page = (string) ob_get_clean();

		$this->assertMatchesRegularExpression( '/^<div class="cobalt-document alignfull"><!--cobalt-document:[0-9a-f]{16}--><\/div>$/', $content );
		$this->assertSame( '<div class="cobalt-document alignfull"><div class="co-root"><section class="co-n_hero01"><h1 class="co-n_title1">Welcome</h1></section></div></div>', $page );
	}

	public function testLeavesPagesWithoutBuilderModeAlone(): void {
		cobalt_test_add_post( 6 );
		self::repository( 6 )->savePreview( TestElements::fixture( 'minimal' ) );
		self::publisher()->publish( self::repository( 6 ) );
		cobalt_test_set_request( 'contact', 6, 6 );

		$this->assertSame( '<p>Page content</p>', $this->content() );
		$this->assertSame( '', $this->head() );
	}

	public function testLeavesOtherPostsShownOnThePageAlone(): void {
		cobalt_test_set_request( 'about', self::PAGE_ID, 42 );

		$this->assertSame( '<p>Other post</p>', $this->content( '<p>Other post</p>' ) );
	}

	public function testLeavesArchivesAlone(): void {
		cobalt_test_set_request( null, 0, self::PAGE_ID );

		$this->assertSame( '<p>Page content</p>', $this->content() );
	}

	public function testIgnoresUnsupportedPostTypes(): void {
		cobalt_test_add_post( 8, 'post' );
		BuilderMode::enable( 8 );
		cobalt_test_set_request( null, 8, 8 );

		$this->assertSame( '<p>Page content</p>', $this->content() );
	}
}
