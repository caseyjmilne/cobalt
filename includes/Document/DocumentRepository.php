<?php

namespace Cobalt\Document;

use Cobalt\Document\Document;
use Cobalt\Document\DocumentMigrator;
use Cobalt\Document\DocumentNormalizer;
use Cobalt\Document\DocumentValidator;

/**
 * Loads and saves documents in post meta (spec §1).
 */
class DocumentRepository {

	const META_KEY          = '_pb_document';
	const COMPILED_META_KEY = '_pb_compiled';

	/** @var DocumentValidator */
	private $validator;

	/** @var DocumentMigrator */
	private $migrator;

	/** @var DocumentNormalizer */
	private $normalizer;

	public function __construct( DocumentValidator $validator, DocumentMigrator $migrator, DocumentNormalizer $normalizer ) {
		$this->validator  = $validator;
		$this->migrator   = $migrator;
		$this->normalizer = $normalizer;
	}

	/**
	 * Returns the post's document at the current schema version.
	 * Migrated documents are not written back here; only an explicit save() does that.
	 */
	public function load( int $postId ): array {
		$raw = get_post_meta( $postId, self::META_KEY, true );

		if ( ! is_string( $raw ) || '' === $raw ) {
			return Document::emptyDocument();
		}

		$document = json_decode( $raw, true );
		if ( ! is_array( $document ) ) {
			error_log( sprintf( '[cobalt] Invalid document JSON in post %d: %s', $postId, json_last_error_msg() ) );
			return Document::emptyDocument();
		}

		return $this->migrator->migrate( $document );
	}

	/**
	 * Normalizes, validates and stores the document. Any validation error blocks the write.
	 *
	 * @return array<int, array{path: string, message: string}> Errors; empty when saved.
	 */
	public function save( int $postId, array $document ): array {
		$document = $this->normalizer->normalize( $document );
		$errors   = $this->validator->validate( $document );

		if ( $errors ) {
			return $errors;
		}

		$json = $this->encode( $document );
		if ( false === $json ) {
			return array(
				array(
					'path'    => '',
					'message' => 'could not be encoded as JSON',
				),
			);
		}

		update_post_meta( $postId, self::META_KEY, wp_slash( $json ) );

		/**
		 * Fires after a document is saved. The CSS compiler hooks in here to write _pb_compiled.
		 *
		 * @param int   $postId   Post ID.
		 * @param array $document The saved document.
		 */
		do_action( 'cobalt_document_saved', $postId, $document );

		return array();
	}

	/**
	 * @return string|false
	 */
	public function encode( array $document ) {
		return wp_json_encode( $this->normalizer->forJson( $document ), JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE );
	}
}
