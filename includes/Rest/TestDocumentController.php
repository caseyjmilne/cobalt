<?php

namespace Cobalt\Rest;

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
 * GET/POST /cobalt/v1/test-document: the editor's document, and its undo history, while
 * developing outside of posts. It only talks to a DocumentRepository and a HistoryStorage, so the
 * storage behind them can change without this class.
 *
 * GET  → { document, history }            (history is null when none is stored)
 * POST { document, history? } → { saved: true } or 422 { errors }
 *
 * The history is saved only with a valid document. Each restore point is checked like the
 * document; points that do not validate are dropped, and at most 10 are kept.
 */
class TestDocumentController {

	const NAMESPACE = 'cobalt/v1';
	const ROUTE     = '/test-document';

	/** @var DocumentRepository */
	private $repository;

	/** @var HistoryStorage|null */
	private $history;

	/** @var Publisher|null */
	private $publisher;

	/**
	 * @param Publisher|null $publisher Adds the publish status to the responses.
	 */
	public function __construct( DocumentRepository $repository, ?HistoryStorage $history = null, ?Publisher $publisher = null ) {
		$this->repository = $repository;
		$this->history    = $history;
		$this->publisher  = $publisher;
	}

	/** Adds the publish status ({ previewModified, publishedAt, hasUnpublished, unpublishedClasses }). */
	private function withStatus( array $body ): array {
		return $this->publisher ? $body + array( 'status' => $this->publisher->status( $this->repository ) ) : $body;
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
		$history = $this->history ? DocumentHistory::sanitize( $this->history->load(), array( $this->repository, 'check' ) ) : null;

		// Shaped so empty objects reach the editor as {} rather than [].
		return new WP_REST_Response(
			$this->withStatus(
				array(
					'document' => DocumentJson::toJsonShape( $this->repository->loadPreview() ),
					'history'  => $history ? DocumentHistory::toJsonShape( $history ) : null,
				)
			),
			200
		);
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

		$errors = $this->repository->savePreview( $document );
		if ( $errors ) {
			return self::errors( $errors );
		}

		if ( $this->history && isset( $params['history'] ) ) {
			$history = DocumentHistory::sanitize( $params['history'], array( $this->repository, 'check' ) );
			if ( $history ) {
				// The current point is exactly the document just saved.
				$history['entries'][ $history['index'] ]['document'] = $this->repository->check( $document );
				$this->history->save( $history );
			}
		}

		return new WP_REST_Response( $this->withStatus( array( 'saved' => true ) ), 200 );
	}

	private static function errors( array $errors ): WP_REST_Response {
		return new WP_REST_Response( array( 'errors' => $errors ), 422 );
	}
}
