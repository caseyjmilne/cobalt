<?php

namespace Cobalt\Document;

use Cobalt\Document\DocumentHistory;
use Cobalt\Document\HistoryStorage;

/**
 * Test-mode history storage: one wp_options row next to the test document, not autoloaded.
 */
class OptionHistoryStorage implements HistoryStorage {

	const OPTION_KEY = 'cobalt_test_document_history';

	/** @var string */
	private $optionKey;

	public function __construct( string $optionKey = self::OPTION_KEY ) {
		$this->optionKey = $optionKey;
	}

	public function load(): ?array {
		$raw = get_option( $this->optionKey, null );
		return is_string( $raw ) && '' !== $raw ? DocumentHistory::decode( $raw ) : null;
	}

	public function save( array $history ): void {
		$json = DocumentHistory::encode( $history );
		if ( false !== $json ) {
			update_option( $this->optionKey, $json, false );
		}
	}
}
