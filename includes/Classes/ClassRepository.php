<?php

namespace Cobalt\Classes;

use Cobalt\Classes\ClassException;
use Cobalt\Classes\ClassPostType;
use Cobalt\Classes\ClassUsageIndex;
use Cobalt\Document\Document;
use Cobalt\Document\DocumentJson;
use Cobalt\Document\DocumentNormalizer;
use WP_Post;

/**
 * Global classes: one `cobalt_class` post per class.
 *
 * - post_title: the published class name, without a leading dot: [a-z0-9-_], unique site-wide.
 * - _cobalt_class_name_preview: the draft name, after a rename in the editor; Publish makes it
 *   the post title. Names are reserved in both forms: no class may take another's draft name or
 *   (once published) its published name.
 * - _cobalt_class_deleted: deleted in the editor. Hidden from the editor (all(), find() in preview)
 *   but kept, with its published styles, while a published page may use it; purgeDeleted()
 *   removes it once none does. A class never published is deleted outright.
 * - menu_order: the class's published position in the site-wide class order (later wins in
 *   the CSS); _cobalt_class_order_preview: its draft position, after a reorder in the editor.
 *   Lists are sorted by position, then by id. New classes go last.
 * - _cobalt_class_data_preview: the editor's draft styles; every editor write goes here.
 * - _cobalt_class_data: the published styles, the only ones the front end reads. Written by
 *   publish() only.
 *
 * Styles have the shape of a node's `styles` (base, breakpoint ids, states) and go through the
 * same allowlist and value sanitizer as node styles.
 */
class ClassRepository {

	const DATA_META_KEY         = '_cobalt_class_data';
	const PREVIEW_META_KEY      = '_cobalt_class_data_preview';
	const NAME_PREVIEW_META_KEY = '_cobalt_class_name_preview';
	const DELETED_META_KEY      = '_cobalt_class_deleted';
	const ORDER_PREVIEW_META_KEY = '_cobalt_class_order_preview';
	const NAME_PATTERN     = '/^[a-z0-9_-]+$/';
	const NAME_MAX_LENGTH  = 64;

	/** @var DocumentNormalizer */
	private $normalizer;

	public function __construct( DocumentNormalizer $normalizer ) {
		$this->normalizer = $normalizer;
	}

	/**
	 * Every class the editor sees (not deleted), in order, with its draft name.
	 *
	 * @return array<int, array{id: int, name: string, order: int}>
	 */
	public function all(): array {
		$items = array();
		foreach ( $this->query() as $post ) {
			if ( $this->isDeleted( (int) $post->ID ) ) {
				continue;
			}
			$items[] = array(
				'id'    => (int) $post->ID,
				'name'  => $this->previewName( $post ),
				'order' => $this->previewOrder( $post ),
			);
		}
		usort(
			$items,
			static function ( array $a, array $b ): int {
				return $a['order'] <=> $b['order'] ?: $a['id'] <=> $b['id'];
			}
		);
		return $items;
	}

	/**
	 * The published names that are live (classes with published styles), by id, deleted classes
	 * included: they stay reserved while a published page may use them.
	 *
	 * @return array<int, string>
	 */
	public function publishedNames(): array {
		$names = array();
		foreach ( $this->query() as $post ) {
			if ( $this->isPublished( (int) $post->ID ) ) {
				$names[ (int) $post->ID ] = (string) $post->post_title;
			}
		}
		return $names;
	}

	/**
	 * The classes a document uses, for the CSS compiler and the markup, in the site-wide class
	 * order: drafts (names, styles and order: preview mode) or the published ones (the live site;
	 * classes deleted in the editor but kept for live pages included).
	 *
	 * @return array<int, array{id: string, name: string, styles: array}>
	 */
	public function stylesFor( array $document, bool $preview ): array {
		$classes = $this->findMany( ClassUsageIndex::classIdsIn( $document ), $preview );
		usort(
			$classes,
			static function ( array $a, array $b ): int {
				return $a['order'] <=> $b['order'] ?: $a['id'] <=> $b['id'];
			}
		);
		return array_map(
			static function ( array $class ): array {
				return array(
					'id'     => (string) $class['id'],
					'name'   => $class['name'],
					'styles' => $class['styles'],
				);
			},
			$classes
		);
	}

	/**
	 * Every class's name, by id.
	 *
	 * @return array<int, string>
	 */
	public function names(): array {
		return array_column( $this->all(), 'name', 'id' );
	}

	/**
	 * A class as the editor sees it (draft name and styles; null once deleted) or, with $preview
	 * false, as published (published name and styles, deleted or not).
	 *
	 * @return array{id: int, name: string, order: int, styles: array}|null
	 */
	public function find( int $id, bool $preview = true ): ?array {
		$post = $this->post( $id );
		if ( ! $post || ( $preview && $this->isDeleted( $id ) ) ) {
			return null;
		}
		return $this->item( $post, $preview );
	}

	/**
	 * The classes with these ids, in the order given; unknown ids are skipped.
	 *
	 * @param int[] $ids
	 * @return array<int, array{id: int, name: string, order: int, styles: array}>
	 */
	public function findMany( array $ids, bool $preview = true ): array {
		$ids = array_values( array_unique( array_filter( array_map( 'intval', $ids ) ) ) );
		if ( ! $ids ) {
			return array();
		}

		// One query for all of them (WordPress primes their meta cache with it).
		$posts = array();
		foreach (
			get_posts(
				array(
					'post_type'        => ClassPostType::POST_TYPE,
					'post_status'      => 'publish',
					'post__in'         => $ids,
					'posts_per_page'   => count( $ids ),
					'no_found_rows'    => true,
					'suppress_filters' => true,
				)
			) as $post
		) {
			$posts[ (int) $post->ID ] = $post;
		}

		$items = array();
		foreach ( $ids as $id ) {
			if ( isset( $posts[ $id ] ) && ! ( $preview && $this->isDeleted( $id ) ) ) {
				$items[] = $this->item( $posts[ $id ], $preview );
			}
		}
		return $items;
	}

	/**
	 * @return int The new class's id.
	 * @throws ClassException When the name is invalid or taken.
	 */
	public function create( string $name ): int {
		$name = $this->checkName( $name );

		$id = wp_insert_post(
			array(
				'post_type'   => ClassPostType::POST_TYPE,
				'post_status' => 'publish',
				'post_title'  => $name,
				'menu_order'  => $this->nextOrder(),
			),
			true
		);
		if ( ! is_int( $id ) || $id <= 0 ) {
			throw new ClassException( 'name', __( 'The class could not be created.', 'cobalt' ) );
		}

		return $id;
	}

	/**
	 * Renames the class in the draft: the published name (what live pages use) changes on Publish.
	 * Nodes refer to classes by id, so no document changes.
	 *
	 * @throws ClassException When the class does not exist, or the name is invalid or taken.
	 */
	public function rename( int $id, string $name ): void {
		$this->requireLive( $id );
		$this->setName( $id, $this->checkName( $name, $id ) );
	}

	/**
	 * Writes the draft name without checking it: for callers that validated the names of a whole
	 * batch first (ClassBatch), where names may swap between classes.
	 */
	public function setName( int $id, string $name ): void {
		$post = $this->post( $id );
		if ( $post && $name === $post->post_title ) {
			delete_post_meta( $id, self::NAME_PREVIEW_META_KEY );
		} else {
			update_post_meta( $id, self::NAME_PREVIEW_META_KEY, $name );
		}
	}

	/** Moves the class to this position in the draft order; Publish makes it live (menu_order). */
	public function setOrder( int $id, int $order ): void {
		$post  = $this->post( $id );
		$order = max( 0, $order );
		if ( $post && $order === (int) $post->menu_order ) {
			delete_post_meta( $id, self::ORDER_PREVIEW_META_KEY );
		} else {
			update_post_meta( $id, self::ORDER_PREVIEW_META_KEY, (string) $order );
		}
	}

	/**
	 * Sanitizes and stores the styles: in the draft (preview) or, with $preview false, as published.
	 *
	 * @return array<int, array{path: string, message: string}> Errors; empty when stored.
	 * @throws ClassException When the class does not exist.
	 */
	public function updateStyles( int $id, array $styles, bool $preview = true ): array {
		$this->requireLive( $id );

		$errors = $this->checkStyles( $styles );
		if ( $errors ) {
			return $errors;
		}

		$this->writeStyles( $id, $preview ? self::PREVIEW_META_KEY : self::DATA_META_KEY, $this->normalizer->normalizeStyles( "class $id", $styles ) );
		return array();
	}

	/**
	 * Makes each class's draft live: its draft styles become its published styles, and its draft
	 * name its published name. A class without a draft keeps its published styles (and gets
	 * published styles, empty, so it counts as published). Deleted and unknown ids are skipped.
	 *
	 * Only a document's Publish calls this, for the classes the document uses.
	 *
	 * @param int[] $ids
	 * @return int[] The ids published.
	 */
	public function publish( array $ids ): array {
		$published = array();
		foreach ( array_unique( array_map( 'intval', $ids ) ) as $id ) {
			$post = $this->post( $id );
			if ( ! $post || $this->isDeleted( $id ) ) {
				continue;
			}
			$raw = get_post_meta( $id, self::PREVIEW_META_KEY, true );
			if ( is_string( $raw ) && '' !== $raw ) {
				update_post_meta( $id, self::DATA_META_KEY, wp_slash( $raw ) );
			} elseif ( ! $this->isPublished( $id ) ) {
				update_post_meta( $id, self::DATA_META_KEY, '{}' );
			}
			$name  = $this->previewName( $post );
			$order = $this->previewOrder( $post );
			if ( $name !== $post->post_title || $order !== (int) $post->menu_order ) {
				wp_update_post(
					array(
						'ID'         => $id,
						'post_title' => $name,
						'menu_order' => $order,
					)
				);
			}
			delete_post_meta( $id, self::NAME_PREVIEW_META_KEY );
			delete_post_meta( $id, self::ORDER_PREVIEW_META_KEY );
			$published[] = $id;
		}
		return $published;
	}

	/**
	 * Deletes the class from the editor. A class never published is removed now; a published one
	 * is only marked deleted, keeping its published styles and name for live pages, until
	 * purgeDeleted() finds no published page using it.
	 *
	 * @throws ClassException When the class does not exist (or is already deleted).
	 */
	public function delete( int $id ): void {
		$this->requireLive( $id );
		// Kept while a published page may use it: published, and not known to be unused.
		if ( $this->isPublished( $id ) && array() !== ClassUsageIndex::publishedDocumentsUsing( $id ) ) {
			update_post_meta( $id, self::DELETED_META_KEY, '1' );
		} else {
			wp_delete_post( $id, true );
		}
	}

	/**
	 * Drops the class's draft: its draft styles and draft name go back to the published ones (a
	 * revert to published). A class never published has no published version and is left as is.
	 *
	 * @return bool Whether there was a published version to go back to.
	 */
	public function discardDraft( int $id ): bool {
		if ( ! $this->post( $id ) || ! $this->isPublished( $id ) ) {
			return false;
		}
		// Without a draft, the editor sees the published styles (see item()).
		delete_post_meta( $id, self::PREVIEW_META_KEY );
		delete_post_meta( $id, self::NAME_PREVIEW_META_KEY );
		delete_post_meta( $id, self::ORDER_PREVIEW_META_KEY );
		return true;
	}

	/** Brings back a class deleted in the editor but not yet removed (undo, or a revert to published). */
	public function restore( int $id ): bool {
		if ( ! $this->post( $id ) || ! $this->isDeleted( $id ) ) {
			return false;
		}
		delete_post_meta( $id, self::DELETED_META_KEY );
		return true;
	}

	/** Whether the class was deleted in the editor (and is kept only for live pages). */
	public function isDeleted( int $id ): bool {
		return '1' === get_post_meta( $id, self::DELETED_META_KEY, true );
	}

	/** Whether the class has published styles: a published page may use it. */
	public function isPublished( int $id ): bool {
		$raw = get_post_meta( $id, self::DATA_META_KEY, true );
		return is_string( $raw ) && '' !== $raw;
	}

	/**
	 * Removes the classes deleted in the editor that no published page uses any more: those whose
	 * published usage is known (ClassUsageIndex::publishedDocumentsUsing) and empty. A class with no
	 * published usage record (published before the record existed) is kept.
	 *
	 * @return int[] The ids removed.
	 */
	public function purgeDeleted(): array {
		$removed = array();
		foreach ( $this->query() as $post ) {
			$id = (int) $post->ID;
			if ( $this->isDeleted( $id ) && array() === ClassUsageIndex::publishedDocumentsUsing( $id ) ) {
				wp_delete_post( $id, true );
				$removed[] = $id;
			}
		}
		return $removed;
	}

	/**
	 * The documents that use the class: post ids, or the test document's option key.
	 *
	 * @return array<int, int|string>
	 */
	public function usage( int $id ): array {
		return $this->post( $id ) && ! $this->isDeleted( $id ) ? ClassUsageIndex::documentsUsing( $id ) : array();
	}

	/**
	 * Whether the class's draft differs from its published styles (a class without a draft has
	 * nothing to publish).
	 */
	public function hasUnpublishedChanges( int $id ): bool {
		$post = $this->post( $id );
		if ( ! $post || $this->isDeleted( $id ) ) {
			return false;
		}
		if ( ! $this->isPublished( $id ) || $this->previewName( $post ) !== $post->post_title || $this->previewOrder( $post ) !== (int) $post->menu_order ) {
			return true;
		}
		$preview = get_post_meta( $id, self::PREVIEW_META_KEY, true );
		if ( ! is_string( $preview ) || '' === $preview ) {
			return false;
		}
		return DocumentJson::decode( $preview ) !== DocumentJson::decode( (string) get_post_meta( $id, self::DATA_META_KEY, true ) );
	}

	/** Whether a class with this id exists (and was not deleted in the editor). */
	public function exists( int $id ): bool {
		return null !== $this->post( $id ) && ! $this->isDeleted( $id );
	}

	/** The name as stored: trimmed, without a leading dot. */
	public static function cleanName( string $name ): string {
		return ltrim( trim( $name ), '.' );
	}

	/**
	 * Why a (cleaned) name is not a valid class name, or null when it is. Does not check uniqueness.
	 */
	public static function nameError( string $name ): ?string {
		if ( '' === $name ) {
			return __( 'A class needs a name.', 'cobalt' );
		}
		if ( strlen( $name ) > self::NAME_MAX_LENGTH ) {
			return sprintf( /* translators: %d: maximum length */ __( 'Class names are at most %d characters.', 'cobalt' ), self::NAME_MAX_LENGTH );
		}
		if ( ! preg_match( self::NAME_PATTERN, $name ) ) {
			return __( 'Class names may only use lowercase letters, digits, - and _.', 'cobalt' );
		}
		return null;
	}

	/**
	 * The name as stored: trimmed, without a leading dot.
	 *
	 * @throws ClassException When it is empty, too long, has other characters than [a-z0-9-_], or is taken.
	 */
	public function checkName( string $name, int $exceptId = 0 ): string {
		$name  = self::cleanName( $name );
		$error = self::nameError( $name );
		if ( null !== $error ) {
			throw new ClassException( 'name', $error );
		}
		foreach ( $this->query() as $post ) {
			$other = (int) $post->ID;
			if ( $other === $exceptId ) {
				continue;
			}
			$draftTaken     = ! $this->isDeleted( $other ) && $this->previewName( $post ) === $name;
			$publishedTaken = $this->isPublished( $other ) && $post->post_title === $name;
			if ( $draftTaken || $publishedTaken ) {
				throw new ClassException( 'name', sprintf( /* translators: %s: class name */ __( 'There is already a class named "%s".', 'cobalt' ), $name ) );
			}
		}

		return $name;
	}

	/**
	 * The styles cleaned as updateStyles() stores them: off-allowlist properties and unsafe values
	 * dropped. Check them with checkStyles() first.
	 */
	public function sanitizeStyles( array $styles ): array {
		return $this->normalizer->normalizeStyles( 'class', $styles );
	}

	/** Stores already checked and sanitized styles as the class's draft. */
	public function writePreview( int $id, array $styles ): void {
		$this->writeStyles( $id, self::PREVIEW_META_KEY, $styles );
	}

	private function nextOrder(): int {
		$orders = array_map(
			function ( WP_Post $post ): int {
				return max( (int) $post->menu_order, $this->previewOrder( $post ) );
			},
			$this->query()
		);
		return $orders ? max( $orders ) + 1 : 0;
	}

	/** @return WP_Post[] */
	private function query(): array {
		return get_posts(
			array(
				'post_type'        => ClassPostType::POST_TYPE,
				'post_status'      => 'publish',
				'posts_per_page'   => -1,
				'orderby'          => array(
					'menu_order' => 'ASC',
					'ID'         => 'ASC',
				),
				'no_found_rows'    => true,
				'suppress_filters' => true,
			)
		);
	}

	private function post( int $id ): ?WP_Post {
		$post = $id > 0 ? get_post( $id ) : null;
		return $post instanceof WP_Post && ClassPostType::POST_TYPE === $post->post_type ? $post : null;
	}

	/** The draft name: the name after a rename in the editor, else the published one. */
	private function previewName( WP_Post $post ): string {
		$name = get_post_meta( (int) $post->ID, self::NAME_PREVIEW_META_KEY, true );
		return is_string( $name ) && '' !== $name ? $name : (string) $post->post_title;
	}

	/** The draft position: after a reorder in the editor, else the published one. */
	private function previewOrder( WP_Post $post ): int {
		$order = get_post_meta( (int) $post->ID, self::ORDER_PREVIEW_META_KEY, true );
		return is_string( $order ) && ctype_digit( $order ) ? (int) $order : (int) $post->menu_order;
	}

	/** A class the editor can change: it exists and was not deleted. */
	private function requireLive( int $id ): WP_Post {
		$post = $this->requirePost( $id );
		if ( $this->isDeleted( $id ) ) {
			throw new ClassException( 'id', sprintf( /* translators: %d: class id */ __( 'There is no class with the id %d.', 'cobalt' ), $id ) );
		}
		return $post;
	}

	private function requirePost( int $id ): WP_Post {
		$post = $this->post( $id );
		if ( ! $post ) {
			throw new ClassException( 'id', sprintf( /* translators: %d: class id */ __( 'There is no class with the id %d.', 'cobalt' ), $id ) );
		}
		return $post;
	}

	private function item( WP_Post $post, bool $preview ): array {
		$styles = $preview ? $this->readStyles( (int) $post->ID, self::PREVIEW_META_KEY ) : null;
		if ( null === $styles ) {
			// No draft yet: the draft starts from the published styles.
			$styles = $this->readStyles( (int) $post->ID, self::DATA_META_KEY ) ?? array();
		}

		return array(
			'id'     => (int) $post->ID,
			'name'   => $preview ? $this->previewName( $post ) : (string) $post->post_title,
			'order'  => $preview ? $this->previewOrder( $post ) : (int) $post->menu_order,
			'styles' => $styles,
		);
	}

	private function readStyles( int $id, string $key ): ?array {
		$raw = get_post_meta( $id, $key, true );
		if ( ! is_string( $raw ) || '' === $raw ) {
			return null;
		}

		$styles = DocumentJson::decode( $raw );
		if ( null === $styles ) {
			error_log( sprintf( '[cobalt] Invalid class styles JSON in post %d (%s): %s', $id, $key, json_last_error_msg() ) );
		}
		return $styles;
	}

	private function writeStyles( int $id, string $key, array $styles ): void {
		// update_post_meta() unslashes its value, so slash it to keep JSON backslashes.
		update_post_meta( $id, $key, wp_slash( (string) DocumentJson::encode( $styles ) ) );
	}

	/**
	 * Errors in a styles object's shape. Bucket keys: base, the default breakpoints and states;
	 * classes are shared by every document, so they use the default breakpoint set.
	 *
	 * @param mixed  $styles
	 * @param string $path   Where the styles are in the request, for error paths.
	 * @return array<int, array{path: string, message: string}>
	 */
	public function checkStyles( $styles, string $path = 'styles' ): array {
		if ( ! is_array( $styles ) ) {
			return array( array( 'path' => $path, 'message' => 'must be an object' ) );
		}
		$breakpointIds = array_column( Document::defaultBreakpoints(), 'id' );
		$errors        = array();

		$check = static function ( string $path, $buckets ) use ( $breakpointIds, &$errors ): void {
			if ( ! is_array( $buckets ) ) {
				$errors[] = array( 'path' => $path, 'message' => 'must be an object' );
				return;
			}
			foreach ( $buckets as $bucket => $values ) {
				$bucket = (string) $bucket;
				if ( 'base' !== $bucket && ! in_array( $bucket, $breakpointIds, true ) ) {
					$errors[] = array( 'path' => "$path.$bucket", 'message' => sprintf( 'unknown breakpoint "%s"', $bucket ) );
				} elseif ( ! is_array( $values ) ) {
					$errors[] = array( 'path' => "$path.$bucket", 'message' => 'must be an object' );
				}
			}
		};

		$states = $styles['states'] ?? array();
		unset( $styles['states'] );
		$check( $path, $styles );

		if ( ! is_array( $states ) ) {
			$errors[] = array( 'path' => "$path.states", 'message' => 'must be an object' );
		} else {
			foreach ( $states as $state => $stateStyles ) {
				if ( ! in_array( $state, Document::STATES, true ) ) {
					$errors[] = array( 'path' => "$path.states.$state", 'message' => sprintf( 'unknown state, expected one of %s', implode( ', ', Document::STATES ) ) );
				} else {
					$check( "$path.states.$state", $stateStyles );
				}
			}
		}

		return $errors;
	}
}
