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

// Options: stored as given (WordPress does not unslash option values). Records autoload.
$GLOBALS['cobalt_test_options']  = array();
$GLOBALS['cobalt_test_autoload'] = array();

function cobalt_test_reset_options(): void {
	$GLOBALS['cobalt_test_options']  = array();
	$GLOBALS['cobalt_test_autoload'] = array();
}

function get_option( $option, $default_value = false ) {
	return array_key_exists( $option, $GLOBALS['cobalt_test_options'] ) ? $GLOBALS['cobalt_test_options'][ $option ] : $default_value;
}

function update_option( $option, $value, $autoload = null ) {
	$GLOBALS['cobalt_test_options'][ $option ]  = $value;
	$GLOBALS['cobalt_test_autoload'][ $option ] = $autoload;
	return true;
}

// Capabilities of the current user.
$GLOBALS['cobalt_test_caps'] = array();

function cobalt_test_set_caps( array $caps ): void {
	$GLOBALS['cobalt_test_caps'] = $caps;
}

function current_user_can( $capability, ...$args ) {
	return in_array( $capability, $GLOBALS['cobalt_test_caps'], true );
}

function __( $text, $domain = 'default' ) {
	return $text;
}

// REST API.
$GLOBALS['cobalt_test_routes'] = array();

function register_rest_route( $route_namespace, $route, $args = array(), $override = false ) {
	$GLOBALS['cobalt_test_routes'][ '/' . trim( $route_namespace, '/' ) . $route ] = $args;
	return true;
}

class WP_Error {
	public $code;
	public $message;
	public $data;

	public function __construct( $code = '', $message = '', $data = '' ) {
		$this->code    = $code;
		$this->message = $message;
		$this->data    = $data;
	}

	public function get_error_data() {
		return $this->data;
	}
}

class WP_REST_Server {
	const READABLE  = 'GET';
	const CREATABLE = 'POST';
}

class WP_REST_Request {
	private $method;
	private $route;
	private $body = '';

	public function __construct( $method = '', $route = '' ) {
		$this->method = $method;
		$this->route  = $route;
	}

	public function get_method() {
		return $this->method;
	}

	public function get_route() {
		return $this->route;
	}

	public function set_body( $body ) {
		$this->body = $body;
	}

	/** Like WordPress: the JSON body decoded to arrays, or null. */
	public function get_json_params() {
		$params = json_decode( $this->body, true );
		return is_array( $params ) ? $params : null;
	}
}

class WP_REST_Response {
	public $data;
	public $status;

	public function __construct( $data = null, $status = 200 ) {
		$this->data   = $data;
		$this->status = $status;
	}

	public function get_data() {
		return $this->data;
	}

	public function get_status() {
		return $this->status;
	}
}
