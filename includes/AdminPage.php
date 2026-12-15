<?php

namespace Cobalt;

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
		echo '<div class="wrap"><div id="cobalt-root"></div></div>';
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

		foreach ( $entry['css'] ?? array() as $i => $css ) {
			wp_enqueue_style( self::HANDLE . '-' . $i, COBALT_URL . 'dist/' . $css, array(), COBALT_VERSION );
		}
	}

	public function module_tag( $tag, $handle ) {
		if ( self::HANDLE !== $handle ) {
			return $tag;
		}
		return str_replace( '<script ', '<script type="module" ', $tag );
	}
}
