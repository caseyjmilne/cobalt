<?php

namespace Cobalt\Classes;

/**
 * Global classes are stored one post per class in a hidden post type: the title is the class
 * name and the styles are JSON in post meta (see ClassRepository).
 */
final class ClassPostType {

	const POST_TYPE = 'cobalt_class';

	public function register(): void {
		add_action( 'init', array( self::class, 'registerPostType' ) );
	}

	public static function registerPostType(): void {
		register_post_type(
			self::POST_TYPE,
			array(
				'label'               => __( 'Cobalt classes', 'cobalt' ),
				'public'              => false,
				'publicly_queryable'  => false,
				'exclude_from_search' => true,
				'show_ui'             => false,
				'show_in_menu'        => false,
				'show_in_nav_menus'   => false,
				'show_in_admin_bar'   => false,
				// Classes have their own routes (cobalt/v1/classes), not wp/v2.
				'show_in_rest'        => false,
				'has_archive'         => false,
				'rewrite'             => false,
				'query_var'           => false,
				'can_export'          => true,
				'supports'            => array( 'title' ),
			)
		);
	}
}
