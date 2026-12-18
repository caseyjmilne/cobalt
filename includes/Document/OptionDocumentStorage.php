<?php

namespace Cobalt\Document;

use Cobalt\Document\SlotDocumentStorage;

/**
 * Test-mode storage: the test document in wp_options rows (not autoloaded), as preview and
 * published (see SlotDocumentStorage):
 *
 * - cobalt_test_document_preview, cobalt_test_document (published)
 * - cobalt_test_document_preview_modified, cobalt_test_document_published_at
 */
class OptionDocumentStorage extends SlotDocumentStorage {

	/** The published option, and the test document's id (e.g. in the class usage index). */
	const OPTION_KEY = 'cobalt_test_document';

	/** @var string */
	private $optionKey;

	public function __construct( string $optionKey = self::OPTION_KEY ) {
		$this->optionKey = $optionKey;
	}

	public function documentId() {
		return $this->optionKey;
	}

	/** The option for a slot: the key itself for published, else the key with the slot as suffix. */
	public function optionName( string $slot ): string {
		return self::SLOT_PUBLISHED === $slot ? $this->optionKey : $this->optionKey . '_' . $slot;
	}

	protected function read( string $slot ): ?string {
		$raw = get_option( $this->optionName( $slot ), null );
		if ( is_int( $raw ) ) {
			$raw = (string) $raw;
		}
		return is_string( $raw ) && '' !== $raw ? $raw : null;
	}

	protected function write( string $slot, string $value ): void {
		// Options are stored as given (no unslashing), so no wp_slash() here. Not autoloaded.
		update_option( $this->optionName( $slot ), $value, false );
	}

	protected function remove( string $slot ): void {
		delete_option( $this->optionName( $slot ) );
	}

	protected function describe(): string {
		return 'option ' . $this->optionKey;
	}
}
