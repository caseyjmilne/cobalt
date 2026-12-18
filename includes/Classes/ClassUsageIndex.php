<?php

namespace Cobalt\Classes;

use Cobalt\Classes\ClassPostType;
use WP_Post;

/**
 * Which documents use which classes, kept in both directions so neither needs a scan:
 *
 * - document → classes: `_cobalt_used_classes` ([classId, ...]) in the document's post meta; for
 *   the test document (id = its option key) in the option "<key>_used_classes".
 * - class → documents: `_cobalt_class_using_documents` ([documentId, ...]) in the class's post meta.
 *
 * sync() runs on every document save: it diffs the document's classes with the last save's and
 * adds or removes the document on each class that changed.
 *
 * The same index for what is live, updated by syncPublished() on every publish:
 * `_cobalt_published_classes` on documents ("<key>_published_classes" for the test document) and
 * `_cobalt_class_published_in` on classes. A class deleted in the editor is removed for good only
 * once no published document uses it.
 */
final class ClassUsageIndex {

	const DOCUMENT_META_KEY           = '_cobalt_used_classes';
	const CLASS_META_KEY              = '_cobalt_class_using_documents';
	const PUBLISHED_DOCUMENT_META_KEY = '_cobalt_published_classes';
	const CLASS_PUBLISHED_IN_META_KEY = '_cobalt_class_published_in';

	/**
	 * @param int|string $documentId A post id, or the test document's option key.
	 */
	public function sync( $documentId, array $document ): void {
		$current  = self::classIdsIn( $document );
		$previous = self::classesUsedBy( $documentId );

		foreach ( array_diff( $current, $previous ) as $classId ) {
			if ( self::isClass( $classId ) ) {
				$documents = self::documentsUsing( $classId );
				if ( ! in_array( $documentId, $documents, true ) ) {
					$documents[] = $documentId;
					update_post_meta( $classId, self::CLASS_META_KEY, $documents );
				}
			}
		}

		foreach ( array_diff( $previous, $current ) as $classId ) {
			if ( self::isClass( $classId ) ) {
				$documents = array_values( array_filter( self::documentsUsing( $classId ), static function ( $id ) use ( $documentId ) {
					return $id !== $documentId;
				} ) );
				update_post_meta( $classId, self::CLASS_META_KEY, $documents );
			}
		}

		// Only classes that exist are kept, so a deleted class drops out on the next save.
		$kept = array_values( array_filter( $current, array( self::class, 'isClass' ) ) );
		if ( is_int( $documentId ) ) {
			update_post_meta( $documentId, self::DOCUMENT_META_KEY, $kept );
		} else {
			update_option( self::optionKey( $documentId ), $kept, false );
		}
	}

	/**
	 * Removes the class from every document's index (before a forced delete). The documents' JSON
	 * keeps the id: the validator reports it when they are next loaded.
	 */
	public function forgetClass( int $classId ): void {
		foreach ( self::documentsUsing( $classId ) as $documentId ) {
			$kept = array_values( array_diff( self::classesUsedBy( $documentId ), array( $classId ) ) );
			if ( is_int( $documentId ) ) {
				update_post_meta( $documentId, self::DOCUMENT_META_KEY, $kept );
			} else {
				update_option( self::optionKey( (string) $documentId ), $kept, false );
			}
		}
		update_post_meta( $classId, self::CLASS_META_KEY, array() );
	}

	/**
	 * Records the classes of a document as just published, in both directions.
	 *
	 * @param int|string $documentId
	 */
	public function syncPublished( $documentId, array $document ): void {
		$current  = array_values( array_filter( self::classIdsIn( $document ), array( self::class, 'isClass' ) ) );
		$previous = self::classesPublishedBy( $documentId );

		foreach ( array_unique( array_merge( $current, $previous ) ) as $classId ) {
			if ( ! self::isClass( $classId ) ) {
				continue;
			}
			$documents = array_values(
				array_filter(
					self::publishedDocumentsUsing( $classId ) ?? array(),
					static function ( $id ) use ( $documentId ) {
						return $id !== $documentId;
					}
				)
			);
			if ( in_array( $classId, $current, true ) ) {
				$documents[] = $documentId;
			}
			update_post_meta( $classId, self::CLASS_PUBLISHED_IN_META_KEY, $documents );
		}

		if ( is_int( $documentId ) ) {
			update_post_meta( $documentId, self::PUBLISHED_DOCUMENT_META_KEY, $current );
		} else {
			update_option( $documentId . '_published_classes', $current, false );
		}
	}

	/**
	 * The classes the document had when last published.
	 *
	 * @param int|string $documentId
	 * @return int[]
	 */
	public static function classesPublishedBy( $documentId ): array {
		$ids = is_int( $documentId )
			? get_post_meta( $documentId, self::PUBLISHED_DOCUMENT_META_KEY, true )
			: get_option( $documentId . '_published_classes', array() );
		return is_array( $ids ) ? array_values( array_map( 'intval', $ids ) ) : array();
	}

	/**
	 * The published documents that use the class, or null when that was never recorded (the class
	 * was last published before the record existed).
	 *
	 * @return array<int, int|string>|null
	 */
	public static function publishedDocumentsUsing( int $classId ): ?array {
		$ids = get_post_meta( $classId, self::CLASS_PUBLISHED_IN_META_KEY, true );
		return is_array( $ids ) ? array_values( $ids ) : null;
	}

	/**
	 * The class ids on the document's nodes, each once, in the order first used.
	 *
	 * @return int[]
	 */
	public static function classIdsIn( array $document ): array {
		$ids = array();
		foreach ( $document['nodes'] ?? array() as $node ) {
			if ( ! is_array( $node ) || ! isset( $node['classes'] ) || ! is_array( $node['classes'] ) ) {
				continue;
			}
			foreach ( $node['classes'] as $classId ) {
				if ( is_numeric( $classId ) && (int) $classId > 0 ) {
					$ids[ (int) $classId ] = true;
				}
			}
		}
		return array_keys( $ids );
	}

	/**
	 * The classes the document used at its last save.
	 *
	 * @param int|string $documentId
	 * @return int[]
	 */
	public static function classesUsedBy( $documentId ): array {
		$ids = is_int( $documentId )
			? get_post_meta( $documentId, self::DOCUMENT_META_KEY, true )
			: get_option( self::optionKey( $documentId ), array() );
		return is_array( $ids ) ? array_values( array_map( 'intval', $ids ) ) : array();
	}

	/**
	 * @return array<int, int|string>
	 */
	public static function documentsUsing( int $classId ): array {
		$ids = get_post_meta( $classId, self::CLASS_META_KEY, true );
		return is_array( $ids ) ? array_values( $ids ) : array();
	}

	private static function optionKey( string $documentId ): string {
		return $documentId . '_used_classes';
	}

	private static function isClass( int $id ): bool {
		$post = get_post( $id );
		return $post instanceof WP_Post && ClassPostType::POST_TYPE === $post->post_type;
	}
}
