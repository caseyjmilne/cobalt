<?php
/**
 * Minimal stand-ins for the WordPress functions the document layer uses.
 * update_post_meta() unslashes its value the way WordPress does, so tests
 * catch a missing wp_slash().
 */

if ( ! defined( 'ABSPATH' ) ) {
	define( 'ABSPATH', __DIR__ . '/' );
}

$GLOBALS['cobalt_test_post_meta'] = array();

function cobalt_test_reset_post_meta(): void {
	$GLOBALS['cobalt_test_post_meta'] = array();
}

function wp_json_encode( $data, $options = 0, $depth = 512 ) {
	return json_encode( $data, $options, $depth );
}

function wp_slash( $value ) {
	if ( is_array( $value ) ) {
		return array_map( 'wp_slash', $value );
	}
	return is_string( $value ) ? addslashes( $value ) : $value;
}

function wp_unslash( $value ) {
	if ( is_array( $value ) ) {
		return array_map( 'wp_unslash', $value );
	}
	return is_string( $value ) ? stripslashes( $value ) : $value;
}

function update_post_meta( $post_id, $meta_key, $meta_value ) {
	$GLOBALS['cobalt_test_post_meta'][ $post_id ][ $meta_key ] = wp_unslash( $meta_value );
	return true;
}

function get_post_meta( $post_id, $key = '', $single = false ) {
	$value = $GLOBALS['cobalt_test_post_meta'][ $post_id ][ $key ] ?? null;
	if ( null === $value ) {
		return $single ? '' : array();
	}
	return $single ? $value : array( $value );
}

function do_action( $hook_name, ...$args ) {
	$GLOBALS['cobalt_test_actions'][] = array( $hook_name, $args );
}
