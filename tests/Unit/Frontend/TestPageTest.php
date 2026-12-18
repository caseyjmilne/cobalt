<?php

namespace Cobalt\Tests\Unit\Frontend;

use Cobalt\Document\BuilderMode;
use Cobalt\Document\DocumentMigrator;
use Cobalt\Document\DocumentNormalizer;
use Cobalt\Document\DocumentRepository;
use Cobalt\Document\DocumentValidator;
use Cobalt\Document\OptionDocumentStorage;
use Cobalt\Elements\DefaultElements;
use Cobalt\Frontend\TestPage;
use Cobalt\Render\CssCompiler;
use Cobalt\Render\DocumentRenderer;
use Cobalt\Tests\Support\TestElements;
use PHPUnit\Framework\TestCase;

class TestPageTest extends TestCase {

	private const TEST_PAGE_ID = 7;

	private DocumentRepository $repository;

	protected function setUp(): void {
		cobalt_test_reset_options();
		cobalt_test_reset_post_meta();
		$GLOBALS['cobalt_test_hooks'] = array();

		$registry         = DefaultElements::registry();
		$this->repository = new DocumentRepository( new OptionDocumentStorage(), new DocumentValidator( $registry ), new DocumentMigrator(), new DocumentNormalizer( $registry ) );
		$_GET = array();
		$this->repository->savePreview( TestElements::fixture( 'minimal' ) );
		PageRendererTest::publisher()->publish( $this->repository );

		( new TestPage( $this->repository, DocumentRenderer::withDefaultElements(), new CssCompiler() ) )->register();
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

	public function testReplacesTheTestPageContentWithTheSavedDocument(): void {
		cobalt_test_set_request( 'test', self::TEST_PAGE_ID, self::TEST_PAGE_ID );

		$this->assertSame( '<div class="cobalt-document alignfull"><div class="co-root"><section class="co-n_hero01"><h1 class="co-n_title1">Welcome</h1></section></div></div>', $this->content() );
	}

	public function testPrintsTheDocumentCssInTheHead(): void {
		cobalt_test_set_request( 'test', self::TEST_PAGE_ID, self::TEST_PAGE_ID );

		$head = $this->head();

		$this->assertStringStartsWith( '<style id="cobalt-document-css">', $head );
		$this->assertStringContainsString( "@media (min-width: 768px) {\n  .co-hero01.co-hero01 {", str_replace( 'co-n_', 'co-', $head ) );
		$this->assertStringContainsString( "@media (max-width: 767px) {", $head );
	}

	public function testShowsTheLatestPublish(): void {
		$document = TestElements::fixture( 'minimal' );
		$document['nodes']['n_title1']['props']['content'] = 'Saved <em>later</em>';
		$this->repository->savePreview( $document );
		PageRendererTest::publisher()->publish( $this->repository );
		cobalt_test_set_request( 'test', self::TEST_PAGE_ID, self::TEST_PAGE_ID );

		$this->assertStringContainsString( '<h1 class="co-n_title1">Saved <em>later</em></h1>', $this->content() );
	}

	public function testLeavesOtherPagesAlone(): void {
		cobalt_test_set_request( 'about', 9, 9 );

		$this->assertSame( '<p>Page content</p>', $this->content() );
		$this->assertSame( '', $this->head() );
	}

	public function testLeavesOtherPostsShownOnTheTestPageAlone(): void {
		// E.g. a "latest posts" block on the test page renders another post's content.
		cobalt_test_set_request( 'test', self::TEST_PAGE_ID, 42 );

		$this->assertSame( '<p>Other post</p>', $this->content( '<p>Other post</p>' ) );
	}

	public function testTheSlugCanBeChanged(): void {
		add_filter(
			'cobalt_test_page_slug',
			function () {
				return 'builder-preview';
			}
		);

		cobalt_test_set_request( 'test', self::TEST_PAGE_ID, self::TEST_PAGE_ID );
		$this->assertSame( '<p>Page content</p>', $this->content() );

		cobalt_test_set_request( 'builder-preview', self::TEST_PAGE_ID, self::TEST_PAGE_ID );
		$this->assertStringStartsWith( '<div class="cobalt-document alignfull"><div class="co-root">', $this->content() );
	}

	public function testDefersToTheTestPagesOwnCobaltDocument(): void {
		// The test page edited with Cobalt as a page: PageRenderer shows its own document.
		BuilderMode::enable( self::TEST_PAGE_ID );
		cobalt_test_set_request( 'test', self::TEST_PAGE_ID, self::TEST_PAGE_ID );

		$this->assertSame( '<p>Page content</p>', $this->content() );
		$this->assertSame( '', $this->head() );
	}
}
