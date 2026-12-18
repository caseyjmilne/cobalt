<?php

namespace Cobalt\Tests\Unit\Classes;

use Cobalt\Classes\ClassRepository;
use Cobalt\Classes\ClassUsageIndex;
use Cobalt\Document\BuilderMode;
use Cobalt\Document\DocumentMigrator;
use Cobalt\Document\DocumentNormalizer;
use Cobalt\Document\DocumentRepository;
use Cobalt\Document\DocumentValidator;
use Cobalt\Document\PostMetaDocumentStorage;
use Cobalt\Document\Publisher;
use Cobalt\Elements\DefaultElements;
use Cobalt\Frontend\PageRenderer;
use Cobalt\Frontend\PreviewMode;
use Cobalt\Render\CssCompiler;
use Cobalt\Render\DocumentRenderer;
use Cobalt\Tests\Support\TestElements;
use PHPUnit\Framework\TestCase;

/**
 * Class styles (and their states) reach the front end: drafts in preview mode, published styles
 * on the live site, which is recompiled when a shared class is published from another page.
 */
class ClassCssTest extends TestCase {

	private const PAGE_A = 5;

	private const PAGE_B = 6;

	private ClassRepository $classes;

	private Publisher $publisher;

	protected function setUp(): void {
		cobalt_test_reset_posts();
		cobalt_test_reset_post_meta();
		cobalt_test_reset_options();
		$GLOBALS['cobalt_test_hooks'] = array();
		$_GET                         = array();
		cobalt_test_add_post( self::PAGE_A );
		cobalt_test_add_post( self::PAGE_B );
		BuilderMode::enable( self::PAGE_A );
		BuilderMode::enable( self::PAGE_B );

		$this->classes   = new ClassRepository( new DocumentNormalizer( DefaultElements::registry() ) );
		$this->publisher = new Publisher(
			$this->classes,
			DocumentRenderer::withDefaultElements(),
			new CssCompiler(),
			function ( $documentId ) {
				return is_int( $documentId ) ? $this->page( $documentId ) : null;
			}
		);
	}

	public function page( int $id ): DocumentRepository {
		$registry = DefaultElements::registry();
		return new DocumentRepository( new PostMetaDocumentStorage( $id ), new DocumentValidator( $registry, $this->classes ), new DocumentMigrator(), new DocumentNormalizer( $registry ), new ClassUsageIndex() );
	}

	private static function documentWith( array $classIds ): array {
		$document = TestElements::fixture( 'minimal' );
		$document['nodes']['n_title1']['classes'] = array_map( 'strval', $classIds );
		return $document;
	}

	private function cardClass( string $color, string $hover ): int {
		$id = $this->classes->create( 'card' );
		$this->classes->updateStyles( $id, array( 'base' => array( 'color' => $color ), 'states' => array( 'hover' => array( 'base' => array( 'color' => $hover ) ) ) ) );
		return $id;
	}

	private function liveCss( int $page ): string {
		return $this->page( $page )->loadCompiled()['css'];
	}

	public function testThePublishedPageHasItsClassesAndTheirStates(): void {
		$card = $this->cardClass( 'red', 'blue' );
		$this->page( self::PAGE_A )->savePreview( self::documentWith( array( $card ) ) );
		$this->publisher->publish( $this->page( self::PAGE_A ) );

		$css = $this->liveCss( self::PAGE_A );
		$this->assertMatchesRegularExpression( '/\.co-n_title1 \{\n(  [^\n]+\n)*  color: red;\n/', $css );
		$this->assertStringContainsString( ".co-n_title1:hover {\n  color: blue;\n}", $css );
	}

	public function testClassDraftsStayOutOfTheLivePageAndShowInPreviewMode(): void {
		$card = $this->cardClass( 'red', 'blue' );
		$this->page( self::PAGE_A )->savePreview( self::documentWith( array( $card ) ) );
		$this->publisher->publish( $this->page( self::PAGE_A ) );
		$this->classes->updateStyles( $card, array( 'base' => array( 'color' => 'green' ) ) );

		$this->assertStringContainsString( 'color: red', $this->liveCss( self::PAGE_A ) );

		$view = new PageRenderer( array( $this, 'page' ), DocumentRenderer::withDefaultElements(), new CssCompiler(), $this->classes );
		cobalt_test_set_request( 'about', self::PAGE_A, self::PAGE_A );

		cobalt_test_log_out();
		$this->assertStringContainsString( 'color: red', $view->output()['css'] );

		cobalt_test_set_caps( array( 'edit_post:' . self::PAGE_A ) );
		$_GET[ PreviewMode::QUERY_ARG ] = '1';
		$preview = new PageRenderer( array( $this, 'page' ), DocumentRenderer::withDefaultElements(), new CssCompiler(), $this->classes );
		$this->assertStringContainsString( 'color: green', $preview->output()['css'] );
		$this->assertStringNotContainsString( ':hover', $preview->output()['css'], 'The draft has no hover any more' );
	}

	public function testPublishingASharedClassRecompilesTheOtherLivePages(): void {
		$card = $this->cardClass( 'red', 'blue' );
		foreach ( array( self::PAGE_A, self::PAGE_B ) as $page ) {
			$this->page( $page )->savePreview( self::documentWith( array( $card ) ) );
			$this->publisher->publish( $this->page( $page ) );
		}

		$this->classes->updateStyles( $card, array( 'base' => array( 'color' => 'green' ) ) );
		$this->publisher->publish( $this->page( self::PAGE_A ) );

		$this->assertStringContainsString( 'color: green', $this->liveCss( self::PAGE_A ) );
		$this->assertStringContainsString( 'color: green', $this->liveCss( self::PAGE_B ), 'Page B shows the published class too' );
	}

	public function testADeletedClassStillStylesTheLivePage(): void {
		$card = $this->cardClass( 'red', 'blue' );
		$this->page( self::PAGE_A )->savePreview( self::documentWith( array( $card ) ) );
		$this->publisher->publish( $this->page( self::PAGE_A ) );
		$this->page( self::PAGE_A )->savePreview( self::documentWith( array() ) );
		$this->classes->delete( $card );

		$this->assertTrue( $this->classes->isDeleted( $card ) );
		$this->assertSame( array( (string) $card => array( 'base' => array( 'color' => 'red' ), 'states' => array( 'hover' => array( 'base' => array( 'color' => 'blue' ) ) ) ) ), $this->classes->stylesFor( $this->page( self::PAGE_A )->loadPublished(), false ) );
	}
}
