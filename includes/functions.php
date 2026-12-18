<?php
/**
 * Public functions for other plugins.
 *
 * @package Cobalt
 */

use Cobalt\Elements\ElementManifest;
use Cobalt\Elements\ElementTypes;
use Cobalt\Patterns\Patterns;
use Cobalt\Render\ElementRenderer;

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

if ( ! function_exists( 'cobalt_register_element' ) ) {
	/**
	 * Registers a Cobalt element type from its element.json (schema/element.schema.json).
	 * Call it on the `cobalt_register_elements` action:
	 *
	 *     add_action( 'cobalt_register_elements', function () {
	 *         cobalt_register_element( __DIR__ . '/elements/button', function ( $node, $props, $class, $children ) {
	 *             return '<a class="' . esc_attr( $class ) . '" href="' . esc_url( $props['url'] ) . '">' . esc_html( $props['text'] ) . '</a>';
	 *         } );
	 *     } );
	 *
	 * The editor gets the manifest with its config; the element's editor script (enqueued on
	 * `cobalt_editor_enqueue_assets`) adds its canvas rendering with
	 * `(window.cobaltElements ||= []).push( { name, render } )`.
	 *
	 * @param string|array                  $manifest A path to element.json or its directory, or the manifest as an array.
	 * @param ElementRenderer|callable|null $renderer Front-end rendering: function ( array $node, array $props, string $class, string $children ): string.
	 *                                                $class (co-<id> and class names) must go on the root tag; $children is safe HTML.
	 * @return bool Whether it was registered; problems are reported with _doing_it_wrong().
	 */
	function cobalt_register_element( $manifest, $renderer = null ): bool {
		try {
			$parsed = is_array( $manifest ) ? ElementManifest::fromArray( $manifest ) : ElementManifest::fromFile( (string) $manifest );
			ElementTypes::site()->register( $parsed, $renderer );
			return true;
		} catch ( InvalidArgumentException $exception ) {
			_doing_it_wrong( __FUNCTION__, esc_html( $exception->getMessage() ), '0.1.0' );
			return false;
		}
	}
}

if ( ! function_exists( 'cobalt_register_pattern' ) ) {
	/**
	 * Registers a Cobalt pattern from its pattern.json (schema/pattern.schema.json): a ready-made
	 * tree of elements the Elements panel inserts. Call it on the `cobalt_register_patterns` action:
	 *
	 *     add_action( 'cobalt_register_patterns', function () {
	 *         cobalt_register_pattern( __DIR__ . '/patterns/card' );
	 *     } );
	 *
	 * @param string|array $pattern A path to pattern.json or its directory, or the pattern as an array.
	 * @return bool Whether it was registered; problems are reported with _doing_it_wrong().
	 */
	function cobalt_register_pattern( $pattern ): bool {
		try {
			Patterns::site()->register( $pattern );
			return true;
		} catch ( InvalidArgumentException $exception ) {
			_doing_it_wrong( __FUNCTION__, esc_html( $exception->getMessage() ), '0.1.0' );
			return false;
		}
	}
}
