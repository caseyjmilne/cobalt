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
use Cobalt\Classes\ClassPostType;
use Cobalt\Classes\ClassRepository;
use Cobalt\Classes\ClassUsageIndex;
use Cobalt\Document\DocumentMigrator;
use Cobalt\Document\DocumentNormalizer;
use Cobalt\Document\DocumentRepository;
use Cobalt\Document\DocumentStorage;
use Cobalt\Document\DocumentValidator;
use Cobalt\Document\HistoryStorage;
use Cobalt\Document\OptionHistoryStorage;
use Cobalt\Document\OptionDocumentStorage;
use Cobalt\Document\PostMetaDocumentStorage;
use Cobalt\Document\PostMetaHistoryStorage;
use Cobalt\Document\Publisher;
use Cobalt\Elements\ElementTypes;
use Cobalt\Admin\EditLinks;
use Cobalt\Fonts\FontCache;
use Cobalt\Frontend\CanvasStyles;
use Cobalt\Frontend\PageRenderer;
use Cobalt\Frontend\TestPage;
use Cobalt\Render\CssCompiler;
use Cobalt\Render\DocumentRenderer;
use Cobalt\Rest\ClassesController;
use Cobalt\Rest\DocumentController;
use Cobalt\Rest\PublishController;
use Cobalt\Rest\TestDocumentController;

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

define( 'COBALT_VERSION', '0.1.0' );
define( 'COBALT_PATH', plugin_dir_path( __FILE__ ) );
define( 'COBALT_URL', plugin_dir_url( __FILE__ ) );

require_once COBALT_PATH . 'includes/functions.php';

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
 * Test mode, kept for comparison: one document in an option (Cobalt > Test document, and the
 * page with the slug "test" on the front end).
 */
function document_storage(): DocumentStorage {
	return new OptionDocumentStorage();
}

function history_storage(): HistoryStorage {
	return new OptionHistoryStorage();
}

/** A repository over any storage: validates, normalizes and migrates the same way for both modes. */
function repository_for( DocumentStorage $storage ): DocumentRepository {
	$registry = ElementTypes::site();

	return new DocumentRepository(
		$storage,
		new DocumentValidator( $registry, class_repository() ),
		new DocumentMigrator(),
		new DocumentNormalizer( $registry ),
		new ClassUsageIndex()
	);
}

/** A document by its REST id: a post id, or "test" for the test document. */
function repository_by_id( string $id ): DocumentRepository {
	return PublishController::TEST_ID === $id ? document_repository() : page_repository( (int) $id );
}

function history_by_id( string $id ): HistoryStorage {
	return PublishController::TEST_ID === $id ? history_storage() : page_history( (int) $id );
}

function publisher(): Publisher {
	return ( new Publisher( class_repository(), DocumentRenderer::forSite(), new CssCompiler(), __NAMESPACE__ . '\\repository_by_document_id' ) )->useFonts( FontCache::forSite() );
}

/** A document by its id in the class usage index: a post id, or the test document's option key. */
function repository_by_document_id( $documentId ): ?DocumentRepository {
	if ( is_int( $documentId ) ) {
		return page_repository( $documentId );
	}
	return OptionDocumentStorage::OPTION_KEY === $documentId ? document_repository() : null;
}

/** Global classes (cobalt_class posts). */
function class_repository(): ClassRepository {
	return new ClassRepository( new DocumentNormalizer( ElementTypes::site() ) );
}

function document_repository(): DocumentRepository {
	return repository_for( document_storage() );
}

/** Per page: each page's document and undo history live in its post meta. */
function page_repository( int $postId ): DocumentRepository {
	return repository_for( new PostMetaDocumentStorage( $postId ) );
}

function page_history( int $postId ): HistoryStorage {
	return new PostMetaHistoryStorage( $postId );
}

add_action(
	'rest_api_init',
	function () {
		( new DocumentController( __NAMESPACE__ . '\\page_repository', __NAMESPACE__ . '\\page_history', publisher() ) )->register_routes();
		( new TestDocumentController( document_repository(), history_storage(), publisher() ) )->register_routes();
		( new ClassesController( class_repository(), new ClassUsageIndex() ) )->register_routes();
		( new PublishController( __NAMESPACE__ . '\\repository_by_id', __NAMESPACE__ . '\\history_by_id', publisher() ) )->register_routes();
	}
);

// Front end: pages built with Cobalt show their document instead of their content.
( new PageRenderer( __NAMESPACE__ . '\\page_repository', DocumentRenderer::forSite(), new CssCompiler(), class_repository() ) )->useFonts( FontCache::forSite() )->register();

// Test mode: the page with the slug "test" shows the test document.
( new TestPage( document_repository(), DocumentRenderer::forSite(), new CssCompiler(), class_repository() ) )->useFonts( FontCache::forSite() )->register();

// Global classes: a hidden post type, one post per class.
( new ClassPostType() )->register();

// "Edit with Cobalt" in the pages list, the admin bar and the post editors.
( new EditLinks() )->register();

// The theme's front-end styles, for the editor canvas.
( new CanvasStyles() )->register();

( new AdminPage() )->register();
