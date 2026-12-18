<?php

namespace Cobalt\Document;

use Cobalt\Document\Document;
use Cobalt\Document\DocumentJson;
use Cobalt\Document\DocumentStorage;
use RuntimeException;

/**
 * The preview/published logic shared by the post meta and option storages, over four raw values:
 * the two documents (JSON strings) and their times (unix seconds).
 *
 * Migration from the single slot: before preview/published, the one document was stored under
 * the key that is now published. Data there without a published time is that old document: on
 * first use it moves to preview, and published stays empty until the first publish.
 */
abstract class SlotDocumentStorage implements DocumentStorage {

	const SLOT_PREVIEW          = 'preview';
	const SLOT_PUBLISHED        = 'published';
	const SLOT_PREVIEW_MODIFIED = 'preview_modified';
	const SLOT_PUBLISHED_AT     = 'published_at';
	const SLOT_COMPILED         = 'compiled';

	/** @var bool */
	private $migrated = false;

	/** The raw value in a slot, or null when there is none. */
	abstract protected function read( string $slot ): ?string;

	abstract protected function write( string $slot, string $value ): void;

	abstract protected function remove( string $slot ): void;

	/** For error logs: where the document is, e.g. "post 12" or "option cobalt_test_document". */
	abstract protected function describe(): string;

	/** Called after the preview is stored. */
	protected function previewSaved( array $document ): void {}

	/** Called after a publish. */
	protected function published(): void {}

	/** The current time (unix seconds); overridable in tests. */
	public function now(): int {
		return time();
	}

	public function loadPreview(): array {
		$this->migrate();
		return $this->decode( self::SLOT_PREVIEW ) ?? Document::emptyDocument();
	}

	public function savePreview( array $document ): void {
		$this->migrate();
		$json = DocumentJson::encode( $document );
		if ( false === $json ) {
			throw new RuntimeException( 'The document could not be encoded as JSON.' );
		}

		$this->write( self::SLOT_PREVIEW, $json );
		$this->write( self::SLOT_PREVIEW_MODIFIED, (string) $this->now() );
		$this->previewSaved( $document );
	}

	public function loadPublished(): ?array {
		$this->migrate();
		return null === $this->read( self::SLOT_PUBLISHED_AT ) ? null : $this->decode( self::SLOT_PUBLISHED );
	}

	public function publish(): void {
		$this->migrate();
		$preview = $this->read( self::SLOT_PREVIEW );
		if ( null === $preview ) {
			throw new RuntimeException( 'There is no preview to publish.' );
		}

		// The same bytes: published is exactly what was previewed.
		$this->write( self::SLOT_PUBLISHED, $preview );
		$this->write( self::SLOT_PUBLISHED_AT, (string) $this->now() );
		$this->published();
	}

	public function revertToPublished(): void {
		$this->migrate();
		$published = $this->read( self::SLOT_PUBLISHED );
		if ( null === $published || null === $this->read( self::SLOT_PUBLISHED_AT ) ) {
			throw new RuntimeException( 'The document was never published.' );
		}

		$this->write( self::SLOT_PREVIEW, $published );
		$this->write( self::SLOT_PREVIEW_MODIFIED, (string) $this->now() );
	}

	public function saveCompiled( array $compiled ): void {
		$json = wp_json_encode( $compiled, JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE );
		if ( false === $json ) {
			throw new RuntimeException( 'The compiled output could not be encoded as JSON.' );
		}
		$this->write( self::SLOT_COMPILED, $json );
	}

	public function loadCompiled(): ?array {
		$raw = $this->read( self::SLOT_COMPILED );
		$compiled = null === $raw ? null : json_decode( $raw, true );
		return is_array( $compiled ) && isset( $compiled['html'], $compiled['css'] ) ? $compiled : null;
	}

	public function status(): array {
		$this->migrate();
		$preview     = $this->read( self::SLOT_PREVIEW );
		$publishedAt = $this->time( self::SLOT_PUBLISHED_AT );

		return array(
			'previewModified' => $this->time( self::SLOT_PREVIEW_MODIFIED ),
			'publishedAt'     => $publishedAt,
			'hasUnpublished'  => null !== $preview && ( null === $publishedAt || $preview !== $this->read( self::SLOT_PUBLISHED ) ),
		);
	}

	/** Moves an old single-slot document to preview (once per storage object; a no-op after). */
	private function migrate(): void {
		if ( $this->migrated ) {
			return;
		}
		$this->migrated = true;

		$legacy = $this->read( self::SLOT_PUBLISHED );
		if ( null === $legacy || null !== $this->read( self::SLOT_PUBLISHED_AT ) ) {
			return;
		}
		if ( null === $this->read( self::SLOT_PREVIEW ) ) {
			$this->write( self::SLOT_PREVIEW, $legacy );
			$this->write( self::SLOT_PREVIEW_MODIFIED, (string) $this->now() );
		}
		$this->remove( self::SLOT_PUBLISHED );
	}

	private function decode( string $slot ): ?array {
		$raw = $this->read( $slot );
		if ( null === $raw ) {
			return null;
		}
		$document = DocumentJson::decode( $raw );
		if ( null === $document ) {
			error_log( sprintf( '[cobalt] Invalid %s document JSON in %s: %s', $slot, $this->describe(), json_last_error_msg() ) );
		}
		return $document;
	}

	private function time( string $slot ): ?int {
		$raw = $this->read( $slot );
		return null !== $raw && ctype_digit( $raw ) ? (int) $raw : null;
	}
}
