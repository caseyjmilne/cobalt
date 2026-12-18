<?php

namespace Cobalt\Rest;

use Cobalt\Document\BuilderMode;
use Cobalt\Document\DocumentHistory;
use Cobalt\Document\DocumentJson;
use Cobalt\Document\DocumentRepository;
use Cobalt\Document\HistoryStorage;
use Cobalt\Document\Publisher;
use WP_Error;
use WP_REST_Request;
use WP_REST_Response;
use WP_REST_Server;

/**
 * GET/POST /cobalt/v1/documents/{id}: a page's Cobalt document and undo history.
 *
 * GET  → { document, history }            (a blank page and null history before the first save)
 * POST { document, history? } → { saved: true } or 422 { errors }
 *
 * Needs permission to edit that post, which must be of a type Cobalt supports. The first save
 * turns the post's builder mode on, so the front end shows the Cobalt document from then on.
 */
class DocumentController {

	const NAMESPACE = 'cobalt/v1';
	const ROUTE     = '/documents/(?P<id>\d+)';

	/** @var callable(int): DocumentRepository */
	private $repositoryFor;

	/** @var callable(int): HistoryStorage */
	private $historyFor;

	/**
	 * @param callable $repositoryFor Gives the DocumentRepository of a post id.
	 * @param callable $historyFor    Gives the HistoryStorage of a post id.
	 */
	/** @var Publisher|null */
	private $publisher;

	/**
	 * @param Publisher|null $publisher Adds the publish status to the responses.
	 */
	public function __construct( callable $repositoryFor, callable $historyFor, ?Publisher $publisher = null ) {
		$this->repositoryFor = $repositoryFor;
		$this->historyFor    = $historyFor;
		$this->publisher     = $publisher;
	}

	/** Adds the publish status ({ previewModified, publishedAt, hasUnpublished, unpublishedClasses }). */
	private function withStatus( array $body, DocumentRepository $repository ): array {
		return $this->publisher ? $body + array( 'status' => $this->publisher->status( $repository ) ) : $body;
	}

	public static function url( int $postId ): string {
		return rest_url( self::NAMESPACE . '/documents/' . $postId );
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
	public function check_permission( WP_REST_Request $request ) {
		$id = (int) $request->get_param( 'id' );

		if ( ! BuilderMode::supports( $id ) ) {
			return new WP_Error( 'rest_post_invalid_id', __( 'There is no page with this id that Cobalt can edit.', 'cobalt' ), array( 'status' => 404 ) );
		}
		if ( ! current_user_can( 'edit_post', $id ) ) {
			return new WP_Error( 'rest_forbidden', __( 'You are not allowed to edit this page with Cobalt.', 'cobalt' ), array( 'status' => 403 ) );
		}
		return true;
	}

	public function get_document( WP_REST_Request $request ): WP_REST_Response {
		$id         = (int) $request->get_param( 'id' );
		$repository = $this->repository( $id );
		$history    = DocumentHistory::sanitize( $this->history( $id )->load(), array( $repository, 'check' ) );

		// Shaped so empty objects reach the editor as {} rather than [].
		return new WP_REST_Response(
			$this->withStatus(
				array(
					'document' => DocumentJson::toJsonShape( $repository->loadPreview() ),
					'history'  => $history ? DocumentHistory::toJsonShape( $history ) : null,
				),
				$repository
			),
			200
		);
	}

	public function save_document( WP_REST_Request $request ): WP_REST_Response {
		$id       = (int) $request->get_param( 'id' );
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

		$repository = $this->repository( $id );
		$errors     = $repository->savePreview( $document );
		if ( $errors ) {
			return self::errors( $errors );
		}

		if ( isset( $params['history'] ) ) {
			$history = DocumentHistory::sanitize( $params['history'], array( $repository, 'check' ) );
			if ( $history ) {
				// The current point is exactly the document just saved.
				$history['entries'][ $history['index'] ]['document'] = $repository->check( $document );
				$this->history( $id )->save( $history );
			}
		}

		BuilderMode::enable( $id );

		// A page opened in Cobalt straight from "Add New" is still an auto-draft: keep it as a draft.
		if ( 'auto-draft' === get_post_status( $id ) ) {
			wp_update_post(
				array(
					'ID'          => $id,
					'post_status' => 'draft',
				)
			);
		}

		return new WP_REST_Response( $this->withStatus( array( 'saved' => true ), $repository ), 200 );
	}

	private function repository( int $id ): DocumentRepository {
		return call_user_func( $this->repositoryFor, $id );
	}

	private function history( int $id ): HistoryStorage {
		return call_user_func( $this->historyFor, $id );
	}

	private static function errors( array $errors ): WP_REST_Response {
		return new WP_REST_Response( array( 'errors' => $errors ), 422 );
	}
}
