<?php
/**
 * Plugin Name: Cobalt
 * Description: Cobalt admin app built with React and Vite.
 * Version:     0.1.0
 * Requires PHP: 7.4
 * Text Domain: cobalt
 */

namespace Cobalt;

use Cobalt\AdminPage;

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

define( 'COBALT_VERSION', '0.1.0' );
define( 'COBALT_PATH', plugin_dir_path( __FILE__ ) );
define( 'COBALT_URL', plugin_dir_url( __FILE__ ) );

spl_autoload_register(
	function ( $class ) {
		$prefix = __NAMESPACE__ . '\\';
		if ( 0 !== strpos( $class, $prefix ) ) {
			return;
		}

		$file = COBALT_PATH . 'includes/' . str_replace( '\\', '/', substr( $class, strlen( $prefix ) ) ) . '.php';
		if ( file_exists( $file ) ) {
			require $file;
		}
	}
);

( new AdminPage() )->register();
