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
	 * The document's id in the class usage index: a post id, or the test document's option key.
	 *
	 * @return int|string
	 */
	public function documentId();

	/**
	 * @throws RuntimeException When the document cannot be encoded or stored.
	 */
	public function save( array $document ): void;
}
