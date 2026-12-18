<?php

namespace Cobalt\Tests\Unit\Rest;

use Cobalt\Classes\ClassRepository;
use Cobalt\Classes\ClassUsageIndex;
use Cobalt\Document\DocumentJson;
use Cobalt\Document\DocumentMigrator;
use Cobalt\Document\DocumentNormalizer;
use Cobalt\Document\DocumentRepository;
use Cobalt\Document\DocumentValidator;
use Cobalt\Document\HistoryStorage;
use Cobalt\Document\OptionDocumentStorage;
use Cobalt\Document\OptionHistoryStorage;
use Cobalt\Document\PostMetaDocumentStorage;
use Cobalt\Document\PostMetaHistoryStorage;
use Cobalt\Document\Publisher;
use Cobalt\Elements\DefaultElements;
use Cobalt\Render\CssCompiler;
use Cobalt\Render\DocumentRenderer;
use Cobalt\Rest\PublishController;
use Cobalt\Tests\Support\RestDispatcher;
use Cobalt\Tests\Support\TestElements;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\TestCase;

class PublishControllerTest extends TestCase {

	private const PAGE_ID = 5;

	private ClassRepository $classes;

	protected function setUp(): void {
		cobalt_test_reset_posts();
		cobalt_test_reset_post_meta();
		cobalt_test_reset_options();
		$GLOBALS['cobalt_test_routes'] = array();
		cobalt_test_add_post( self::PAGE_ID );
		cobalt_test_add_post( 6 );
		cobalt_test_set_caps( array( 'manage_options', 'edit_post:' . self::PAGE_ID, 'edit_post:6' ) );

		$this->classes = new ClassRepository( new DocumentNormalizer( DefaultElements::registry(), TestElements::UPLOADS_URL ) );
		$publisher     = new Publisher( $this->classes, DocumentRenderer::withDefaultElements(), new CssCompiler() );
		( new PublishController( array( $this, 'repository' ), array( self::class, 'history' ), $publisher ) )->register_routes();
	}

	/** As wired in cobalt.php: "test" is the test document, else a page. */
	public function repository( string $id ): DocumentRepository {
		$registry = DefaultElements::registry();
		return new DocumentRepository(
			'test' === $id ? new OptionDocumentStorage() : new PostMetaDocumentStorage( (int) $id ),
			new DocumentValidator( $registry, $this->classes ),
			new DocumentMigrator(),
			new DocumentNormalizer( $registry, TestElements::UPLOADS_URL ),
			new ClassUsageIndex()
		);
	}

	public static function history( string $id ): HistoryStorage {
		return 'test' === $id ? new OptionHistoryStorage() : new PostMetaHistoryStorage( (int) $id );
	}

	private static function route( $id, string $action ): string {
		return "/cobalt/v1/documents/$id/$action";
	}

	/** The raw stored value of a document slot. */
	private static function raw( $id, string $slot ): ?string {
		if ( 'test' === $id ) {
			$value = $GLOBALS['cobalt_test_options'][ ( new OptionDocumentStorage() )->optionName( $slot ) ] ?? null;
		} else {
			$value = $GLOBALS['cobalt_test_post_meta'][ $id ][ PostMetaDocumentStorage::KEYS[ $slot ] ] ?? null;
		}
		return null === $value ? null : (string) $value;
	}

	private static function classPublished( int $id ): ?string {
		return $GLOBALS['cobalt_test_post_meta'][ $id ][ ClassRepository::DATA_META_KEY ] ?? null;
	}

	/** A document with these classes on its title. */
	private static function documentWith( array $classIds, string $text = 'Welcome' ): array {
		$document = TestElements::fixture( 'minimal' );
		$document['nodes']['n_title1']['classes'] = array_map( 'strval', $classIds );
		$document['nodes']['n_title1']['props']['content'] = $text;
		return $document;
	}

	/** A class with a draft (and, with $published, the same styles published). */
	private function makeClass( string $name, string $color, ?string $published = null ): int {
		$id = $this->classes->create( $name );
		$this->classes->updateStyles( $id, array( 'base' => array( 'color' => $color ) ) );
		if ( null !== $published ) {
			$this->classes->updateStyles( $id, array( 'base' => array( 'color' => $published ) ), false );
		}
		return $id;
	}

	/**
	 * @return array<string, array{int|string}>
	 */
	public static function documents(): array {
		return array(
			'a page'            => array( self::PAGE_ID ),
			'the test document' => array( 'test' ),
		);
	}

	// Permissions.

	#[DataProvider( 'documents' )]
	public function testRequestsWithoutAUserAre401( $id ): void {
		$this->repository( (string) $id )->savePreview( self::documentWith( array() ) );
		cobalt_test_log_out();

		foreach ( array( array( 'POST', 'publish' ), array( 'GET', 'publish-impact' ), array( 'POST', 'revert' ) ) as list( $method, $action ) ) {
			$this->assertSame( 401, RestDispatcher::dispatch( $method, self::route( $id, $action ) )['status'], $action );
		}
		$this->assertNull( self::raw( $id, 'published' ) );
	}

	public function testUsersWhoCannotEditThePageAre403(): void {
		cobalt_test_set_caps( array( 'edit_posts', 'edit_post:6' ) );

		$this->assertSame( 403, RestDispatcher::dispatch( 'POST', self::route( self::PAGE_ID, 'publish' ) )['status'] );
		$this->assertSame( 403, RestDispatcher::dispatch( 'GET', self::route( self::PAGE_ID, 'publish-impact' ) )['status'] );
	}

	public function testTheTestDocumentNeedsManageOptions(): void {
		cobalt_test_set_caps( array( 'edit_posts', 'edit_post:' . self::PAGE_ID ) );
		$this->assertSame( 403, RestDispatcher::dispatch( 'POST', self::route( 'test', 'publish' ) )['status'] );
	}

	public function testAnUnsupportedPostIs404(): void {
		cobalt_test_add_post( 8, 'attachment' );
		cobalt_test_set_caps( array( 'edit_post:8' ) );
		$this->assertSame( 404, RestDispatcher::dispatch( 'POST', self::route( 8, 'publish' ) )['status'] );
		$this->assertSame( 404, RestDispatcher::dispatch( 'POST', '/cobalt/v1/documents/other/publish' )['status'] );
	}

	// Publish.

	#[DataProvider( 'documents' )]
	public function testPublishCopiesThePreviewExactlyAndPublishesItsClasses( $id ): void {
		$used   = $this->makeClass( 'card', 'red' );
		$unused = $this->makeClass( 'other', 'blue' );
		$this->repository( (string) $id )->savePreview( self::documentWith( array( $used ) ) );

		$response = RestDispatcher::dispatch( 'POST', self::route( $id, 'publish' ) );

		$this->assertSame( 200, $response['status'] );
		$this->assertSame( array( $used ), $response['body']['publishedClasses'] );
		$this->assertSame( (int) self::raw( $id, 'published_at' ), $response['body']['publishedAt'] );

		$this->assertSame( self::raw( $id, 'preview' ), self::raw( $id, 'published' ) );
		$this->assertSame( array( 'base' => array( 'color' => 'red' ) ), json_decode( self::classPublished( $used ), true ) );
		$this->assertNull( self::classPublished( $unused ), 'Classes the document does not use stay unpublished' );
		$this->assertFalse( $this->repository( (string) $id )->status()['hasUnpublished'] );
	}

	#[DataProvider( 'documents' )]
	public function testPublishRecompilesThePublishedCache( $id ): void {
		$this->repository( (string) $id )->savePreview( self::documentWith( array(), 'Live <em>now</em>' ) );

		$response = RestDispatcher::dispatch( 'POST', self::route( $id, 'publish' ) );

		$compiled = json_decode( self::raw( $id, 'compiled' ), true );
		$this->assertStringContainsString( '<h1 class="co-n_title1">Live <em>now</em></h1>', $compiled['html'] );
		$this->assertStringContainsString( '.co-n_title1 {', $compiled['css'] );
		$this->assertSame( $response['body']['publishedAt'], $compiled['publishedAt'] );
		$this->assertSame( $compiled, $this->repository( (string) $id )->loadCompiled() );
	}

	#[DataProvider( 'documents' )]
	public function testAnInvalidPreviewPublishesNothing( $id ): void {
		$class = $this->makeClass( 'card', 'red' );
		$this->repository( (string) $id )->savePreview( self::documentWith( array( $class ), 'Live' ) );
		RestDispatcher::dispatch( 'POST', self::route( $id, 'publish' ) );
		$this->classes->updateStyles( $class, array( 'base' => array( 'color' => 'green' ) ) );

		// A preview that no longer validates: its class was deleted since the autosave.
		$other = $this->makeClass( 'other', 'blue' );
		$this->repository( (string) $id )->savePreview( self::documentWith( array( $class, $other ), 'Draft' ) );
		$this->classes->delete( $other );
		$before = array( $GLOBALS['cobalt_test_post_meta'], $GLOBALS['cobalt_test_options'] );

		$response = RestDispatcher::dispatch( 'POST', self::route( $id, 'publish' ) );

		$this->assertSame( 422, $response['status'] );
		$this->assertSame( array( 'nodes.n_title1.classes[1]' ), array_column( $response['body']['errors'], 'path' ) );
		$this->assertSame( $before, array( $GLOBALS['cobalt_test_post_meta'], $GLOBALS['cobalt_test_options'] ) );
		$this->assertSame( 'Live', $this->repository( (string) $id )->loadPublished()['nodes']['n_title1']['props']['content'] );
		$this->assertSame( array( 'base' => array( 'color' => 'red' ) ), json_decode( self::classPublished( $class ), true ) );
	}

	#[DataProvider( 'documents' )]
	public function testPublishIs409WhenNothingWasSaved( $id ): void {
		$response = RestDispatcher::dispatch( 'POST', self::route( $id, 'publish' ) );

		$this->assertSame( 409, $response['status'] );
		$this->assertSame( 'cobalt_nothing_to_publish', $response['body']['code'] );
		$this->assertNull( self::raw( $id, 'published' ) );
	}

	// Impact.

	public function testImpactListsOnlyChangedClassesThatOtherDocumentsUse(): void {
		$changedShared   = $this->makeClass( 'changed-shared', 'red', 'blue' );
		$changedOnlyHere = $this->makeClass( 'changed-only-here', 'red', 'blue' );
		$unchangedShared = $this->makeClass( 'unchanged-shared', 'red', 'red' );
		$neverPublished  = $this->makeClass( 'new-shared', 'red' );

		$this->repository( (string) self::PAGE_ID )->savePreview( self::documentWith( array( $changedShared, $changedOnlyHere, $unchangedShared, $neverPublished ) ) );
		$this->repository( '6' )->savePreview( self::documentWith( array( $changedShared, $unchangedShared, $neverPublished ) ) );
		$this->repository( 'test' )->savePreview( self::documentWith( array( $changedShared ) ) );

		$response = RestDispatcher::dispatch( 'GET', self::route( self::PAGE_ID, 'publish-impact' ) );

		$this->assertSame( 200, $response['status'] );
		$this->assertSame(
			array(
				'classes' => array(
					array( 'id' => $changedShared, 'name' => 'changed-shared', 'otherDocuments' => array( 6, OptionDocumentStorage::OPTION_KEY ) ),
					array( 'id' => $neverPublished, 'name' => 'new-shared', 'otherDocuments' => array( 6 ) ),
				),
			),
			$response['body']
		);
	}

	public function testImpactIsEmptyAfterPublishing(): void {
		$shared = $this->makeClass( 'card', 'red', 'blue' );
		$this->repository( (string) self::PAGE_ID )->savePreview( self::documentWith( array( $shared ) ) );
		$this->repository( '6' )->savePreview( self::documentWith( array( $shared ) ) );
		RestDispatcher::dispatch( 'POST', self::route( self::PAGE_ID, 'publish' ) );

		$this->assertSame( array( 'classes' => array() ), RestDispatcher::dispatch( 'GET', self::route( self::PAGE_ID, 'publish-impact' ) )['body'] );
	}

	// Revert.

	#[DataProvider( 'documents' )]
	public function testRevertIs409WhenNeverPublished( $id ): void {
		$this->repository( (string) $id )->savePreview( self::documentWith( array(), 'Draft' ) );
		$preview = self::raw( $id, 'preview' );

		$response = RestDispatcher::dispatch( 'POST', self::route( $id, 'revert' ) );

		$this->assertSame( 409, $response['status'] );
		$this->assertSame( 'cobalt_never_published', $response['body']['code'] );
		$this->assertSame( $preview, self::raw( $id, 'preview' ) );
	}

	#[DataProvider( 'documents' )]
	public function testRevertCopiesPublishedToPreviewAndAddsAHistoryPoint( $id ): void {
		$card = $this->makeClass( 'card', 'red' );
		$repository = $this->repository( (string) $id );
		$repository->savePreview( self::documentWith( array( $card ), 'Live' ) );
		RestDispatcher::dispatch( 'POST', self::route( $id, 'publish' ) );
		$published = self::raw( $id, 'published' );

		$draft = self::documentWith( array(), 'Draft' );
		$repository->savePreview( $draft );
		self::history( (string) $id )->save(
			array(
				'entries' => array(
					array( 'id' => 1, 'label' => 'Opened', 'at' => 1, 'document' => self::documentWith( array( $card ), 'Live' ) ),
					array( 'id' => 2, 'label' => 'Edit the text of Title', 'at' => 2, 'document' => $draft ),
					array( 'id' => 3, 'label' => 'Undone step', 'at' => 3, 'document' => self::documentWith( array(), 'Undone' ) ),
				),
				'index'   => 1,
			)
		);

		$response = RestDispatcher::dispatch( 'POST', self::route( $id, 'revert' ) );

		$this->assertSame( 200, $response['status'] );
		$this->assertSame( $published, self::raw( $id, 'preview' ) );
		$this->assertSame( $published, self::raw( $id, 'published' ) );
		$this->assertSame( 'Live', $response['body']['document']['nodes']['n_title1']['props']['content'] );
		$this->assertFalse( $repository->status()['hasUnpublished'] );

		// A new point after the current one; the redo point is dropped.
		$history = $response['body']['history'];
		$this->assertSame( array( 'Opened', 'Edit the text of Title', 'Revert to published' ), array_column( $history['entries'], 'label' ) );
		$this->assertSame( 2, $history['index'] );
		$this->assertSame( 4, $history['entries'][2]['id'] );
		$this->assertSame( $history, json_decode( wp_json_encode( \Cobalt\Document\DocumentHistory::toJsonShape( self::history( (string) $id )->load() ) ), true ) );

		// The usage index follows the reverted preview.
		$this->assertSame( array( $card ), ClassUsageIndex::classesUsedBy( 'test' === $id ? OptionDocumentStorage::OPTION_KEY : $id ) );
	}

	public function testRevertWithoutHistoryStartsOne(): void {
		$this->repository( (string) self::PAGE_ID )->savePreview( self::documentWith( array(), 'Live' ) );
		RestDispatcher::dispatch( 'POST', self::route( self::PAGE_ID, 'publish' ) );

		$history = RestDispatcher::dispatch( 'POST', self::route( self::PAGE_ID, 'revert' ) )['body']['history'];

		$this->assertSame( array( 'Revert to published' ), array_column( $history['entries'], 'label' ) );
		$this->assertSame( 0, $history['index'] );
	}

	// Status.

	public function testStatusCountsTheDocumentsClasses(): void {
		$publisher  = new Publisher( $this->classes, DocumentRenderer::withDefaultElements(), new CssCompiler() );
		$repository = $this->repository( (string) self::PAGE_ID );
		$this->assertFalse( $publisher->status( $repository )['hasUnpublished'], 'Nothing saved: nothing to publish' );

		$card = $this->makeClass( 'card', 'red' );
		$repository->savePreview( self::documentWith( array( $card ) ) );
		$this->assertSame( true, $publisher->status( $repository )['hasUnpublished'] );

		$published = RestDispatcher::dispatch( 'POST', self::route( self::PAGE_ID, 'publish' ) )['body'];
		$this->assertSame( array( 'previewModified', 'publishedAt', 'hasUnpublished', 'unpublishedClasses' ), array_keys( $published['status'] ) );
		$this->assertFalse( $published['status']['hasUnpublished'] );

		// Only the class changed: there is something to publish.
		$this->classes->updateStyles( $card, array( 'base' => array( 'color' => 'green' ) ) );
		$status = $publisher->status( $repository );
		$this->assertTrue( $status['hasUnpublished'] );
		$this->assertSame( array( $card ), $status['unpublishedClasses'] );
		$this->assertFalse( $repository->status()['hasUnpublished'], 'The document itself is unchanged' );
	}

	public function testRevertReturnsTheStatus(): void {
		$this->repository( (string) self::PAGE_ID )->savePreview( self::documentWith( array(), 'Live' ) );
		RestDispatcher::dispatch( 'POST', self::route( self::PAGE_ID, 'publish' ) );
		$this->repository( (string) self::PAGE_ID )->savePreview( self::documentWith( array(), 'Draft' ) );

		$this->assertFalse( RestDispatcher::dispatch( 'POST', self::route( self::PAGE_ID, 'revert' ) )['body']['status']['hasUnpublished'] );
	}
}
