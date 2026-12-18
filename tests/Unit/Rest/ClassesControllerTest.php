<?php

namespace Cobalt\Tests\Unit\Rest;

use Cobalt\Classes\ClassRepository;
use Cobalt\Classes\ClassUsageIndex;
use Cobalt\Document\DocumentNormalizer;
use Cobalt\Document\OptionDocumentStorage;
use Cobalt\Elements\DefaultElements;
use Cobalt\Rest\ClassesController;
use Cobalt\Tests\Support\RestDispatcher;
use Cobalt\Tests\Support\TestElements;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\TestCase;

class ClassesControllerTest extends TestCase {

	private const PAGE_ID = 5;

	private ClassRepository $classes;

	protected function setUp(): void {
		cobalt_test_reset_posts();
		cobalt_test_reset_post_meta();
		cobalt_test_reset_options();
		$GLOBALS['cobalt_test_routes'] = array();
		cobalt_test_set_caps( array( 'manage_options' ) );
		cobalt_test_add_post( self::PAGE_ID );

		$this->classes = new ClassRepository( new DocumentNormalizer( DefaultElements::registry(), TestElements::UPLOADS_URL ) );
		( new ClassesController( $this->classes, new ClassUsageIndex() ) )->register_routes();
	}

	/** Every post and its meta, to check that a refused request changed nothing. */
	private static function database(): array {
		return array( serialize( $GLOBALS['cobalt_test_posts'] ), $GLOBALS['cobalt_test_post_meta'], $GLOBALS['cobalt_test_options'] );
	}

	private function published( int $id ): ?string {
		return $GLOBALS['cobalt_test_post_meta'][ $id ][ ClassRepository::DATA_META_KEY ] ?? null;
	}

	/** Uses the class on the page and on the test document. */
	private function useClass( int $id ): void {
		$document = array( 'nodes' => array( 'n_aaaaaa' => array( 'classes' => array( (string) $id ) ) ) );
		( new ClassUsageIndex() )->sync( self::PAGE_ID, $document );
		( new ClassUsageIndex() )->sync( OptionDocumentStorage::OPTION_KEY, $document );
	}

	/**
	 * @return array<string, array{string, string, array|null}>
	 */
	public static function routes(): array {
		return array(
			'GET /classes'          => array( 'GET', '/cobalt/v1/classes', null ),
			'GET /classes/styles'   => array( 'GET', '/cobalt/v1/classes/styles?ids=1', null ),
			'GET /classes/usage'    => array( 'GET', '/cobalt/v1/classes/usage', null ),
			'PUT /classes'          => array( 'PUT', '/cobalt/v1/classes', array( 'created' => array( array( 'tempId' => 't', 'name' => 'x' ) ) ) ),
			'POST /classes/publish' => array( 'POST', '/cobalt/v1/classes/publish', array( 'ids' => array() ) ),
		);
	}

	#[DataProvider( 'routes' )]
	public function testRequestsWithoutAUserAre401( string $method, string $route, ?array $body ): void {
		cobalt_test_log_out();

		$this->assertSame( 401, RestDispatcher::dispatch( $method, $route, $body )['status'] );
		$this->assertSame( array(), $this->classes->all() );
	}

	#[DataProvider( 'routes' )]
	public function testEditorsAre403( string $method, string $route, ?array $body ): void {
		cobalt_test_set_caps( array( 'edit_posts', 'edit_pages', 'edit_others_pages', 'publish_pages', 'edit_post:' . self::PAGE_ID ) );

		$this->assertSame( 403, RestDispatcher::dispatch( $method, $route, $body )['status'] );
		$this->assertSame( array(), $this->classes->all() );
	}

	public function testListIsOrderedByMenuOrderThenId(): void {
		$a = $this->classes->create( 'a' );
		$b = $this->classes->create( 'b' );
		$c = $this->classes->create( 'c' );
		$this->classes->setOrder( $a, 1 );
		$this->classes->setOrder( $b, 0 );
		$this->classes->setOrder( $c, 1 );

		$this->assertSame(
			array(
				'status' => 200,
				'body'   => array(
					array( 'id' => $b, 'name' => 'b', 'order' => 0 ),
					array( 'id' => $a, 'name' => 'a', 'order' => 1 ),
					array( 'id' => $c, 'name' => 'c', 'order' => 1 ),
				),
			),
			RestDispatcher::dispatch( 'GET', '/cobalt/v1/classes' )
		);
	}

	public function testStylesReturnsPreviewDataAndSkipsUnknownIds(): void {
		$a = $this->classes->create( 'a' );
		$b = $this->classes->create( 'b' );
		$this->classes->updateStyles( $a, array( 'base' => array( 'color' => 'red' ) ) );
		$this->classes->updateStyles( $a, array( 'base' => array( 'color' => 'blue' ) ), false );

		$response = RestDispatcher::dispatch( 'GET', "/cobalt/v1/classes/styles?ids=$b,999,$a" );

		$this->assertSame( 200, $response['status'] );
		$this->assertSame(
			array(
				array( 'id' => $b, 'name' => 'b', 'order' => 1, 'styles' => array() ),
				array( 'id' => $a, 'name' => 'a', 'order' => 0, 'styles' => array( 'base' => array( 'color' => 'red' ) ) ),
			),
			$response['body']
		);
	}

	public function testStylesFallsBackToPublishedThenToAnEmptyObject(): void {
		$published = $this->classes->create( 'published' );
		$blank     = $this->classes->create( 'blank' );
		$this->classes->updateStyles( $published, array( 'base' => array( 'color' => 'blue' ) ), false );

		$routes   = $GLOBALS['cobalt_test_routes']['/cobalt/v1/classes/styles'];
		$request  = new \WP_REST_Request( 'GET', '/cobalt/v1/classes/styles' );
		$request->set_param( 'ids', "$published,$blank" );
		$response = call_user_func( $routes[0]['callback'], $request );
		$json     = wp_json_encode( $response->get_data() );

		$this->assertStringContainsString( '"styles":{"base":{"color":"blue"}}', $json );
		$this->assertStringContainsString( '"name":"blank","order":1,"styles":{}', $json );
	}

	/**
	 * @return array<string, array{string}>
	 */
	public static function invalidIds(): array {
		return array(
			'empty'    => array( '' ),
			'zero'     => array( '0' ),
			'negative' => array( '-1' ),
			'word'     => array( '1,card' ),
			'too many' => array( implode( ',', range( 1, 201 ) ) ),
		);
	}

	#[DataProvider( 'invalidIds' )]
	public function testStylesNeedValidIds( string $ids ): void {
		$this->assertSame( 400, RestDispatcher::dispatch( 'GET', '/cobalt/v1/classes/styles?ids=' . $ids )['status'] );
	}

	public function testStylesNeedIds(): void {
		$this->assertSame( 400, RestDispatcher::dispatch( 'GET', '/cobalt/v1/classes/styles' )['status'] );
	}

	public function testUsageListsEveryClass(): void {
		$used   = $this->classes->create( 'used' );
		$unused = $this->classes->create( 'unused' );
		$this->useClass( $used );

		$this->assertSame(
			array( (string) $used => array( self::PAGE_ID, OptionDocumentStorage::OPTION_KEY ), (string) $unused => array() ),
			RestDispatcher::dispatch( 'GET', '/cobalt/v1/classes/usage' )['body']
		);
	}

	public function testUsageIsAnObjectWhenThereAreNoClasses(): void {
		$routes = $GLOBALS['cobalt_test_routes']['/cobalt/v1/classes/usage'];

		$this->assertSame( '{}', wp_json_encode( call_user_func( $routes[0]['callback'] )->get_data() ) );
	}

	public function testPutCreatesUpdatesAndDeletes(): void {
		$card  = $this->classes->create( 'card' );
		$panel = $this->classes->create( 'panel' );

		$response = RestDispatcher::dispatch(
			'PUT',
			'/cobalt/v1/classes',
			array(
				'created' => array( array( 'tempId' => 'tmp_a1', 'name' => 'button', 'styles' => array( 'base' => array( 'color' => 'red' ) ) ) ),
				'updated' => array( array( 'id' => $card, 'name' => 'card-lg', 'styles' => array( 'base' => array( 'padding' => '8px' ) ), 'order' => 3 ) ),
				'deleted' => array( $panel ),
			)
		);

		$this->assertSame( 200, $response['status'] );
		$button = $response['body']['idMap']['tmp_a1'];
		$this->assertIsInt( $button );
		$this->assertSame(
			array(
				array( 'id' => $button, 'name' => 'button', 'order' => 4, 'styles' => array( 'base' => array( 'color' => 'red' ) ) ),
				array( 'id' => $card, 'name' => 'card-lg', 'order' => 3, 'styles' => array( 'base' => array( 'padding' => '8px' ) ) ),
			),
			$response['body']['classes']
		);
		$this->assertSame( array( $panel ), $response['body']['deleted'] );
		$this->assertSame( array( 'card-lg', 'button' ), array_column( $this->classes->all(), 'name' ) );
	}

	public function testPutAcceptsPartialUpdates(): void {
		$card = $this->classes->create( 'card' );
		$this->classes->updateStyles( $card, array( 'base' => array( 'color' => 'red' ) ) );

		RestDispatcher::dispatch( 'PUT', '/cobalt/v1/classes', array( 'updated' => array( array( 'id' => $card, 'order' => 2 ) ) ) );

		$this->assertSame( array( 'id' => $card, 'name' => 'card', 'order' => 2, 'styles' => array( 'base' => array( 'color' => 'red' ) ) ), $this->classes->find( $card ) );
	}

	public function testPutSanitizesStyles(): void {
		$response = RestDispatcher::dispatch(
			'PUT',
			'/cobalt/v1/classes',
			array( 'created' => array( array( 'tempId' => 't', 'name' => 'card', 'styles' => array( 'base' => array( 'color' => 'red', 'notAProperty' => '1', 'width' => 'expression(1)' ) ) ) ) )
		);

		$this->assertSame( array( 'base' => array( 'color' => 'red' ) ), $response['body']['classes'][0]['styles'] );
	}

	public function testPutWithOneInvalidItemWritesNothing(): void {
		$card = $this->classes->create( 'card' );
		$gone = $this->classes->create( 'gone' );
		$this->classes->updateStyles( $card, array( 'base' => array( 'color' => 'red' ) ) );
		$before = self::database();

		// Valid create, rename and delete; one unknown breakpoint in the update's styles.
		$response = RestDispatcher::dispatch(
			'PUT',
			'/cobalt/v1/classes',
			array(
				'created' => array( array( 'tempId' => 'tmp_a1', 'name' => 'button' ) ),
				'updated' => array( array( 'id' => $card, 'name' => 'card-lg', 'styles' => array( 'watch' => array( 'color' => 'blue' ) ) ) ),
				'deleted' => array( $gone ),
			)
		);

		$this->assertSame( 422, $response['status'] );
		$this->assertSame( array( array( 'path' => 'updated[0].styles.watch', 'message' => 'unknown breakpoint "watch"' ) ), $response['body']['errors'] );
		$this->assertSame( $before, self::database() );
	}

	/**
	 * @return array<string, array{array, string}>
	 */
	public static function invalidBatches(): array {
		return array(
			'bad name'              => array( array( 'created' => array( array( 'tempId' => 't', 'name' => 'Big Card' ) ) ), 'created[0].name' ),
			'name too long'         => array( array( 'created' => array( array( 'tempId' => 't', 'name' => str_repeat( 'a', 65 ) ) ) ), 'created[0].name' ),
			'missing tempId'        => array( array( 'created' => array( array( 'name' => 'x' ) ) ), 'created[0].tempId' ),
			'duplicate tempId'      => array( array( 'created' => array( array( 'tempId' => 't', 'name' => 'x' ), array( 'tempId' => 't', 'name' => 'y' ) ) ), 'created[1].tempId' ),
			'unknown update'        => array( array( 'updated' => array( array( 'id' => 999, 'name' => 'x' ) ) ), 'updated[0].id' ),
			'unknown delete'        => array( array( 'deleted' => array( 999 ) ), 'deleted[0]' ),
			'negative order'        => array( array( 'updated' => array( array( 'id' => '{card}', 'order' => -1 ) ) ), 'updated[0].order' ),
			'styles not an object'  => array( array( 'updated' => array( array( 'id' => '{card}', 'styles' => 'red' ) ) ), 'updated[0].styles' ),
			'not a list'            => array( array( 'deleted' => array( 'a' => 1 ) ), 'deleted' ),
			'updated and deleted'   => array( array( 'updated' => array( array( 'id' => '{card}', 'name' => 'x' ) ), 'deleted' => array( '{card}' ) ), 'deleted[0]' ),
			'name of another class' => array( array( 'updated' => array( array( 'id' => '{card}', 'name' => 'panel' ) ) ), 'updated[0].name' ),
			'created name taken'    => array( array( 'created' => array( array( 'tempId' => 't', 'name' => 'card' ) ) ), 'created[0].name' ),
		);
	}

	#[DataProvider( 'invalidBatches' )]
	public function testPutRefusesInvalidItems( array $body, string $path ): void {
		$card = $this->classes->create( 'card' );
		$this->classes->create( 'panel' );
		array_walk_recursive(
			$body,
			static function ( &$value ) use ( $card ) {
				if ( '{card}' === $value ) {
					$value = $card;
				}
			}
		);
		$before = self::database();

		$response = RestDispatcher::dispatch( 'PUT', '/cobalt/v1/classes', $body );

		$this->assertSame( 422, $response['status'] );
		$this->assertContains( $path, array_column( $response['body']['errors'], 'path' ) );
		$this->assertSame( $before, self::database() );
	}

	public function testPutRejectsADuplicateNameInTheSameRequest(): void {
		$response = RestDispatcher::dispatch(
			'PUT',
			'/cobalt/v1/classes',
			array(
				'created' => array(
					array( 'tempId' => 'a', 'name' => 'card' ),
					array( 'tempId' => 'b', 'name' => '.card' ),
				),
			)
		);

		$this->assertSame( 422, $response['status'] );
		$this->assertSame( array( array( 'path' => 'created[1].name', 'message' => 'Name already exists' ) ), $response['body']['errors'] );
		$this->assertSame( array(), $this->classes->all() );
	}

	public function testPutRejectsACreatedNameThatARenameTakes(): void {
		$card = $this->classes->create( 'card' );

		$response = RestDispatcher::dispatch(
			'PUT',
			'/cobalt/v1/classes',
			array(
				'updated' => array( array( 'id' => $card, 'name' => 'button' ) ),
				'created' => array( array( 'tempId' => 'a', 'name' => 'button' ) ),
			)
		);

		$this->assertSame( 'created[0].name', $response['body']['errors'][0]['path'] );
	}

	public function testPutLetsTwoClassesSwapNamesAndReusesADeletedName(): void {
		$a    = $this->classes->create( 'a' );
		$b    = $this->classes->create( 'b' );
		$gone = $this->classes->create( 'gone' );

		$response = RestDispatcher::dispatch(
			'PUT',
			'/cobalt/v1/classes',
			array(
				'updated' => array( array( 'id' => $a, 'name' => 'b' ), array( 'id' => $b, 'name' => 'a' ) ),
				'created' => array( array( 'tempId' => 'n', 'name' => 'gone' ) ),
				'deleted' => array( $gone ),
			)
		);

		$this->assertSame( 200, $response['status'] );
		$this->assertSame( array( $a => 'b', $b => 'a', $response['body']['idMap']['n'] => 'gone' ), $this->classes->names() );
	}

	public function testPutReturnsAnIdMapForCreatedItems(): void {
		$response = RestDispatcher::dispatch(
			'PUT',
			'/cobalt/v1/classes',
			array(
				'created' => array(
					array( 'tempId' => 'tmp_a1', 'name' => 'card' ),
					array( 'tempId' => 'tmp_b2', 'name' => 'button' ),
				),
			)
		);

		$ids = $this->classes->names();
		$this->assertSame( array( 'tmp_a1' => array_search( 'card', $ids, true ), 'tmp_b2' => array_search( 'button', $ids, true ) ), $response['body']['idMap'] );
		$this->assertSame( array( 'card', 'button' ), array_column( $response['body']['classes'], 'name' ) );
	}

	public function testPutReturnsAnEmptyIdMapAsAnObject(): void {
		$routes  = $GLOBALS['cobalt_test_routes']['/cobalt/v1/classes'];
		$request = new \WP_REST_Request( 'PUT', '/cobalt/v1/classes' );
		$request->set_body( '{}' );

		$this->assertSame( '{"idMap":{},"classes":[],"deleted":[]}', wp_json_encode( call_user_func( $routes[1]['callback'], $request )->get_data() ) );
	}

	public function testPutNeverChangesThePublishedStyles(): void {
		$card = $this->classes->create( 'card' );
		$this->classes->updateStyles( $card, array( 'base' => array( 'color' => 'red' ) ), false );
		$published = $this->published( $card );

		$response = RestDispatcher::dispatch(
			'PUT',
			'/cobalt/v1/classes',
			array(
				'created' => array( array( 'tempId' => 'n', 'name' => 'button', 'styles' => array( 'base' => array( 'color' => 'blue' ) ) ) ),
				'updated' => array( array( 'id' => $card, 'styles' => array( 'base' => array( 'color' => 'green' ) ) ) ),
			)
		);

		$this->assertSame( $published, $this->published( $card ) );
		$this->assertNull( $this->published( $response['body']['idMap']['n'] ) );
		$this->assertSame( 'green', $this->classes->find( $card )['styles']['base']['color'] );
	}

	public function testDeletingAClassInUseNeedsForce(): void {
		$card   = $this->classes->create( 'card' );
		$this->useClass( $card );
		$before = self::database();

		$response = RestDispatcher::dispatch( 'PUT', '/cobalt/v1/classes', array( 'deleted' => array( $card ) ) );

		$this->assertSame( 422, $response['status'] );
		$this->assertSame( 'deleted[0]', $response['body']['errors'][0]['path'] );
		$this->assertSame( $before, self::database() );
	}

	public function testAForcedDeleteCleansTheUsageIndexes(): void {
		$card   = $this->classes->create( 'card' );
		$button = $this->classes->create( 'button' );
		$this->useClass( $card );
		$this->useClass( $button );

		$response = RestDispatcher::dispatch( 'PUT', '/cobalt/v1/classes', array( 'deleted' => array( $card ), 'force' => true ) );

		$this->assertSame( 200, $response['status'] );
		$this->assertSame( array( $card ), $response['body']['deleted'] );
		$this->assertNull( $this->classes->find( $card ) );
		$this->assertSame( array( $button ), ClassUsageIndex::classesUsedBy( self::PAGE_ID ) );
		$this->assertSame( array( $button ), ClassUsageIndex::classesUsedBy( OptionDocumentStorage::OPTION_KEY ) );
		$this->assertSame( array( self::PAGE_ID, OptionDocumentStorage::OPTION_KEY ), $this->classes->usage( $button ) );
	}

	public function testPublishCopiesPreviewToPublishedForTheGivenIdsOnly(): void {
		$a = $this->classes->create( 'a' );
		$b = $this->classes->create( 'b' );
		$this->classes->updateStyles( $a, array( 'base' => array( 'color' => 'red' ) ) );
		$this->classes->updateStyles( $b, array( 'base' => array( 'color' => 'blue' ) ) );

		$response = RestDispatcher::dispatch( 'POST', '/cobalt/v1/classes/publish', array( 'ids' => array( $a ) ) );

		$this->assertSame( array( 'status' => 200, 'body' => array( 'published' => array( $a ) ) ), $response );
		$this->assertSame( array( 'base' => array( 'color' => 'red' ) ), json_decode( $this->published( $a ), true ) );
		$this->assertNull( $this->published( $b ) );
	}

	public function testPublishingAnUnknownIdWritesNothing(): void {
		$a = $this->classes->create( 'a' );
		$this->classes->updateStyles( $a, array( 'base' => array( 'color' => 'red' ) ) );
		$before = self::database();

		$response = RestDispatcher::dispatch( 'POST', '/cobalt/v1/classes/publish', array( 'ids' => array( $a, 999 ) ) );

		$this->assertSame( 422, $response['status'] );
		$this->assertSame( array( array( 'path' => 'ids[1]', 'message' => 'Class not found' ) ), $response['body']['errors'] );
		$this->assertSame( $before, self::database() );
	}

	public function testPublishNeedsAListOfIds(): void {
		$this->assertSame( 422, RestDispatcher::dispatch( 'POST', '/cobalt/v1/classes/publish', array( 'ids' => '1' ) )['status'] );
	}
}
