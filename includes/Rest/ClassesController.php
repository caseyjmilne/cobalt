<?php

namespace Cobalt\Rest;

use Cobalt\Classes\ClassBatch;
use Cobalt\Classes\ClassRepository;
use Cobalt\Classes\ClassUsageIndex;
use Cobalt\Document\DocumentJson;
use WP_Error;
use WP_REST_Request;
use WP_REST_Response;
use WP_REST_Server;

/**
 * Global classes (cobalt/v1/classes). The editor reads and writes the draft (preview) styles
 * only; POST /classes/publish is the one route that touches the published styles.
 *
 * GET  /classes                → [{ id, name, order }]
 * GET  /classes/styles?ids=1,2 → [{ id, name, order, styles }]   (draft, else published, else {})
 * GET  /classes/usage          → { classId: [documentId, ...] }
 * PUT  /classes                → { idMap, classes, deleted } or 422 { errors }  (see ClassBatch)
 * POST /classes/publish        → { published: [ids] } or 422 { errors }
 *
 * Every route needs manage_options; without a user (no X-WP-Nonce) it is 401.
 */
class ClassesController {

	const NAMESPACE = 'cobalt/v1';
	const MAX_IDS   = 200;

	/** @var ClassRepository */
	private $classes;

	/** @var ClassUsageIndex */
	private $usage;

	public function __construct( ClassRepository $classes, ClassUsageIndex $usage ) {
		$this->classes = $classes;
		$this->usage   = $usage;
	}

	public function register_routes(): void {
		$routes = array(
			'/classes'         => array(
				WP_REST_Server::READABLE => 'list_classes',
				'PUT'                    => 'batch',
			),
			'/classes/styles'  => array( WP_REST_Server::READABLE => 'styles' ),
			'/classes/usage'   => array( WP_REST_Server::READABLE => 'usage' ),
			'/classes/publish' => array( WP_REST_Server::CREATABLE => 'publish' ),
		);

		foreach ( $routes as $path => $handlers ) {
			$endpoints = array();
			foreach ( $handlers as $methods => $callback ) {
				$endpoints[] = array(
					'methods'             => $methods,
					'callback'            => array( $this, $callback ),
					'permission_callback' => array( $this, 'check_permission' ),
				);
			}
			register_rest_route( self::NAMESPACE, $path, $endpoints );
		}
	}

	/**
	 * @return true|WP_Error 401 without a logged-in user (a request without a valid nonce has
	 *                       none), 403 without manage_options.
	 */
	public function check_permission() {
		if ( current_user_can( 'manage_options' ) ) {
			return true;
		}
		return new WP_Error( 'rest_forbidden', __( 'You are not allowed to manage Cobalt classes.', 'cobalt' ), array( 'status' => rest_authorization_required_code() ) );
	}

	public function list_classes(): WP_REST_Response {
		return new WP_REST_Response( $this->classes->all(), 200 );
	}

	public function styles( WP_REST_Request $request ): WP_REST_Response {
		$ids = self::parseIds( $request->get_param( 'ids' ) );
		if ( null === $ids ) {
			return new WP_REST_Response(
				array(
					'code'    => 'rest_invalid_param',
					'message' => sprintf( 'ids must be 1 to %d comma-separated positive integers.', self::MAX_IDS ),
				),
				400
			);
		}

		return new WP_REST_Response( array_map( array( self::class, 'itemForJson' ), $this->classes->findMany( $ids ) ), 200 );
	}

	public function usage(): WP_REST_Response {
		$usage = array();
		foreach ( $this->classes->all() as $class ) {
			$usage[ (string) $class['id'] ] = $this->classes->usage( $class['id'] );
		}
		// An object even when empty or when the keys look like a list.
		return new WP_REST_Response( (object) $usage, 200 );
	}

	public function batch( WP_REST_Request $request ): WP_REST_Response {
		$result = ( new ClassBatch( $this->classes, $this->usage ) )->apply( $request->get_json_params() );
		if ( isset( $result['errors'] ) ) {
			return new WP_REST_Response( $result, 422 );
		}

		$result['idMap']   = (object) $result['idMap'];
		$result['classes'] = array_map( array( self::class, 'itemForJson' ), $result['classes'] );
		return new WP_REST_Response( $result, 200 );
	}

	public function publish( WP_REST_Request $request ): WP_REST_Response {
		$params = $request->get_json_params();
		$ids    = is_array( $params ) ? ( $params['ids'] ?? null ) : null;

		if ( ! is_array( $ids ) || ! array_is_list( $ids ) ) {
			return self::errors( array( array( 'path' => 'ids', 'message' => 'must be an array of class ids' ) ) );
		}

		$errors = array();
		foreach ( $ids as $i => $id ) {
			if ( ! is_int( $id ) || ! $this->classes->exists( $id ) ) {
				$errors[] = array( 'path' => "ids[$i]", 'message' => 'Class not found' );
			}
		}
		if ( $errors ) {
			return self::errors( $errors );
		}

		return new WP_REST_Response( array( 'published' => $this->classes->publish( $ids ) ), 200 );
	}

	/**
	 * "12,15" → [12, 15]; null when missing, empty, not positive integers, or more than MAX_IDS.
	 *
	 * @param mixed $raw
	 * @return int[]|null
	 */
	private static function parseIds( $raw ): ?array {
		if ( ! is_string( $raw ) || '' === trim( $raw ) ) {
			return null;
		}
		$ids = array();
		foreach ( explode( ',', $raw ) as $part ) {
			$part = trim( $part );
			if ( ! preg_match( '/^[1-9][0-9]*$/', $part ) ) {
				return null;
			}
			$ids[] = (int) $part;
		}
		return count( $ids ) <= self::MAX_IDS ? $ids : null;
	}

	/** Styles shaped so empty objects reach the editor as {} rather than []. */
	private static function itemForJson( array $item ): array {
		$item['styles'] = DocumentJson::stylesForJson( $item['styles'] );
		return $item;
	}

	private static function errors( array $errors ): WP_REST_Response {
		return new WP_REST_Response( array( 'errors' => $errors ), 422 );
	}
}
