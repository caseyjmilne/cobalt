<?php

namespace Cobalt\Document;

use RuntimeException;

/**
 * Where a document is kept. DocumentRepository works with any implementation, so moving from the
 * test option to post meta is a change of storage only.
 */
interface DocumentStorage {

	/**
	 * The stored document, or a fallback document when nothing valid is stored.
	 */
	public function load(): array;

	/**
	 * @throws RuntimeException When the document cannot be encoded or stored.
	 */
	public function save( array $document ): void;
}
