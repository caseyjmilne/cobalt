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
 * - post_title: the class name, without a leading dot: [a-z0-9-_], unique site-wide.
 * - menu_order: the class's position (0-based); lists are sorted by it, then by id. New
 *   classes go last.
 * - _cobalt_class_data_preview: the editor's draft styles; every editor write goes here.
 * - _cobalt_class_data: the published styles, the only ones the front end reads. Written by
 *   publish() only.
 *
 * Styles have the shape of a node's `styles` (base, breakpoint ids, states) and go through the
 * same allowlist and value sanitizer as node styles.
 */
class ClassRepository {

	const DATA_META_KEY    = '_cobalt_class_data';
	const PREVIEW_META_KEY = '_cobalt_class_data_preview';
	const NAME_PATTERN     = '/^[a-z0-9_-]+$/';
	const NAME_MAX_LENGTH  = 64;

	/** @var DocumentNormalizer */
	private $normalizer;

	public function __construct( DocumentNormalizer $normalizer ) {
		$this->normalizer = $normalizer;
	}

	/**
	 * Every class, in order.
	 *
	 * @return array<int, array{id: int, name: string, order: int}>
	 */
	public function all(): array {
		$items = array();
		foreach ( $this->query() as $post ) {
			$items[] = array(
				'id'    => (int) $post->ID,
				'name'  => (string) $post->post_title,
				'order' => (int) $post->menu_order,
			);
		}
		return $items;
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
	 * A class with its styles (the draft by default, as the editor sees it), or null.
	 *
	 * @return array{id: int, name: string, order: int, styles: array}|null
	 */
	public function find( int $id, bool $preview = true ): ?array {
		$post = $this->post( $id );
		return $post ? $this->item( $post, $preview ) : null;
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
			if ( isset( $posts[ $id ] ) ) {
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
	 * Renames the class everywhere: nodes refer to classes by id, so no document changes.
	 *
	 * @throws ClassException When the class does not exist, or the name is invalid or taken.
	 */
	public function rename( int $id, string $name ): void {
		$post = $this->requirePost( $id );
		$name = $this->checkName( $name, $id );

		if ( $name !== $post->post_title ) {
			wp_update_post(
				array(
					'ID'         => $id,
					'post_title' => $name,
				)
			);
		}
	}

	/**
	 * Writes a name without checking it: for callers that validated the names of a whole batch
	 * first (ClassBatch), where names may swap between classes.
	 */
	public function setName( int $id, string $name ): void {
		wp_update_post(
			array(
				'ID'         => $id,
				'post_title' => $name,
			)
		);
	}

	/** Moves the class to this position (menu_order). */
	public function setOrder( int $id, int $order ): void {
		wp_update_post(
			array(
				'ID'         => $id,
				'menu_order' => max( 0, $order ),
			)
		);
	}

	/**
	 * Sanitizes and stores the styles: in the draft (preview) or, with $preview false, as published.
	 *
	 * @return array<int, array{path: string, message: string}> Errors; empty when stored.
	 * @throws ClassException When the class does not exist.
	 */
	public function updateStyles( int $id, array $styles, bool $preview = true ): array {
		$this->requirePost( $id );

		$errors = $this->checkStyles( $styles );
		if ( $errors ) {
			return $errors;
		}

		$this->writeStyles( $id, $preview ? self::PREVIEW_META_KEY : self::DATA_META_KEY, $this->normalizer->normalizeStyles( "class $id", $styles ) );
		return array();
	}

	/**
	 * Copies each class's draft styles to its published styles. Classes without a draft keep their
	 * published styles; unknown ids are skipped.
	 *
	 * @param int[] $ids
	 * @return int[] The ids published.
	 */
	public function publish( array $ids ): array {
		$published = array();
		foreach ( array_unique( array_map( 'intval', $ids ) ) as $id ) {
			if ( ! $this->post( $id ) ) {
				continue;
			}
			$raw = get_post_meta( $id, self::PREVIEW_META_KEY, true );
			if ( is_string( $raw ) && '' !== $raw ) {
				update_post_meta( $id, self::DATA_META_KEY, wp_slash( $raw ) );
			}
			$published[] = $id;
		}
		return $published;
	}

	/**
	 * Deletes the class (its meta goes with it). Documents that still list it keep the id until
	 * they are saved again.
	 *
	 * @throws ClassException When the class does not exist.
	 */
	public function delete( int $id ): void {
		$this->requirePost( $id );
		wp_delete_post( $id, true );
	}

	/**
	 * The documents that use the class: post ids, or the test document's option key.
	 *
	 * @return array<int, int|string>
	 */
	public function usage( int $id ): array {
		return $this->post( $id ) ? ClassUsageIndex::documentsUsing( $id ) : array();
	}

	/**
	 * Whether the class's draft differs from its published styles (a class without a draft has
	 * nothing to publish).
	 */
	public function hasUnpublishedChanges( int $id ): bool {
		$preview = get_post_meta( $id, self::PREVIEW_META_KEY, true );
		if ( ! $this->post( $id ) || ! is_string( $preview ) || '' === $preview ) {
			return false;
		}
		$published = get_post_meta( $id, self::DATA_META_KEY, true );
		return ! is_string( $published ) || DocumentJson::decode( $preview ) !== DocumentJson::decode( $published );
	}

	/** Whether a class with this id exists. */
	public function exists( int $id ): bool {
		return null !== $this->post( $id );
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
			if ( $post->post_title === $name && (int) $post->ID !== $exceptId ) {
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
			static function ( WP_Post $post ): int {
				return (int) $post->menu_order;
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
			'name'   => (string) $post->post_title,
			'order'  => (int) $post->menu_order,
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
