<?php

namespace Cobalt\Document;

use Cobalt\Document\DocumentHistory;
use Cobalt\Document\HistoryStorage;

/**
 * A post's undo history in post meta, next to its document.
 */
class PostMetaHistoryStorage implements HistoryStorage {

	const META_KEY = '_cobalt_history';

	/** @var int */
	private $postId;

	public function __construct( int $postId ) {
		$this->postId = $postId;
	}

	public function load(): ?array {
		$raw = get_post_meta( $this->postId, self::META_KEY, true );
		return is_string( $raw ) && '' !== $raw ? DocumentHistory::decode( $raw ) : null;
	}

	public function save( array $history ): void {
		$json = DocumentHistory::encode( $history );
		if ( false !== $json ) {
			// update_post_meta() unslashes its value, so slash it to keep JSON backslashes.
			update_post_meta( $this->postId, self::META_KEY, wp_slash( $json ) );
		}
	}
}
