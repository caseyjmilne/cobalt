<?php

namespace Cobalt\Tests\Unit\Classes;

use Cobalt\Classes\ClassPostType;
use Cobalt\Classes\ClassRepository;
use Cobalt\Classes\ClassUsageIndex;
use Cobalt\Document\DocumentMigrator;
use Cobalt\Document\DocumentNormalizer;
use Cobalt\Document\DocumentRepository;
use Cobalt\Document\DocumentValidator;
use Cobalt\Document\PostMetaDocumentStorage;
use Cobalt\Document\PostMetaHistoryStorage;
use Cobalt\Document\Publisher;
use Cobalt\Elements\DefaultElements;
use Cobalt\Render\CssCompiler;
use Cobalt\Render\DocumentRenderer;
use Cobalt\Rest\ClassesController;
use Cobalt\Tests\Support\RestDispatcher;
use Cobalt\Tests\Support\TestElements;
use PHPUnit\Framework\TestCase;

/**
 * Class changes made in the editor (styles, renames, deletes) stay drafts until a page that uses
 * the class is published.
 */
class ClassStagingTest extends TestCase {

	private const PAGE_A = 5;

	private const PAGE_B = 6;

	private ClassRepository $classes;

	private Publisher $publisher;

	protected function setUp(): void {
		cobalt_test_reset_posts();
		cobalt_test_reset_post_meta();
		cobalt_test_reset_options();
		$GLOBALS['cobalt_test_routes'] = array();
		cobalt_test_add_post( self::PAGE_A );
		cobalt_test_add_post( self::PAGE_B );
		cobalt_test_set_caps( array( 'manage_options' ) );

		$this->classes   = new ClassRepository( new DocumentNormalizer( DefaultElements::registry() ) );
		$this->publisher = new Publisher( $this->classes, DocumentRenderer::withDefaultElements(), new CssCompiler() );
		( new ClassesController( $this->classes, new ClassUsageIndex() ) )->register_routes();
	}

	private function page( int $id ): DocumentRepository {
		$registry = DefaultElements::registry();
		return new DocumentRepository( new PostMetaDocumentStorage( $id ), new DocumentValidator( $registry, $this->classes ), new DocumentMigrator(), new DocumentNormalizer( $registry ), new ClassUsageIndex() );
	}

	private static function documentWith( array $classIds ): array {
		$document = TestElements::fixture( 'minimal' );
		$document['nodes']['n_title1']['classes'] = array_map( 'strval', $classIds );
		return $document;
	}

	/** Autosaves the page with these classes, then publishes it. */
	private function publishPage( int $page, array $classIds ): void {
		$this->assertSame( array(), $this->page( $page )->savePreview( self::documentWith( $classIds ) ) );
		$this->assertArrayNotHasKey( 'errors', $this->publisher->publish( $this->page( $page ) ) );
	}

	/** A class with red styles, used and published on page A. */
	private function liveClass( string $name = 'card' ): int {
		$id = $this->classes->create( $name );
		$this->classes->updateStyles( $id, array( 'base' => array( 'color' => 'red' ) ) );
		$this->publishPage( self::PAGE_A, array( $id ) );
		return $id;
	}

	private static function batch( array $body ): array {
		return RestDispatcher::dispatch( 'PUT', '/cobalt/v1/classes', $body );
	}

	private function exists( int $id ): bool {
		$post = get_post( $id );
		return null !== $post && ClassPostType::POST_TYPE === $post->post_type;
	}

	// Styles.

	public function testStyleEditsWaitForPublish(): void {
		$id = $this->liveClass();

		self::batch( array( 'updated' => array( array( 'id' => $id, 'styles' => array( 'base' => array( 'color' => 'blue' ) ) ) ) ) );

		$this->assertSame( 'red', $this->classes->find( $id, false )['styles']['base']['color'] );
		$this->assertSame( 'blue', $this->classes->find( $id )['styles']['base']['color'] );
		$this->assertTrue( $this->publisher->status( $this->page( self::PAGE_A ) )['hasUnpublished'] );

		$this->publisher->publish( $this->page( self::PAGE_A ) );
		$this->assertSame( 'blue', $this->classes->find( $id, false )['styles']['base']['color'] );
	}

	// Renames.

	public function testARenameIsADraftUntilPublished(): void {
		$id = $this->liveClass();

		$this->assertSame( 200, self::batch( array( 'updated' => array( array( 'id' => $id, 'name' => 'card-lg' ) ) ) )['status'] );

		$this->assertSame( 'card', get_post( $id )->post_title, 'The live name is unchanged' );
		$this->assertSame( 'card', $this->classes->find( $id, false )['name'] );
		$this->assertSame( 'card-lg', $this->classes->find( $id )['name'] );
		$this->assertSame( array( array( 'id' => $id, 'name' => 'card-lg', 'order' => 0 ) ), $this->classes->all() );
		$this->assertTrue( $this->classes->hasUnpublishedChanges( $id ) );

		$this->publisher->publish( $this->page( self::PAGE_A ) );

		$this->assertSame( 'card-lg', get_post( $id )->post_title );
		$this->assertSame( '', get_post_meta( $id, ClassRepository::NAME_PREVIEW_META_KEY, true ) );
		$this->assertFalse( $this->classes->hasUnpublishedChanges( $id ) );
	}

	public function testRenamingBackToTheLiveNameLeavesNothingToPublish(): void {
		$id = $this->liveClass();
		$this->classes->rename( $id, 'card-lg' );
		$this->classes->rename( $id, 'card' );

		$this->assertFalse( $this->classes->hasUnpublishedChanges( $id ) );
	}

	public function testDraftAndLiveNamesAreBothReserved(): void {
		$card  = $this->liveClass( 'card' );
		$other = $this->classes->create( 'other' );
		$this->classes->rename( $card, 'card-lg' );

		// "card" is still live, "card-lg" is card's draft.
		$this->assertSame( 422, self::batch( array( 'updated' => array( array( 'id' => $other, 'name' => 'card' ) ) ) )['status'] );
		$this->assertSame( 422, self::batch( array( 'updated' => array( array( 'id' => $other, 'name' => 'card-lg' ) ) ) )['status'] );
		$this->assertSame( 422, self::batch( array( 'created' => array( array( 'tempId' => 'tmp_a', 'name' => 'card' ) ) ) )['status'] );

		// Once published, the old name is free.
		$this->publisher->publish( $this->page( self::PAGE_A ) );
		$this->assertSame( 200, self::batch( array( 'updated' => array( array( 'id' => $other, 'name' => 'card' ) ) ) )['status'] );
	}

	// Deletes.

	public function testANeverPublishedClassIsDeletedRightAway(): void {
		$id = $this->classes->create( 'draft-only' );

		self::batch( array( 'deleted' => array( $id ) ) );

		$this->assertFalse( $this->exists( $id ) );
	}

	public function testDeletingALiveClassKeepsItForThePublishedPage(): void {
		$id = $this->liveClass();
		// The editor takes the class off the page (autosave), then deletes it.
		$this->page( self::PAGE_A )->savePreview( self::documentWith( array() ) );

		$this->assertSame( 200, self::batch( array( 'deleted' => array( $id ) ) )['status'] );

		$this->assertTrue( $this->exists( $id ) );
		$this->assertSame( array( 'id' => $id, 'name' => 'card', 'order' => 0, 'styles' => array( 'base' => array( 'color' => 'red' ) ) ), $this->classes->find( $id, false ) );
		// Gone from the editor.
		$this->assertNull( $this->classes->find( $id ) );
		$this->assertSame( array(), $this->classes->all() );
		$this->assertSame( array(), RestDispatcher::dispatch( 'GET', "/cobalt/v1/classes/styles?ids=$id" )['body'] );
		$this->assertSame( array( 'nodes.n_title1.classes[0]' ), array_column( $this->page( self::PAGE_B )->savePreview( self::documentWith( array( $id ) ) ), 'path' ) );
		// The live page still lists it.
		$this->assertSame( array( (string) $id ), $this->page( self::PAGE_A )->loadPublished()['nodes']['n_title1']['classes'] );
	}

	public function testADeletedClassIsRemovedOnceNoPublishedPageUsesIt(): void {
		$id = $this->liveClass();
		$this->publishPage( self::PAGE_B, array( $id ) );
		$this->page( self::PAGE_A )->savePreview( self::documentWith( array() ) );
		$this->page( self::PAGE_B )->savePreview( self::documentWith( array() ) );
		self::batch( array( 'deleted' => array( $id ) ) );

		// Page A goes live without it; page B is still live with it.
		$this->publisher->publish( $this->page( self::PAGE_A ) );
		$this->assertTrue( $this->exists( $id ) );
		$this->assertSame( array( self::PAGE_B ), ClassUsageIndex::publishedDocumentsUsing( $id ) );

		$this->publisher->publish( $this->page( self::PAGE_B ) );
		$this->assertFalse( $this->exists( $id ) );
	}

	public function testAPublishedClassNoLivePageUsesIsDeletedRightAway(): void {
		$id = $this->liveClass();
		$this->publishPage( self::PAGE_A, array() );
		$this->assertSame( array(), ClassUsageIndex::publishedDocumentsUsing( $id ) );

		self::batch( array( 'deleted' => array( $id ) ) );

		$this->assertFalse( $this->exists( $id ) );
	}

	public function testAClassWithoutAPublishedUsageRecordIsKept(): void {
		// Published before published usage was recorded.
		$id = $this->classes->create( 'old' );
		$this->classes->updateStyles( $id, array( 'base' => array( 'color' => 'red' ) ), false );
		$this->classes->delete( $id );

		$this->publishPage( self::PAGE_A, array() );

		$this->assertTrue( $this->exists( $id ) );
		$this->assertTrue( $this->classes->isDeleted( $id ) );
	}

	public function testUndoingADeleteBringsTheSameClassBack(): void {
		$id = $this->liveClass();
		$this->page( self::PAGE_A )->savePreview( self::documentWith( array() ) );
		self::batch( array( 'deleted' => array( $id ) ) );

		// The editor sends the class again under its old id.
		$response = self::batch( array( 'created' => array( array( 'tempId' => (string) $id, 'name' => 'card', 'styles' => array( 'base' => array( 'color' => 'green' ) ) ) ) ) );

		$this->assertSame( 200, $response['status'] );
		$this->assertSame( array( (string) $id => $id ), $response['body']['idMap'] );
		$this->assertFalse( $this->classes->isDeleted( $id ) );
		$this->assertSame( 'green', $this->classes->find( $id )['styles']['base']['color'] );
		$this->assertSame( 'red', $this->classes->find( $id, false )['styles']['base']['color'], 'Still a draft' );
	}

	public function testRevertToPublishedBringsBackTheLivePagesClasses(): void {
		$id = $this->liveClass();
		$this->page( self::PAGE_A )->savePreview( self::documentWith( array() ) );
		self::batch( array( 'deleted' => array( $id ) ) );

		$this->publisher->revert( $this->page( self::PAGE_A ), new PostMetaHistoryStorage( self::PAGE_A ), 1 );

		$this->assertFalse( $this->classes->isDeleted( $id ) );
		$this->assertSame( array(), $this->page( self::PAGE_A )->validatePreview() );
		$this->assertSame( 'card', $this->classes->find( $id )['name'] );
	}

	public function testAClassWithoutStylesIsPublishedWhenItsPageIs(): void {
		$id = $this->classes->create( 'empty' );
		$this->assertTrue( $this->classes->hasUnpublishedChanges( $id ) );

		$this->publishPage( self::PAGE_A, array( $id ) );

		$this->assertTrue( $this->classes->isPublished( $id ) );
		$this->assertFalse( $this->classes->hasUnpublishedChanges( $id ) );
	}

	public function testRevertToPublishedResetsTheLivePagesClassDrafts(): void {
		$card  = $this->liveClass( 'card' );
		$extra = $this->classes->create( 'extra' );
		$this->classes->updateStyles( $extra, array( 'base' => array( 'color' => 'pink' ) ) );
		// Draft changes: card restyled and renamed (from this page or another), extra added.
		self::batch( array( 'updated' => array( array( 'id' => $card, 'name' => 'card-lg', 'styles' => array( 'base' => array( 'color' => 'blue' ) ) ) ) ) );
		$this->page( self::PAGE_A )->savePreview( self::documentWith( array( $card, $extra ) ) );

		$this->publisher->revert( $this->page( self::PAGE_A ), new PostMetaHistoryStorage( self::PAGE_A ), 1 );

		$this->assertSame( array( 'id' => $card, 'name' => 'card', 'order' => 0, 'styles' => array( 'base' => array( 'color' => 'red' ) ) ), $this->classes->find( $card ) );
		$this->assertFalse( $this->classes->hasUnpublishedChanges( $card ) );
		$this->assertFalse( $this->publisher->status( $this->page( self::PAGE_A ) )['hasUnpublished'] );
		// A class the live page does not use keeps its draft.
		$this->assertSame( 'pink', $this->classes->find( $extra )['styles']['base']['color'] );
		// The live version is untouched.
		$this->assertSame( 'red', $this->classes->find( $card, false )['styles']['base']['color'] );
	}

	public function testDiscardingTheDraftOfANeverPublishedClassChangesNothing(): void {
		$id = $this->classes->create( 'new' );
		$this->classes->updateStyles( $id, array( 'base' => array( 'color' => 'pink' ) ) );

		$this->assertFalse( $this->classes->discardDraft( $id ) );
		$this->assertSame( 'pink', $this->classes->find( $id )['styles']['base']['color'] );
	}
}
