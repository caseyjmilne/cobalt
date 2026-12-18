<?php

namespace Cobalt\Document;

use Cobalt\Classes\ClassRepository;
use Cobalt\Classes\ClassUsageIndex;
use Cobalt\Document\DocumentHistory;
use Cobalt\Document\DocumentRepository;
use Cobalt\Document\HistoryStorage;
use Cobalt\Render\CssCompiler;
use Cobalt\Render\DocumentRenderer;

/**
 * Publishing a document: what visitors see becomes the preview.
 *
 * publish(): 1. validate the preview (any error: nothing is written); 2. copy preview to
 * published (and set the published time); 3. publish the classes the document uses (their
 * drafts become live too); 4. recompile the published HTML and CSS cache.
 */
class Publisher {

	/** @var ClassRepository */
	private $classes;

	/** @var DocumentRenderer */
	private $renderer;

	/** @var CssCompiler */
	private $css;

	public function __construct( ClassRepository $classes, DocumentRenderer $renderer, CssCompiler $css ) {
		$this->classes  = $classes;
		$this->renderer = $renderer;
		$this->css      = $css;
	}

	/**
	 * @return array{errors: array<int, array{path: string, message: string}>}|array{publishedAt: int, publishedClasses: int[]}
	 * @throws \RuntimeException When nothing was ever saved to preview: there is nothing to publish.
	 */
	public function publish( DocumentRepository $repository ): array {
		if ( null === $repository->status()['previewModified'] ) {
			throw new \RuntimeException( 'There is nothing to publish yet.' );
		}

		$errors = $repository->validatePreview();
		if ( $errors ) {
			return array( 'errors' => $errors );
		}

		$repository->publish();
		$publishedClasses = $this->classes->publish( ClassUsageIndex::classesUsedBy( $repository->documentId() ) );

		// What is live now uses these classes; classes deleted in the editor that no live page uses
		// any more are removed.
		$document = $repository->loadPublished();
		( new ClassUsageIndex() )->syncPublished( $repository->documentId(), $document );
		$this->classes->purgeDeleted();

		$publishedAt = (int) $repository->status()['publishedAt'];
		$repository->saveCompiled(
			array(
				'html'        => $this->renderer->render( $document ),
				'css'         => $this->css->compile( $document ),
				'publishedAt' => $publishedAt,
			)
		);

		return array(
			'publishedAt'      => $publishedAt,
			'publishedClasses' => $publishedClasses,
			'status'           => $this->status( $repository ),
		);
	}

	/**
	 * The document's publish status, counting its classes too: a page whose only change is to a
	 * class it uses has something to publish (Publish publishes its classes).
	 *
	 * @return array{previewModified: int|null, publishedAt: int|null, hasUnpublished: bool, unpublishedClasses: int[]}
	 */
	public function status( DocumentRepository $repository ): array {
		$status  = $repository->status();
		$classes = array_values( array_filter( ClassUsageIndex::classesUsedBy( $repository->documentId() ), array( $this->classes, 'hasUnpublishedChanges' ) ) );

		// Nothing saved yet: nothing can be published.
		$status['hasUnpublished']     = null !== $status['previewModified'] && ( $status['hasUnpublished'] || (bool) $classes );
		$status['unpublishedClasses'] = $classes;
		return $status;
	}

	/**
	 * What publishing would change elsewhere: the document's classes that have unpublished
	 * changes and that other documents use too.
	 *
	 * @return array<int, array{id: int, name: string, otherDocuments: array<int, int|string>}>
	 */
	public function impact( DocumentRepository $repository ): array {
		$documentId = $repository->documentId();
		$impact     = array();

		foreach ( $this->classes->findMany( ClassUsageIndex::classesUsedBy( $documentId ) ) as $class ) {
			if ( ! $this->classes->hasUnpublishedChanges( $class['id'] ) ) {
				continue;
			}
			$others = array_values(
				array_filter(
					$this->classes->usage( $class['id'] ),
					static function ( $id ) use ( $documentId ) {
						return $id !== $documentId;
					}
				)
			);
			if ( $others ) {
				$impact[] = array(
					'id'             => $class['id'],
					'name'           => $class['name'],
					'otherDocuments' => $others,
				);
			}
		}

		return $impact;
	}

	/**
	 * Copies published back to preview and records it as a history point, so it can be undone.
	 * The classes the published page uses lose their unpublished changes too (that part is not
	 * undoable: history points hold documents).
	 * Returns the preview and the history, as the document GET does.
	 *
	 * @param int $at Milliseconds since the epoch, for the history point.
	 * @return array{document: array, history: array, status: array}
	 * @throws \RuntimeException When the document was never published.
	 */
	public function revert( DocumentRepository $repository, HistoryStorage $historyStorage, int $at ): array {
		$document = $repository->revertToPublished();
		// The live page's classes go back to what is live too: deleted ones come back, and their
		// draft styles and names are dropped (wherever they were edited).
		foreach ( ClassUsageIndex::classIdsIn( $document ) as $classId ) {
			$this->classes->restore( $classId );
			$this->classes->discardDraft( $classId );
		}
		$history = DocumentHistory::append(
			DocumentHistory::sanitize( $historyStorage->load(), array( $repository, 'check' ) ),
			$document,
			'Revert to published',
			$at
		);
		$historyStorage->save( $history );

		return array(
			'document' => $document,
			'history'  => $history,
			'status'   => $this->status( $repository ),
		);
	}
}
