<?php

namespace Cobalt\Document;

use Cobalt\Document\Document;
use Cobalt\Document\DocumentJson;
use Cobalt\Document\DocumentStorage;
use RuntimeException;

/**
 * Test-mode storage: one document in a wp_options row, for developing outside of posts.
 * A missing or invalid option loads the minimal fixture.
 */
class OptionDocumentStorage implements DocumentStorage {

	const OPTION_KEY = 'cobalt_test_document';

	/** @var string */
	private $optionKey;

	/** @var string */
	private $fallbackPath;

	public function __construct( string $optionKey = self::OPTION_KEY, ?string $fallbackPath = null ) {
		$this->optionKey    = $optionKey;
		$this->fallbackPath = $fallbackPath ?? dirname( __DIR__, 2 ) . '/tests/fixtures/documents/minimal.json';
	}

	public function load(): array {
		$raw = get_option( $this->optionKey, null );

		if ( is_string( $raw ) && '' !== $raw ) {
			$document = DocumentJson::decode( $raw );
			if ( null !== $document ) {
				return $document;
			}
			error_log( sprintf( '[cobalt] Invalid document JSON in option %s: %s', $this->optionKey, json_last_error_msg() ) );
		}

		return $this->fallback();
	}

	public function save( array $document ): void {
		$json = DocumentJson::encode( $document );
		if ( false === $json ) {
			throw new RuntimeException( 'The document could not be encoded as JSON.' );
		}

		// Options are stored as given (no unslashing), so no wp_slash() here. Not autoloaded.
		update_option( $this->optionKey, $json, false );
	}

	private function fallback(): array {
		$json     = is_readable( $this->fallbackPath ) ? file_get_contents( $this->fallbackPath ) : false;
		$document = is_string( $json ) ? DocumentJson::decode( $json ) : null;

		return $document ?? Document::emptyDocument();
	}
}
