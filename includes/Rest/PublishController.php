<?php

namespace Cobalt\Rest;

use Cobalt\Document\BuilderMode;
use Cobalt\Document\DocumentHistory;
use Cobalt\Document\DocumentJson;
use Cobalt\Document\DocumentRepository;
use Cobalt\Document\HistoryStorage;
use Cobalt\Document\Publisher;
use RuntimeException;
use WP_Error;
use WP_REST_Request;
use WP_REST_Response;
use WP_REST_Server;

/**
 * Publishing a document. {id} is a post id, or "test" for the test document.
 *
 * POST /cobalt/v1/documents/{id}/publish        → { publishedAt, publishedClasses, status }, 422 { errors },
 *                                                 or 409 when nothing was ever saved
 * GET  /cobalt/v1/documents/{id}/publish-impact → { classes: [{ id, name, otherDocuments }] }
 * POST /cobalt/v1/documents/{id}/revert         → { document, history, status } or 409 (never published)
 *
 * Needs edit_post on the post (manage_options for the test document). Without a user (no
 * X-WP-Nonce) it is 401.
 */
class PublishController {

	const NAMESPACE = 'cobalt/v1';
	const ID        = '(?P<id>\d+|test)';
	const TEST_ID   = 'test';

	/** @var callable(string): DocumentRepository */
	private $repositoryFor;

	/** @var callable(string): HistoryStorage */
	private $historyFor;

	/** @var Publisher */
	private $publisher;

	/**
	 * @param callable $repositoryFor Gives the DocumentRepository of an id ("12" or "test").
	 * @param callable $historyFor    Gives the HistoryStorage of an id.
	 */
	public function __construct( callable $repositoryFor, callable $historyFor, Publisher $publisher ) {
		$this->repositoryFor = $repositoryFor;
		$this->historyFor    = $historyFor;
		$this->publisher     = $publisher;
	}

	/** The publish URL of a document: a post id, or "test". */
	public static function url( $id, string $action = 'publish' ): string {
		return rest_url( self::NAMESPACE . '/documents/' . $id . '/' . $action );
	}

	public function register_routes(): void {
		$routes = array(
			'publish'        => array( WP_REST_Server::CREATABLE, 'publish' ),
			'publish-impact' => array( WP_REST_Server::READABLE, 'impact' ),
			'revert'         => array( WP_REST_Server::CREATABLE, 'revert' ),
		);
		foreach ( $routes as $action => list( $methods, $callback ) ) {
			register_rest_route(
				self::NAMESPACE,
				'/documents/' . self::ID . '/' . $action,
				array(
					array(
						'methods'             => $methods,
						'callback'            => array( $this, $callback ),
						'permission_callback' => array( $this, 'check_permission' ),
					),
				)
			);
		}
	}

	/**
	 * @return true|WP_Error
	 */
	public function check_permission( WP_REST_Request $request ) {
		$id = (string) $request->get_param( 'id' );

		if ( self::TEST_ID === $id ) {
			return current_user_can( 'manage_options' )
				? true
				: new WP_Error( 'rest_forbidden', __( 'You are not allowed to publish the Cobalt test document.', 'cobalt' ), array( 'status' => rest_authorization_required_code() ) );
		}

		if ( ! is_user_logged_in() ) {
			return new WP_Error( 'rest_forbidden', __( 'You are not allowed to publish this page.', 'cobalt' ), array( 'status' => 401 ) );
		}
		if ( ! BuilderMode::supports( (int) $id ) ) {
			return new WP_Error( 'rest_post_invalid_id', __( 'There is no page with this id that Cobalt can edit.', 'cobalt' ), array( 'status' => 404 ) );
		}
		if ( ! current_user_can( 'edit_post', (int) $id ) ) {
			return new WP_Error( 'rest_forbidden', __( 'You are not allowed to publish this page.', 'cobalt' ), array( 'status' => 403 ) );
		}
		return true;
	}

	public function publish( WP_REST_Request $request ): WP_REST_Response {
		try {
			$result = $this->publisher->publish( $this->repository( $request ) );
		} catch ( RuntimeException $exception ) {
			return new WP_REST_Response(
				array(
					'code'    => 'cobalt_nothing_to_publish',
					'message' => __( 'There is nothing to publish yet.', 'cobalt' ),
				),
				409
			);
		}
		return new WP_REST_Response( $result, isset( $result['errors'] ) ? 422 : 200 );
	}

	public function impact( WP_REST_Request $request ): WP_REST_Response {
		return new WP_REST_Response( array( 'classes' => $this->publisher->impact( $this->repository( $request ) ) ), 200 );
	}

	public function revert( WP_REST_Request $request ): WP_REST_Response {
		$id = (string) $request->get_param( 'id' );
		try {
			$result = $this->publisher->revert( $this->repository( $request ), call_user_func( $this->historyFor, $id ), (int) round( microtime( true ) * 1000 ) );
		} catch ( RuntimeException $exception ) {
			return new WP_REST_Response(
				array(
					'code'    => 'cobalt_never_published',
					'message' => __( 'This document has never been published.', 'cobalt' ),
				),
				409
			);
		}

		// Shaped so empty objects reach the editor as {} rather than [].
		return new WP_REST_Response(
			array(
				'document' => DocumentJson::toJsonShape( $result['document'] ),
				'history'  => DocumentHistory::toJsonShape( $result['history'] ),
				'status'   => $result['status'],
			),
			200
		);
	}

	private function repository( WP_REST_Request $request ): DocumentRepository {
		return call_user_func( $this->repositoryFor, (string) $request->get_param( 'id' ) );
	}
}
