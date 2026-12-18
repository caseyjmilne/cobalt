<?php

namespace Cobalt\Document;

use RuntimeException;

/**
 * Where a document is kept, in two slots:
 *
 * - preview: the editor's saved state. Autosave and history write here.
 * - published: the live state visitors see. Written only by publish(), which copies preview.
 *
 * DocumentRepository works with any implementation, so the test option and post meta differ in
 * storage only.
 */
interface DocumentStorage {

	/**
	 * The document's id in the class usage index: a post id, or the test document's option key.
	 *
	 * @return int|string
	 */
	public function documentId();

	/**
	 * The preview document, or a blank page when none (valid) is stored.
	 */
	public function loadPreview(): array;

	/**
	 * Stores the preview document and its modified time. Never touches published.
	 *
	 * @throws RuntimeException When the document cannot be encoded or stored.
	 */
	public function savePreview( array $document ): void;

	/**
	 * The published document, or null when it was never published (or is unreadable).
	 */
	public function loadPublished(): ?array;

	/**
	 * Copies preview to published, exactly, and sets the published time.
	 *
	 * @throws RuntimeException When there is no preview to publish.
	 */
	public function publish(): void;

	/**
	 * Copies published back to preview, exactly, and sets the preview modified time.
	 *
	 * @throws RuntimeException When it was never published.
	 */
	public function revertToPublished(): void;

	/**
	 * Stores the published document's compiled output (HTML and CSS), for the front end.
	 *
	 * @param array{html: string, css: string, publishedAt: int} $compiled
	 */
	public function saveCompiled( array $compiled ): void;

	/**
	 * @return array{html: string, css: string, publishedAt: int}|null
	 */
	public function loadCompiled(): ?array;

	/**
	 * @return array{previewModified: int|null, publishedAt: int|null, hasUnpublished: bool}
	 *         Unix times; hasUnpublished: the preview differs from published (or exists and was
	 *         never published).
	 */
	public function status(): array;
}
