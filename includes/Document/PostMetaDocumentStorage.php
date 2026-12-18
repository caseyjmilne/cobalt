<?php

namespace Cobalt\Document;

use Cobalt\Document\Document;
use Cobalt\Document\DocumentJson;
use Cobalt\Document\DocumentStorage;
use RuntimeException;

/**
 * A post's document in post meta (spec §1). Missing or invalid meta loads an empty document.
 */
class PostMetaDocumentStorage implements DocumentStorage {

	const META_KEY          = '_cobalt_document';
	const COMPILED_META_KEY = '_cobalt_compiled';

	/** @var int */
	private $postId;

	public function __construct( int $postId ) {
		$this->postId = $postId;
	}

	public function documentId() {
		return $this->postId;
	}

	public function load(): array {
		$raw = get_post_meta( $this->postId, self::META_KEY, true );

		if ( ! is_string( $raw ) || '' === $raw ) {
			return Document::emptyDocument();
		}

		$document = DocumentJson::decode( $raw );
		if ( null === $document ) {
			error_log( sprintf( '[cobalt] Invalid document JSON in post %d: %s', $this->postId, json_last_error_msg() ) );
			return Document::emptyDocument();
		}

		return $document;
	}

	public function save( array $document ): void {
		$json = DocumentJson::encode( $document );
		if ( false === $json ) {
			throw new RuntimeException( 'The document could not be encoded as JSON.' );
		}

		// update_post_meta() unslashes its value, so slash it to keep JSON backslashes.
		update_post_meta( $this->postId, self::META_KEY, wp_slash( $json ) );

		/**
		 * Fires after a post's document is saved. The CSS compiler hooks in here to write _cobalt_compiled.
		 *
		 * @param int   $postId   Post ID.
		 * @param array $document The saved document.
		 */
		do_action( 'cobalt_document_saved', $this->postId, $document );
	}
}
