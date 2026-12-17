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
use Cobalt\Document\DocumentMigrator;
use Cobalt\Document\DocumentNormalizer;
use Cobalt\Document\DocumentRepository;
use Cobalt\Document\DocumentStorage;
use Cobalt\Document\DocumentValidator;
use Cobalt\Document\HistoryStorage;
use Cobalt\Document\OptionHistoryStorage;
use Cobalt\Document\OptionDocumentStorage;
use Cobalt\Elements\DefaultElements;
use Cobalt\Frontend\CanvasStyles;
use Cobalt\Frontend\TestPage;
use Cobalt\Render\CssCompiler;
use Cobalt\Render\DocumentRenderer;
use Cobalt\Rest\TestDocumentController;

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

/**
 * Where the editor's document is stored. This is the one place to change when moving from the
 * test option to posts: return a PostMetaDocumentStorage for the edited post instead.
 */
function document_storage(): DocumentStorage {
	return new OptionDocumentStorage();
}

/** Where the document's undo history is stored; switches with document_storage() (PostMetaHistoryStorage). */
function history_storage(): HistoryStorage {
	return new OptionHistoryStorage();
}

function document_repository(): DocumentRepository {
	$registry = DefaultElements::registry();

	return new DocumentRepository(
		document_storage(),
		new DocumentValidator( $registry ),
		new DocumentMigrator(),
		new DocumentNormalizer( $registry )
	);
}

add_action(
	'rest_api_init',
	function () {
		( new TestDocumentController( document_repository(), history_storage() ) )->register_routes();
	}
);

// Front-end preview: the page with the slug "test" shows the saved document, rendered in PHP.
( new TestPage( document_repository(), DocumentRenderer::withDefaultElements(), new CssCompiler() ) )->register();

// The theme's front-end styles, for the editor canvas.
( new CanvasStyles() )->register();

( new AdminPage() )->register();
