<?php

namespace Cobalt\Document;

/**
 * Where a document's undo history is kept, so restore points survive a reload. Like
 * DocumentStorage, swapped from the test option to post meta in one place (cobalt.php).
 */
interface HistoryStorage {

	/**
	 * The stored history (see DocumentHistory::sanitize for the shape), or null when there is none.
	 */
	public function load(): ?array;

	public function save( array $history ): void;
}
