<?php

namespace Cobalt\Document;

use WP_Post;

/**
 * Which posts are built with Cobalt. Like Elementor's edit mode: the first save from the Cobalt
 * editor turns it on, and from then on the front end shows the Cobalt document instead of the
 * post content.
 */
final class BuilderMode {

	const META_KEY = '_cobalt_edit_mode';
	const VALUE    = 'builder';

	/**
	 * Post types that can be edited with Cobalt (filter `cobalt_post_types`, default pages).
	 *
	 * @return string[]
	 */
	public static function postTypes(): array {
		return array_values( (array) apply_filters( 'cobalt_post_types', array( 'page' ) ) );
	}

	/**
	 * @param int|WP_Post|null $post
	 */
	public static function supports( $post ): bool {
		$post = get_post( $post );
		return $post instanceof WP_Post && in_array( $post->post_type, self::postTypes(), true );
	}

	public static function isEnabled( int $postId ): bool {
		return self::VALUE === get_post_meta( $postId, self::META_KEY, true );
	}

	public static function enable( int $postId ): void {
		update_post_meta( $postId, self::META_KEY, self::VALUE );
	}
}
