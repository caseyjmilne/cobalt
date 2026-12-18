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

function delete_post_meta( $post_id, $meta_key, $meta_value = '' ) {
	$existed = isset( $GLOBALS['cobalt_test_post_meta'][ $post_id ][ $meta_key ] );
	unset( $GLOBALS['cobalt_test_post_meta'][ $post_id ][ $meta_key ] );
	return $existed;
}

function get_post_meta( $post_id, $key = '', $single = false ) {
	$value = $GLOBALS['cobalt_test_post_meta'][ $post_id ][ $key ] ?? null;
	if ( null === $value ) {
		return $single ? '' : array();
	}
	return $single ? $value : array( $value );
}

/** Records calls: $GLOBALS['cobalt_test_doing_it_wrong'] lists the messages. */
function _doing_it_wrong( $function_name, $message, $version ) {
	$GLOBALS['cobalt_test_doing_it_wrong'][] = $message;
}

function did_action( $hook_name ) {
	return in_array( $hook_name, $GLOBALS['cobalt_test_did_actions'] ?? array( 'init' ), true ) ? 1 : 0;
}

function esc_html( $text ) {
	return htmlspecialchars( (string) $text, ENT_QUOTES );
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

function delete_option( $option ) {
	$existed = array_key_exists( $option, $GLOBALS['cobalt_test_options'] );
	unset( $GLOBALS['cobalt_test_options'][ $option ], $GLOBALS['cobalt_test_autoload'][ $option ] );
	return $existed;
}

function update_option( $option, $value, $autoload = null ) {
	$GLOBALS['cobalt_test_options'][ $option ]  = $value;
	$GLOBALS['cobalt_test_autoload'][ $option ] = $autoload;
	return true;
}

// Capabilities of the current user.
$GLOBALS['cobalt_test_caps'] = array();

function cobalt_test_set_caps( array $caps ): void {
	$GLOBALS['cobalt_test_caps']      = $caps;
	$GLOBALS['cobalt_test_logged_in'] = true;
}

/** No user: what WordPress sees for a REST request without a nonce. */
function cobalt_test_log_out(): void {
	$GLOBALS['cobalt_test_caps']      = array();
	$GLOBALS['cobalt_test_logged_in'] = false;
}

// Whether a user is logged in (a REST request without a valid nonce has no user).
$GLOBALS['cobalt_test_logged_in'] = true;

function is_user_logged_in() {
	return $GLOBALS['cobalt_test_logged_in'];
}

/** Like WordPress: 401 without a user, 403 for a user without the capability. */
function rest_authorization_required_code() {
	return is_user_logged_in() ? 403 : 401;
}

/** Meta capabilities on an object are given as "capability:id", e.g. "edit_post:5". */
function current_user_can( $capability, ...$args ) {
	$name = $args ? $capability . ':' . $args[0] : $capability;
	return in_array( $name, $GLOBALS['cobalt_test_caps'], true );
}

// Posts: add them with cobalt_test_add_post().
$GLOBALS['cobalt_test_posts'] = array();

class WP_Post {
	public $ID;
	public $post_type   = 'page';
	public $post_status = 'publish';
	public $post_title  = '';
	public $menu_order  = 0;

	public function __construct( array $fields ) {
		foreach ( $fields as $key => $value ) {
			$this->$key = $value;
		}
	}
}

function cobalt_test_reset_posts(): void {
	$GLOBALS['cobalt_test_posts'] = array();
}

function cobalt_test_add_post( int $id, string $type = 'page', string $status = 'publish', string $title = '' ): WP_Post {
	return $GLOBALS['cobalt_test_posts'][ $id ] = new WP_Post( array( 'ID' => $id, 'post_type' => $type, 'post_status' => $status, 'post_title' => $title ) );
}

function get_post( $post = null ) {
	if ( $post instanceof WP_Post ) {
		return $post;
	}
	return $GLOBALS['cobalt_test_posts'][ (int) $post ] ?? null;
}

function get_post_status( $post = null ) {
	$post = get_post( $post );
	return $post ? $post->post_status : false;
}

function wp_update_post( $postarr ) {
	$post = get_post( $postarr['ID'] );
	foreach ( $postarr as $key => $value ) {
		$post->$key = $value;
	}
	return $post->ID;
}

$GLOBALS['cobalt_test_post_types'] = array();
$GLOBALS['cobalt_test_next_post_id'] = 1000;

function register_post_type( $post_type, $args = array() ) {
	$GLOBALS['cobalt_test_post_types'][ $post_type ] = $args;
	return (object) $args;
}

function wp_insert_post( $postarr, $wp_error = false, $fire_after_hooks = true ) {
	$id = $GLOBALS['cobalt_test_next_post_id']++;
	$GLOBALS['cobalt_test_posts'][ $id ] = new WP_Post( array( 'ID' => $id ) + $postarr + array( 'menu_order' => 0 ) );
	return $id;
}

function wp_delete_post( $post_id = 0, $force_delete = false ) {
	$post = get_post( $post_id );
	unset( $GLOBALS['cobalt_test_posts'][ (int) $post_id ], $GLOBALS['cobalt_test_post_meta'][ (int) $post_id ] );
	return $post;
}

$GLOBALS['cobalt_test_queries'] = array();

/** Supports post_type, post_status, post__in and ordering by menu_order then ID. Logs each query. */
function get_posts( $args = array() ) {
	$types    = (array) ( $args['post_type'] ?? 'post' );
	$statuses = (array) ( $args['post_status'] ?? 'publish' );
	$in       = isset( $args['post__in'] ) ? array_map( 'intval', $args['post__in'] ) : null;
	$GLOBALS['cobalt_test_queries'][] = $args;
	$posts    = array_values(
		array_filter(
			$GLOBALS['cobalt_test_posts'],
			static function ( $post ) use ( $types, $statuses, $in ) {
				return in_array( $post->post_type, $types, true ) && in_array( $post->post_status, $statuses, true )
					&& ( null === $in || in_array( (int) $post->ID, $in, true ) );
			}
		)
	);
	usort(
		$posts,
		static function ( $a, $b ) {
			return array( $a->menu_order ?? 0, $a->ID ) <=> array( $b->menu_order ?? 0, $b->ID );
		}
	);
	return $posts;
}

function rest_url( $path = '' ) {
	return 'http://site.test/wp-json/' . ltrim( $path, '/' );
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

	private $params = array();

	public function set_param( $key, $value ) {
		$this->params[ $key ] = $value;
	}

	public function get_param( $key ) {
		return $this->params[ $key ] ?? null;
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

// Hooks: add_filter/add_action register, apply_filters runs the registered filters.
$GLOBALS['cobalt_test_hooks'] = array();

function add_filter( $hook_name, $callback, $priority = 10, $accepted_args = 1 ) {
	$GLOBALS['cobalt_test_hooks'][ $hook_name ][ $priority ][] = $callback;
	return true;
}

function add_action( $hook_name, $callback, $priority = 10, $accepted_args = 1 ) {
	return add_filter( $hook_name, $callback, $priority, $accepted_args );
}

// WordPress 6.9's page buffer handler: runs the template enhancement filters on the page.
function wp_finalize_template_enhancement_output_buffer( $output ) {
	return apply_filters( 'wp_template_enhancement_output_buffer', $output, $output );
}

function apply_filters( $hook_name, $value, ...$args ) {
	$hooks = $GLOBALS['cobalt_test_hooks'][ $hook_name ] ?? array();
	ksort( $hooks );
	foreach ( $hooks as $callbacks ) {
		foreach ( $callbacks as $callback ) {
			$value = call_user_func( $callback, $value, ...$args );
		}
	}
	return $value;
}

// The current request: which page is queried and which post the loop is on.
$GLOBALS['cobalt_test_request'] = array(
	'page_slug'   => null,
	'queried_id'  => 0,
	'current_id'  => 0,
);

function cobalt_test_set_request( ?string $page_slug, int $queried_id, int $current_id ): void {
	$GLOBALS['cobalt_test_request'] = array(
		'page_slug'  => $page_slug,
		'queried_id' => $queried_id,
		'current_id' => $current_id,
	);
}

function is_page( $page = '' ) {
	$slug = $GLOBALS['cobalt_test_request']['page_slug'];
	return null !== $slug && ( '' === $page || $page === $slug );
}

function is_singular( $post_types = '' ) {
	return $GLOBALS['cobalt_test_request']['queried_id'] > 0;
}

function get_queried_object_id() {
	return $GLOBALS['cobalt_test_request']['queried_id'];
}

function get_the_ID() {
	return $GLOBALS['cobalt_test_request']['current_id'];
}

// Template functions used by CanvasStyles.
function home_url( $path = '' ) {
	return 'http://site.test' . $path;
}

function get_permalink( $post = 0 ) {
	return 'http://site.test/?page_id=' . ( $post instanceof WP_Post ? $post->ID : (int) $post );
}

/** Records the call: $GLOBALS['cobalt_test_nocache'] is true once headers were sent. */
function nocache_headers() {
	$GLOBALS['cobalt_test_nocache'] = true;
}

function esc_attr( $text ) {
	return htmlspecialchars( (string) $text, ENT_QUOTES );
}

function esc_url( $url ) {
	return htmlspecialchars( (string) $url, ENT_QUOTES );
}

function esc_html__( $text, $domain = 'default' ) {
	return htmlspecialchars( (string) $text, ENT_QUOTES );
}

function add_query_arg( $key, $value, $url ) {
	return $url . ( false === strpos( $url, '?' ) ? '?' : '&' ) . rawurlencode( $key ) . '=' . rawurlencode( $value );
}

function language_attributes() {
	echo 'lang="en-US"';
}

function bloginfo( $show = '' ) {
	echo 'charset' === $show ? 'UTF-8' : 'Site';
}

/** Prints what the theme and plugins enqueue: set the output with $GLOBALS['cobalt_test_wp_head']. */
function wp_head() {
	echo $GLOBALS['cobalt_test_wp_head'] ?? '';
}

function body_class( $css_class = '' ) {
	echo 'class="' . trim( 'home blog ' . $css_class ) . '"';
}
