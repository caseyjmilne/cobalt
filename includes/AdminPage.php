<?php

namespace Cobalt;

use Cobalt\Frontend\CanvasStyles;
use Cobalt\Frontend\TestPage;
use Cobalt\Rest\TestDocumentController;

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

class AdminPage {

	const SLUG   = 'cobalt';
	const HANDLE = 'cobalt-app';

	/** @var string */
	private $hook_suffix = '';

	public function register() {
		add_action( 'admin_menu', array( $this, 'add_menu' ) );
		add_action( 'admin_enqueue_scripts', array( $this, 'enqueue' ) );
		add_filter( 'script_loader_tag', array( $this, 'module_tag' ), 10, 2 );
	}

	public function add_menu() {
		$this->hook_suffix = add_menu_page(
			__( 'Cobalt', 'cobalt' ),
			__( 'Cobalt', 'cobalt' ),
			'manage_options',
			self::SLUG,
			array( $this, 'render' ),
			'dashicons-admin-generic'
		);
	}

	public function render() {
		echo '<div id="cobalt-root"></div>';
	}

	public function enqueue( $hook ) {
		if ( $hook !== $this->hook_suffix ) {
			return;
		}

		$manifest_file = COBALT_PATH . 'dist/.vite/manifest.json';
		if ( ! file_exists( $manifest_file ) ) {
			return;
		}

		$manifest = json_decode( file_get_contents( $manifest_file ), true );
		$entry    = $manifest['src/main.jsx'] ?? null;
		if ( ! $entry ) {
			return;
		}

		wp_enqueue_script( self::HANDLE, COBALT_URL . 'dist/' . $entry['file'], array(), COBALT_VERSION, true );

		// Editor config: where the document lives and the REST nonce (X-WP-Nonce).
		$config = array(
			'documentUrl' => rest_url( TestDocumentController::NAMESPACE . TestDocumentController::ROUTE ),
			'nonce'       => wp_create_nonce( 'wp_rest' ),
			'dev'         => defined( 'WP_DEBUG' ) && WP_DEBUG,
			// The front-end preview page, if a page with its slug exists.
			'testPageUrl' => self::test_page_url(),
			// A bare front-end page whose <head> holds the theme's styles, loaded into the canvas.
			'canvasStylesUrl' => CanvasStyles::url(),
		);
		wp_add_inline_script( self::HANDLE, 'window.cobaltConfig = ' . wp_json_encode( $config ) . ';', 'before' );

		foreach ( $entry['css'] ?? array() as $i => $css ) {
			wp_enqueue_style( self::HANDLE . '-' . $i, COBALT_URL . 'dist/' . $css, array(), COBALT_VERSION );
		}
	}

	public function module_tag( $tag, $handle ) {
		if ( self::HANDLE !== $handle ) {
			return $tag;
		}
		// The tag also holds the inline config script; only the bundle itself is a module.
		return str_replace( ' id="' . self::HANDLE . '-js"', ' type="module" id="' . self::HANDLE . '-js"', $tag );
	}

	private static function test_page_url(): ?string {
		$page = get_page_by_path( TestPage::slug() );
		return $page ? (string) get_permalink( $page ) : null;
	}
}
