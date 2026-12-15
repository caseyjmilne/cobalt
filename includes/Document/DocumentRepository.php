<?php

namespace Cobalt\Document;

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

	public function __construct( DocumentStorage $storage, DocumentValidator $validator, DocumentMigrator $migrator, DocumentNormalizer $normalizer ) {
		$this->storage    = $storage;
		$this->validator  = $validator;
		$this->migrator   = $migrator;
		$this->normalizer = $normalizer;
	}

	/**
	 * The document at the current schema version. Migrated documents are not written back here;
	 * only an explicit save() does that.
	 */
	public function load(): array {
		return $this->migrator->migrate( $this->storage->load() );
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
