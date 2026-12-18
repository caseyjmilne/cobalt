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
	 * The document at the current schema version. Migrated documents are not written back here;
	 * only an explicit save() does that.
	 */
	public function load(): array {
		return $this->migrator->migrate( $this->storage->load() );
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
	 * Normalizes, validates and stores the document. Any validation error blocks the write.
	 *
	 * @return array<int, array{path: string, message: string}> Errors; empty when saved.
	 */
	public function save( array $document ): array {
		$document = $this->normalizer->normalize( $document );
		$errors   = $this->validator->validate( $document );

		if ( $errors ) {
			return $errors;
		}

		try {
			$this->storage->save( $document );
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
