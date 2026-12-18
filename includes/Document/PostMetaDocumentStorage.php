<?php

namespace Cobalt\Document;

use Cobalt\Document\SlotDocumentStorage;

/**
 * A post's document in post meta (spec §1), as preview and published (see SlotDocumentStorage).
 */
class PostMetaDocumentStorage extends SlotDocumentStorage {

	const PREVIEW_META_KEY          = '_cobalt_document_preview';
	const PUBLISHED_META_KEY        = '_cobalt_document';
	const PREVIEW_MODIFIED_META_KEY = '_cobalt_preview_modified';
	const PUBLISHED_AT_META_KEY     = '_cobalt_published_at';
	const COMPILED_META_KEY         = '_cobalt_compiled';

	const KEYS = array(
		self::SLOT_PREVIEW          => self::PREVIEW_META_KEY,
		self::SLOT_PUBLISHED        => self::PUBLISHED_META_KEY,
		self::SLOT_PREVIEW_MODIFIED => self::PREVIEW_MODIFIED_META_KEY,
		self::SLOT_PUBLISHED_AT     => self::PUBLISHED_AT_META_KEY,
		self::SLOT_COMPILED         => self::COMPILED_META_KEY,
	);

	/** @var int */
	private $postId;

	public function __construct( int $postId ) {
		$this->postId = $postId;
	}

	public function documentId() {
		return $this->postId;
	}

	protected function read( string $slot ): ?string {
		$raw = get_post_meta( $this->postId, self::KEYS[ $slot ], true );
		return is_string( $raw ) && '' !== $raw ? $raw : null;
	}

	protected function write( string $slot, string $value ): void {
		// update_post_meta() unslashes its value, so slash it to keep JSON backslashes.
		update_post_meta( $this->postId, self::KEYS[ $slot ], wp_slash( $value ) );
	}

	protected function remove( string $slot ): void {
		delete_post_meta( $this->postId, self::KEYS[ $slot ] );
	}

	protected function describe(): string {
		return 'post ' . $this->postId;
	}

	protected function previewSaved( array $document ): void {
		/**
		 * Fires after a post's preview document is saved (every autosave).
		 *
		 * @param int   $postId   Post ID.
		 * @param array $document The saved document.
		 */
		do_action( 'cobalt_document_preview_saved', $this->postId, $document );
	}

	protected function published(): void {
		/**
		 * Fires after a post's preview is published.
		 *
		 * @param int $postId Post ID.
		 */
		do_action( 'cobalt_document_published', $this->postId );
	}
}
