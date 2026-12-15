<?php

namespace Cobalt\Tests\Unit\Rest;

use Cobalt\Document\Document;
use Cobalt\Document\DocumentJson;
use Cobalt\Document\DocumentMigrator;
use Cobalt\Document\DocumentNormalizer;
use Cobalt\Document\DocumentRepository;
use Cobalt\Document\DocumentValidator;
use Cobalt\Document\OptionDocumentStorage;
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
		( new TestDocumentController( $repository ) )->register_routes();
	}

	public function testGetReturnsABlankPageWhenTheOptionIsMissing(): void {
		$response = RestDispatcher::dispatch( 'GET', self::ROUTE );

		$this->assertSame( 200, $response['status'] );
		// Through JSON, as the editor receives it.
		$this->assertSame( array( 'document' => DocumentJson::decode( DocumentJson::encode( Document::emptyDocument() ) ) ), $response['body'] );
		$this->assertSame( array(), $response['body']['document']['nodes']['root']['children'] );
	}

	public function testPostThenGetReturnsAnIdenticalDocument(): void {
		$document = TestElements::withSpecialCharacters();

		$saved = RestDispatcher::dispatch( 'POST', self::ROUTE, array( 'document' => $document ) );
		$this->assertSame( array( 'status' => 200, 'body' => array( 'saved' => true ) ), $saved );

		$this->assertSame( array( 'document' => $document ), RestDispatcher::dispatch( 'GET', self::ROUTE )['body'] );
	}

	public function testEmptyObjectsReachTheEditorAsObjects(): void {
		$routes   = $GLOBALS['cobalt_test_routes'][ self::ROUTE ];
		$response = call_user_func( $routes[0]['callback'], new \WP_REST_Request( 'GET', self::ROUTE ) );

		$this->assertStringContainsString( '"props":{}', wp_json_encode( $response->get_data() ) );
	}

	public function testInvalidDocumentReturns422WithErrorsAndLeavesTheOptionUnchanged(): void {
		RestDispatcher::dispatch( 'POST', self::ROUTE, array( 'document' => TestElements::fixture( 'minimal' ) ) );
		$before = get_option( OptionDocumentStorage::OPTION_KEY );

		$response = RestDispatcher::dispatch( 'POST', self::ROUTE, array( 'document' => TestElements::fixture( 'invalid-orphan' ) ) );

		$this->assertSame( 422, $response['status'] );
		$this->assertSame( array( array( 'path' => 'nodes.n_orphan1', 'message' => 'is not reachable from the root' ) ), $response['body']['errors'] );
		$this->assertSame( $before, get_option( OptionDocumentStorage::OPTION_KEY ) );
	}

	public function testMissingDocumentReturns422(): void {
		$response = RestDispatcher::dispatch( 'POST', self::ROUTE, array( 'nope' => true ) );

		$this->assertSame( 422, $response['status'] );
		$this->assertSame( 'document', $response['body']['errors'][0]['path'] );
		$this->assertFalse( get_option( OptionDocumentStorage::OPTION_KEY ) );
	}

	public function testUserWithoutManageOptionsGets403OnBothRoutes(): void {
		cobalt_test_set_caps( array( 'edit_posts' ) );

		$this->assertSame( 403, RestDispatcher::dispatch( 'GET', self::ROUTE )['status'] );
		$this->assertSame( 403, RestDispatcher::dispatch( 'POST', self::ROUTE, array( 'document' => TestElements::fixture( 'minimal' ) ) )['status'] );
		$this->assertFalse( get_option( OptionDocumentStorage::OPTION_KEY ) );
	}
}
