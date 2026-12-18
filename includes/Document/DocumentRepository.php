<?php

namespace Cobalt\Document;

use Cobalt\Classes\ClassUsageIndex;
use Cobalt\Document\DocumentMigrator;
use Cobalt\Document\DocumentNormalizer;
use Cobalt\Document\DocumentStorage;
use Cobalt\Document\DocumentValidator;
use RuntimeException;

/**
 * Loads and saves a document through any DocumentStorage: migrates on load, normalizes and
 * validates before save.
 */
class DocumentRepository {

	/** @var DocumentStorage */
	private $storage;

	/** @var DocumentValidator */
	private $validator;

	/** @var DocumentMigrator */
	private $migrator;

	/** @var DocumentNormalizer */
	private $normalizer;

	/** @var ClassUsageIndex|null */
	private $classUsage;

	/**
	 * @param ClassUsageIndex|null $classUsage Updated after each save with the classes the document uses.
	 */
	public function __construct( DocumentStorage $storage, DocumentValidator $validator, DocumentMigrator $migrator, DocumentNormalizer $normalizer, ?ClassUsageIndex $classUsage = null ) {
		$this->storage    = $storage;
		$this->validator  = $validator;
		$this->migrator   = $migrator;
		$this->normalizer = $normalizer;
		$this->classUsage = $classUsage;
	}

	/**
	 * The preview document (the editor's saved state) at the current schema version. Migrated
	 * documents are not written back here; only an explicit savePreview() does that.
	 */
	public function loadPreview(): array {
		return $this->migrator->migrate( $this->storage->loadPreview() );
	}

	/** The published document (what visitors see) at the current schema version, or null if never published. */
	public function loadPublished(): ?array {
		$document = $this->storage->loadPublished();
		return null === $document ? null : $this->migrator->migrate( $document );
	}

	/**
	 * Copies the stored preview to published, exactly. Callers validate the preview first.
	 *
	 * @throws RuntimeException When there is no preview to publish.
	 */
	public function publish(): void {
		$this->storage->publish();
	}

	/**
	 * Errors in the stored preview, checked as a save would (migrated, normalized, validated).
	 *
	 * @return array<int, array{path: string, message: string}>
	 */
	public function validatePreview(): array {
		return $this->validator->validate( $this->normalizer->normalize( $this->loadPreview() ) );
	}

	/**
	 * Copies published back to preview, exactly, and updates the class usage index to match.
	 * Not validated: it is what visitors see, even if a class it used was deleted since.
	 *
	 * @throws RuntimeException When it was never published.
	 */
	public function revertToPublished(): array {
		$this->storage->revertToPublished();
		$document = $this->loadPreview();
		if ( $this->classUsage ) {
			$this->classUsage->sync( $this->storage->documentId(), $document );
		}
		return $document;
	}

	/** @param array{html: string, css: string, publishedAt: int} $compiled */
	public function saveCompiled( array $compiled ): void {
		$this->storage->saveCompiled( $compiled );
	}

	/** @return array{html: string, css: string, publishedAt: int}|null */
	public function loadCompiled(): ?array {
		return $this->storage->loadCompiled();
	}

	/**
	 * @return array{previewModified: int|null, publishedAt: int|null, hasUnpublished: bool}
	 */
	public function status(): array {
		return $this->storage->status();
	}

	/** The document's id: a post id, or the test document's option key. */
	public function documentId() {
		return $this->storage->documentId();
	}

	/**
	 * A document brought to the current version and cleaned as save() would, or null when it does
	 * not validate. Used for documents that are kept but not saved as the page, such as restore
	 * points in the history.
	 */
	public function check( array $document ): ?array {
		$document = $this->normalizer->normalize( $this->migrator->migrate( $document ) );
		return $this->validator->validate( $document ) ? null : $document;
	}

	/**
	 * Normalizes, validates and stores the document as the preview (autosave). Any validation
	 * error blocks the write. Published is never touched.
	 *
	 * @return array<int, array{path: string, message: string}> Errors; empty when saved.
	 */
	public function savePreview( array $document ): array {
		$document = $this->normalizer->normalize( $document );
		$errors   = $this->validator->validate( $document );

		if ( $errors ) {
			return $errors;
		}

		try {
			$this->storage->savePreview( $document );
			if ( $this->classUsage ) {
				$this->classUsage->sync( $this->storage->documentId(), $document );
			}
		} catch ( RuntimeException $exception ) {
			return array(
				array(
					'path'    => '',
					'message' => $exception->getMessage(),
				),
			);
		}

		return array();
	}
}
