<?php

namespace Cobalt\Rest;

use Cobalt\Document\DocumentJson;
use Cobalt\Document\DocumentRepository;
use WP_Error;
use WP_REST_Request;
use WP_REST_Response;
use WP_REST_Server;

/**
 * GET/POST /cobalt/v1/test-document: the editor's document while developing outside of posts.
 * It only talks to a DocumentRepository, so the storage behind it can change without this class.
 */
class TestDocumentController {

	const NAMESPACE = 'cobalt/v1';
	const ROUTE     = '/test-document';

	/** @var DocumentRepository */
	private $repository;

	public function __construct( DocumentRepository $repository ) {
		$this->repository = $repository;
	}

	public function register_routes(): void {
		register_rest_route(
			self::NAMESPACE,
			self::ROUTE,
			array(
				array(
					'methods'             => WP_REST_Server::READABLE,
					'callback'            => array( $this, 'get_document' ),
					'permission_callback' => array( $this, 'check_permission' ),
				),
				array(
					'methods'             => WP_REST_Server::CREATABLE,
					'callback'            => array( $this, 'save_document' ),
					'permission_callback' => array( $this, 'check_permission' ),
				),
			)
		);
	}

	/**
	 * @return true|WP_Error
	 */
	public function check_permission() {
		if ( current_user_can( 'manage_options' ) ) {
			return true;
		}

		return new WP_Error( 'rest_forbidden', __( 'You are not allowed to edit the Cobalt document.', 'cobalt' ), array( 'status' => 403 ) );
	}

	public function get_document( WP_REST_Request $request ): WP_REST_Response {
		// Shaped so empty objects reach the editor as {} rather than [].
		return new WP_REST_Response( array( 'document' => DocumentJson::toJsonShape( $this->repository->load() ) ), 200 );
	}

	public function save_document( WP_REST_Request $request ): WP_REST_Response {
		$params   = $request->get_json_params();
		$document = is_array( $params ) ? ( $params['document'] ?? null ) : null;

		if ( ! is_array( $document ) ) {
			return self::errors(
				array(
					array(
						'path'    => 'document',
						'message' => 'must be a document object',
					),
				)
			);
		}

		$errors = $this->repository->save( $document );
		if ( $errors ) {
			return self::errors( $errors );
		}

		return new WP_REST_Response( array( 'saved' => true ), 200 );
	}

	private static function errors( array $errors ): WP_REST_Response {
		return new WP_REST_Response( array( 'errors' => $errors ), 422 );
	}
}
