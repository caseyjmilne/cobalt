<?php

namespace Cobalt\Tests\Unit\Rest;

use Cobalt\Document\Document;
use Cobalt\Document\DocumentJson;
use Cobalt\Document\DocumentMigrator;
use Cobalt\Document\DocumentNormalizer;
use Cobalt\Document\DocumentRepository;
use Cobalt\Document\DocumentValidator;
use Cobalt\Document\OptionDocumentStorage;
use Cobalt\Document\OptionHistoryStorage;
use Cobalt\Elements\DefaultElements;
use Cobalt\Rest\TestDocumentController;
use Cobalt\Tests\Support\RestDispatcher;
use Cobalt\Tests\Support\TestElements;
use PHPUnit\Framework\TestCase;

class TestDocumentControllerTest extends TestCase {

	private const ROUTE = '/cobalt/v1/test-document';

	protected function setUp(): void {
		cobalt_test_reset_options();
		$GLOBALS['cobalt_test_routes'] = array();
		cobalt_test_set_caps( array( 'manage_options' ) );

		// The registry the plugin uses, as wired in cobalt.php.
		$registry   = DefaultElements::registry();
		$repository = new DocumentRepository(
			new OptionDocumentStorage(),
			new DocumentValidator( $registry ),
			new DocumentMigrator(),
			new DocumentNormalizer( $registry, TestElements::UPLOADS_URL )
		);
		( new TestDocumentController( $repository, new OptionHistoryStorage() ) )->register_routes();
	}

	public function testGetReturnsABlankPageWhenTheOptionIsMissing(): void {
		$response = RestDispatcher::dispatch( 'GET', self::ROUTE );

		$this->assertSame( 200, $response['status'] );
		// Through JSON, as the editor receives it.
		$this->assertSame( array( 'document' => DocumentJson::decode( DocumentJson::encode( Document::emptyDocument() ) ), 'history' => null ), $response['body'] );
		$this->assertSame( array(), $response['body']['document']['nodes']['root']['children'] );
	}

	public function testPostThenGetReturnsAnIdenticalDocument(): void {
		$document = TestElements::withSpecialCharacters();

		$saved = RestDispatcher::dispatch( 'POST', self::ROUTE, array( 'document' => $document ) );
		$this->assertSame( array( 'status' => 200, 'body' => array( 'saved' => true ) ), $saved );

		$this->assertSame( array( 'document' => $document, 'history' => null ), RestDispatcher::dispatch( 'GET', self::ROUTE )['body'] );
	}

	public function testEmptyObjectsReachTheEditorAsObjects(): void {
		$routes   = $GLOBALS['cobalt_test_routes'][ self::ROUTE ];
		$response = call_user_func( $routes[0]['callback'], new \WP_REST_Request( 'GET', self::ROUTE ) );

		$this->assertStringContainsString( '"props":{}', wp_json_encode( $response->get_data() ) );
	}

	public function testInvalidDocumentReturns422WithErrorsAndLeavesTheOptionUnchanged(): void {
		RestDispatcher::dispatch( 'POST', self::ROUTE, array( 'document' => TestElements::fixture( 'minimal' ) ) );
		$before = get_option( OptionDocumentStorage::OPTION_KEY . '_preview' );

		$response = RestDispatcher::dispatch( 'POST', self::ROUTE, array( 'document' => TestElements::fixture( 'invalid-orphan' ) ) );

		$this->assertSame( 422, $response['status'] );
		$this->assertSame( array( array( 'path' => 'nodes.n_orphan1', 'message' => 'is not reachable from the root' ) ), $response['body']['errors'] );
		$this->assertSame( $before, get_option( OptionDocumentStorage::OPTION_KEY . '_preview' ) );
	}

	public function testMissingDocumentReturns422(): void {
		$response = RestDispatcher::dispatch( 'POST', self::ROUTE, array( 'nope' => true ) );

		$this->assertSame( 422, $response['status'] );
		$this->assertSame( 'document', $response['body']['errors'][0]['path'] );
		$this->assertFalse( get_option( OptionDocumentStorage::OPTION_KEY . '_preview' ) );
	}

	public function testUserWithoutManageOptionsGets403OnBothRoutes(): void {
		cobalt_test_set_caps( array( 'edit_posts' ) );

		$this->assertSame( 403, RestDispatcher::dispatch( 'GET', self::ROUTE )['status'] );
		$this->assertSame( 403, RestDispatcher::dispatch( 'POST', self::ROUTE, array( 'document' => TestElements::fixture( 'minimal' ) ) )['status'] );
		$this->assertFalse( get_option( OptionDocumentStorage::OPTION_KEY . '_preview' ) );
	}

	/** A history of `count` points, each renaming the title, with the current point at `index`. */
	private function history( int $count, int $index ): array {
		$entries = array();
		for ( $i = 0; $i < $count; $i++ ) {
			$document                              = TestElements::fixture( 'minimal' );
			$document['nodes']['n_title1']['name'] = "Name $i";
			$entries[]                             = array( 'id' => $i + 1, 'label' => "Step $i", 'at' => 1734470000000 + $i, 'document' => $document );
		}
		return array( 'entries' => $entries, 'index' => $index );
	}

	public function testSavesTheHistoryWithTheDocumentAndReturnsIt(): void {
		$history  = $this->history( 3, 2 );
		$document = $history['entries'][2]['document'];

		$this->assertSame( 200, RestDispatcher::dispatch( 'POST', self::ROUTE, array( 'document' => $document, 'history' => $history ) )['status'] );

		$body = RestDispatcher::dispatch( 'GET', self::ROUTE )['body'];
		$this->assertSame( 2, $body['history']['index'] );
		$this->assertSame( array( 'Step 0', 'Step 1', 'Step 2' ), array_column( $body['history']['entries'], 'label' ) );
		$this->assertSame( 'Name 0', $body['history']['entries'][0]['document']['nodes']['n_title1']['name'] );
		$this->assertSame( 1734470000001, $body['history']['entries'][1]['at'] );
		$this->assertSame( $body['document'], $body['history']['entries'][2]['document'] );
	}

	public function testTheCurrentPointIsTheSavedDocument(): void {
		$history  = $this->history( 2, 1 );
		$document = TestElements::fixture( 'minimal' );
		$document['nodes']['n_title1']['name'] = 'Saved';

		RestDispatcher::dispatch( 'POST', self::ROUTE, array( 'document' => $document, 'history' => $history ) );

		$body = RestDispatcher::dispatch( 'GET', self::ROUTE )['body'];
		$this->assertSame( 'Saved', $body['history']['entries'][1]['document']['nodes']['n_title1']['name'] );
	}

	public function testDoesNotSaveTheHistoryWithAnInvalidDocument(): void {
		$response = RestDispatcher::dispatch( 'POST', self::ROUTE, array( 'document' => TestElements::fixture( 'invalid-orphan' ), 'history' => $this->history( 2, 1 ) ) );

		$this->assertSame( 422, $response['status'] );
		$this->assertFalse( get_option( OptionHistoryStorage::OPTION_KEY ) );
	}

	public function testDropsInvalidPointsAndKeepsTheIndexOnTheCurrentOne(): void {
		$history                             = $this->history( 4, 3 );
		$history['entries'][1]['document']   = TestElements::fixture( 'invalid-cycle' );
		$history['entries'][2]['label']      = array( 'not a label' );
		$document                            = $history['entries'][3]['document'];

		RestDispatcher::dispatch( 'POST', self::ROUTE, array( 'document' => $document, 'history' => $history ) );

		$body = RestDispatcher::dispatch( 'GET', self::ROUTE )['body'];
		$this->assertSame( array( 'Step 0', 'Step 3' ), array_column( $body['history']['entries'], 'label' ) );
		$this->assertSame( 1, $body['history']['index'] );
	}

	public function testKeepsTheTenMostRecentPoints(): void {
		$history  = $this->history( 14, 13 );
		$document = $history['entries'][13]['document'];

		RestDispatcher::dispatch( 'POST', self::ROUTE, array( 'document' => $document, 'history' => $history ) );

		$body = RestDispatcher::dispatch( 'GET', self::ROUTE )['body'];
		$this->assertCount( 10, $body['history']['entries'] );
		$this->assertSame( 'Step 4', $body['history']['entries'][0]['label'] );
		$this->assertSame( 9, $body['history']['index'] );
	}

	public function testKeepsRedoPointsAfterTheCurrentOne(): void {
		$history  = $this->history( 3, 1 );
		$document = $history['entries'][1]['document'];

		RestDispatcher::dispatch( 'POST', self::ROUTE, array( 'document' => $document, 'history' => $history ) );

		$body = RestDispatcher::dispatch( 'GET', self::ROUTE )['body'];
		$this->assertCount( 3, $body['history']['entries'] );
		$this->assertSame( 1, $body['history']['index'] );
	}
}
