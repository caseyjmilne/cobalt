<?php

require dirname( __DIR__ ) . '/vendor/autoload.php';
require __DIR__ . '/Support/wordpress-stubs.php';

if ( ! defined( 'ABSPATH' ) ) {
	define( 'ABSPATH', __DIR__ . '/' );
}
require dirname( __DIR__ ) . '/includes/functions.php';
