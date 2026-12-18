<?php

namespace Cobalt\Tests\Unit\Rest;

use Cobalt\Document\BuilderMode;
use Cobalt\Document\Document;
use Cobalt\Document\DocumentJson;
use Cobalt\Document\DocumentMigrator;
use Cobalt\Document\DocumentNormalizer;
use Cobalt\Document\DocumentRepository;
use Cobalt\Document\DocumentValidator;
use Cobalt\Document\PostMetaDocumentStorage;
use Cobalt\Document\PostMetaHistoryStorage;
use Cobalt\Elements\DefaultElements;
use Cobalt\Rest\DocumentController;
use Cobalt\Tests\Support\RestDispatcher;
use Cobalt\Tests\Support\TestElements;
use PHPUnit\Framework\TestCase;

class DocumentControllerTest extends TestCase {

	private const PAGE_ID = 5;

	private const ROUTE = '/cobalt/v1/documents/5';

	protected function setUp(): void {
		cobalt_test_reset_post_meta();
		cobalt_test_reset_options();
		cobalt_test_reset_posts();
		$GLOBALS['cobalt_test_routes'] = array();
		cobalt_test_add_post( self::PAGE_ID );
		cobalt_test_set_caps( array( 'edit_post:' . self::PAGE_ID ) );

		$repositoryFor = static function ( int $id ): DocumentRepository {
			$registry = DefaultElements::registry();
			return new DocumentRepository( new PostMetaDocumentStorage( $id ), new DocumentValidator( $registry ), new DocumentMigrator(), new DocumentNormalizer( $registry, TestElements::UPLOADS_URL ) );
		};
		$historyFor = static function ( int $id ) {
			return new PostMetaHistoryStorage( $id );
		};
		( new DocumentController( $repositoryFor, $historyFor ) )->register_routes();
	}

	public function testGetReturnsABlankPageBeforeTheFirstSave(): void {
		$response = RestDispatcher::dispatch( 'GET', self::ROUTE );

		$this->assertSame( 200, $response['status'] );
		$this->assertSame( array( 'document' => DocumentJson::decode( DocumentJson::encode( Document::emptyDocument() ) ), 'history' => null ), $response['body'] );
	}

	public function testSaveStoresTheDocumentInThatPageAndTurnsBuilderModeOn(): void {
		$document = TestElements::withSpecialCharacters();
		$this->assertFalse( BuilderMode::isEnabled( self::PAGE_ID ) );

		$saved = RestDispatcher::dispatch( 'POST', self::ROUTE, array( 'document' => $document ) );

		$this->assertSame( array( 'status' => 200, 'body' => array( 'saved' => true ) ), $saved );
		$this->assertTrue( BuilderMode::isEnabled( self::PAGE_ID ) );
		$this->assertArrayHasKey( PostMetaDocumentStorage::PREVIEW_META_KEY, $GLOBALS['cobalt_test_post_meta'][ self::PAGE_ID ] );
		$this->assertSame( array(), $GLOBALS['cobalt_test_options'], 'The test document option is untouched' );
		$this->assertSame( $document, RestDispatcher::dispatch( 'GET', self::ROUTE )['body']['document'] );
	}

	public function testEachPageHasItsOwnDocument(): void {
		cobalt_test_add_post( 6 );
		cobalt_test_set_caps( array( 'edit_post:5', 'edit_post:6' ) );
		RestDispatcher::dispatch( 'POST', self::ROUTE, array( 'document' => TestElements::withSpecialCharacters() ) );

		$other = RestDispatcher::dispatch( 'GET', '/cobalt/v1/documents/6' )['body']['document'];

		$this->assertSame( array(), $other['nodes']['root']['children'] );
		$this->assertFalse( BuilderMode::isEnabled( 6 ) );
	}

	public function testSavesTheHistoryInThatPage(): void {
		$document = TestElements::withSpecialCharacters();
		$history  = array(
			'index'   => 0,
			'entries' => array(
				array(
					'document' => $document,
					'label'    => 'Edit text',
					'time'     => 1700000000000,
				),
			),
		);

		RestDispatcher::dispatch( 'POST', self::ROUTE, array( 'document' => $document, 'history' => $history ) );

		$this->assertSame( 'Edit text', RestDispatcher::dispatch( 'GET', self::ROUTE )['body']['history']['entries'][0]['label'] );
	}

	public function testAnInvalidDocumentIsNotSavedAndBuilderModeStaysOff(): void {
		$response = RestDispatcher::dispatch( 'POST', self::ROUTE, array( 'document' => array( 'version' => 1 ) ) );

		$this->assertSame( 422, $response['status'] );
		$this->assertNotEmpty( $response['body']['errors'] );
		$this->assertFalse( BuilderMode::isEnabled( self::PAGE_ID ) );
	}

	public function testAnAutoDraftBecomesADraftOnFirstSave(): void {
		cobalt_test_add_post( self::PAGE_ID, 'page', 'auto-draft' );

		RestDispatcher::dispatch( 'POST', self::ROUTE, array( 'document' => TestElements::withSpecialCharacters() ) );

		$this->assertSame( 'draft', get_post_status( self::PAGE_ID ) );
	}

	public function testAMissingPostIs404(): void {
		$this->assertSame( 404, RestDispatcher::dispatch( 'GET', '/cobalt/v1/documents/99' )['status'] );
	}

	public function testAnUnsupportedPostTypeIs404(): void {
		cobalt_test_add_post( 8, 'attachment' );
		cobalt_test_set_caps( array( 'edit_post:8' ) );

		$this->assertSame( 404, RestDispatcher::dispatch( 'GET', '/cobalt/v1/documents/8' )['status'] );
	}

	public function testUsersWhoCannotEditThatPageAre403(): void {
		cobalt_test_set_caps( array( 'edit_post:6', 'manage_options' ) );

		$this->assertSame( 403, RestDispatcher::dispatch( 'GET', self::ROUTE )['status'] );
		$this->assertSame( 403, RestDispatcher::dispatch( 'POST', self::ROUTE, array( 'document' => TestElements::withSpecialCharacters() ) )['status'] );
		$this->assertFalse( BuilderMode::isEnabled( self::PAGE_ID ) );
	}

	public function testWithAPublisherTheResponsesCarryThePublishStatus(): void {
		$GLOBALS['cobalt_test_routes'] = array();
		$registry  = DefaultElements::registry();
		$publisher = new \Cobalt\Document\Publisher( new \Cobalt\Classes\ClassRepository( new DocumentNormalizer( $registry ) ), \Cobalt\Render\DocumentRenderer::withDefaultElements(), new \Cobalt\Render\CssCompiler() );
		$repositoryFor = static function ( int $id ) use ( $registry ): DocumentRepository {
			return new DocumentRepository( new PostMetaDocumentStorage( $id ), new DocumentValidator( $registry ), new DocumentMigrator(), new DocumentNormalizer( $registry, TestElements::UPLOADS_URL ) );
		};
		( new DocumentController( $repositoryFor, static fn( int $id ) => new PostMetaHistoryStorage( $id ), $publisher ) )->register_routes();

		$this->assertSame( array( 'previewModified' => null, 'publishedAt' => null, 'hasUnpublished' => false, 'unpublishedClasses' => array() ), RestDispatcher::dispatch( 'GET', self::ROUTE )['body']['status'] );

		$saved = RestDispatcher::dispatch( 'POST', self::ROUTE, array( 'document' => TestElements::withSpecialCharacters() ) )['body'];
		$this->assertTrue( $saved['saved'] );
		$this->assertTrue( $saved['status']['hasUnpublished'] );
		$this->assertIsInt( $saved['status']['previewModified'] );
	}
}
