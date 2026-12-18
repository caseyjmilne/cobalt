<?php

namespace Cobalt;

use Cobalt\Admin\EditLinks;
use Cobalt\Document\BuilderMode;
use Cobalt\Elements\ElementTypes;
use Cobalt\Patterns\Patterns;
use Cobalt\Frontend\CanvasStyles;
use Cobalt\Frontend\PreviewMode;
use Cobalt\Frontend\TestPage;
use Cobalt\Rest\DocumentController;
use Cobalt\Rest\PublishController;
use Cobalt\Rest\TestDocumentController;
use WP_Post;

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

/**
 * The editor screen, in two modes:
 * - admin.php?page=cobalt&post=ID edits that page (saved in its post meta);
 * - admin.php?page=cobalt edits the test document (saved in an option), for comparison.
 * Cobalt > Pages lists the pages that can be edited with Cobalt.
 */
class AdminPage {

	const SLUG       = 'cobalt';
	const PAGES_SLUG = 'cobalt-pages';
	const HANDLE     = 'cobalt-app';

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
			'edit_posts',
			self::SLUG,
			array( $this, 'render' ),
			'dashicons-admin-generic'
		);
		add_submenu_page( self::SLUG, __( 'Test document', 'cobalt' ), __( 'Test document', 'cobalt' ), 'manage_options', self::SLUG, array( $this, 'render' ) );
		// The editor is a stand-alone screen: it prints its own document before wp-admin's chrome.
		add_action( 'load-' . $this->hook_suffix, array( $this, 'render_standalone' ) );
		add_submenu_page( self::SLUG, __( 'Pages', 'cobalt' ), __( 'Pages', 'cobalt' ), 'edit_posts', self::PAGES_SLUG, array( $this, 'render_pages' ) );
	}

	/** The post being edited (admin.php?page=cobalt&post=ID), or null for the test document. */
	private static function requested_post(): ?WP_Post {
		$id = isset( $_GET['post'] ) ? absint( $_GET['post'] ) : 0; // phpcs:ignore WordPress.Security.NonceVerification.Recommended -- read-only.
		$post = $id ? get_post( $id ) : null;
		return $post instanceof WP_Post ? $post : null;
	}

	/**
	 * Prints the editor as a full-window page (no admin menu, bar or footer), like the front end.
	 * Runs on load-{hook}, before admin-header.php; anyone who may not use the editor falls
	 * through to render().
	 */
	public function render_standalone() {
		$post = self::requested_post();
		if ( $post ? ! EditLinks::can_edit( $post ) : ( isset( $_GET['post'] ) || ! current_user_can( 'manage_options' ) ) ) { // phpcs:ignore WordPress.Security.NonceVerification.Recommended
			return;
		}
		if ( ! $this->enqueue_app( $post ) ) {
			return;
		}

		$config = self::config( $post );
		nocache_headers();
		header( 'Content-Type: text/html; charset=' . get_option( 'blog_charset' ) );
		?>
<!DOCTYPE html>
<html <?php language_attributes(); ?>>
<head>
	<meta charset="<?php echo esc_attr( get_option( 'blog_charset' ) ); ?>">
	<meta name="viewport" content="width=device-width, initial-scale=1">
	<title><?php echo esc_html( sprintf( /* translators: %s: page title */ __( 'Cobalt: %s', 'cobalt' ), $config['page']['title'] ) ); ?></title>
	<?php wp_print_styles(); ?>
	<?php wp_print_head_scripts(); ?>
</head>
<body class="cobalt-editor">
	<div id="cobalt-root"></div>
	<?php wp_print_footer_scripts(); ?>
</body>
</html>
		<?php
		exit;
	}

	public function render() {
		$post = self::requested_post();
		if ( isset( $_GET['post'] ) && ( ! $post || ! EditLinks::can_edit( $post ) ) ) { // phpcs:ignore WordPress.Security.NonceVerification.Recommended
			wp_die( esc_html__( 'You cannot edit this page with Cobalt.', 'cobalt' ), 403 );
		}
		if ( ! $post && ! current_user_can( 'manage_options' ) ) {
			$this->render_pages();
			return;
		}
		echo '<div id="cobalt-root"></div>';
	}

	public function render_pages() {
		$posts = get_posts(
			array(
				'post_type'      => BuilderMode::postTypes(),
				'post_status'    => array( 'publish', 'draft', 'pending', 'private', 'future' ),
				'posts_per_page' => 100,
				'orderby'        => 'title',
				'order'          => 'ASC',
			)
		);

		echo '<div class="wrap"><h1>' . esc_html__( 'Cobalt pages', 'cobalt' ) . '</h1>';
		echo '<table class="widefat striped"><thead><tr><th>' . esc_html__( 'Title', 'cobalt' ) . '</th><th>' . esc_html__( 'Status', 'cobalt' ) . '</th><th>' . esc_html__( 'Cobalt', 'cobalt' ) . '</th><th></th></tr></thead><tbody>';
		foreach ( $posts as $post ) {
			if ( ! EditLinks::can_edit( $post ) ) {
				continue;
			}
			printf(
				'<tr><td>%s</td><td>%s</td><td>%s</td><td><a class="button" href="%s">%s</a></td></tr>',
				esc_html( get_the_title( $post ) ?: __( '(no title)', 'cobalt' ) ),
				esc_html( $post->post_status ),
				BuilderMode::isEnabled( $post->ID ) ? esc_html__( 'Built with Cobalt', 'cobalt' ) : '&mdash;',
				esc_url( EditLinks::editor_url( $post->ID ) ),
				esc_html__( 'Edit with Cobalt', 'cobalt' )
			);
		}
		echo '</tbody></table></div>';
	}

	public function enqueue( $hook ) {
		if ( $hook !== $this->hook_suffix ) {
			return;
		}

		$post = self::requested_post();
		if ( $post ? ! EditLinks::can_edit( $post ) : ! current_user_can( 'manage_options' ) ) {
			return;
		}
		$this->enqueue_app( $post );
	}

	/** Enqueues the bundle and its config; false when the build is missing. */
	private function enqueue_app( ?WP_Post $post ): bool {
		$manifest_file = COBALT_PATH . 'dist/.vite/manifest.json';
		if ( ! file_exists( $manifest_file ) ) {
			return false;
		}

		$manifest = json_decode( file_get_contents( $manifest_file ), true );
		$entry    = $manifest['src/main.jsx'] ?? null;
		if ( ! $entry ) {
			return false;
		}

		wp_enqueue_script( self::HANDLE, COBALT_URL . 'dist/' . $entry['file'], array(), COBALT_VERSION, true );
		wp_add_inline_script( self::HANDLE, 'window.cobaltConfig = ' . wp_json_encode( self::config( $post ) ) . ';', 'before' );

		foreach ( $entry['css'] ?? array() as $i => $css ) {
			wp_enqueue_style( self::HANDLE . '-' . $i, COBALT_URL . 'dist/' . $css, array(), COBALT_VERSION );
		}

		/**
		 * Enqueue element types' editor scripts here: they queue their canvas renderers on
		 * window.cobaltElements before the editor starts.
		 *
		 * @param \WP_Post|null $post The page being edited, or null for the test document.
		 */
		do_action( 'cobalt_editor_enqueue_assets', $post );
		return true;
	}

	/**
	 * Editor config: where the document lives, the REST nonce (X-WP-Nonce), and the page.
	 */
	public static function config( ?WP_Post $post ): array {
		$shared = array(
			// Plugins' element types (Cobalt's own are bundled with the editor).
			'elements' => self::pluginElements(),
			// Patterns plugins registered: trees of elements the Elements panel inserts.
			'patterns' => array_values( array_map( static fn( $pattern ) => $pattern->toArray(), Patterns::site()->all() ) ),
			'nonce'    => wp_create_nonce( 'wp_rest' ),
			// The REST API root (with a trailing slash), for routes such as cobalt/v1/classes.
			'restRoot' => esc_url_raw( rest_url() ),
			'dev'      => defined( 'WP_DEBUG' ) && WP_DEBUG,
		);

		if ( $post ) {
			$published = 'publish' === $post->post_status;
			// A draft is only shown through its preview link.
			$frontUrl = $published ? get_permalink( $post ) : get_preview_post_link( $post );
			return $shared + self::publishConfig( (string) $post->ID, (string) $frontUrl ) + array(
				'documentUrl'     => DocumentController::url( $post->ID ),
				// A bare front-end page whose <head> holds the theme's styles, loaded into the canvas.
				'canvasStylesUrl' => CanvasStyles::url( $post->ID ),
				'page'            => array(
					'id'        => $post->ID,
					// WordPress titles a new page "Auto Draft" until it is saved with a title.
					'title'     => ( 'auto-draft' !== $post->post_status ? get_the_title( $post ) : '' ) ?: __( '(no title)', 'cobalt' ),
					'viewUrl'   => $published ? get_permalink( $post ) : get_preview_post_link( $post ),
					'viewLabel' => $published ? __( 'View page', 'cobalt' ) : __( 'Preview', 'cobalt' ),
					'backUrl'   => get_edit_post_link( $post->ID, 'raw' ),
				),
			);
		}

		$test = get_page_by_path( TestPage::slug() );
		return $shared + self::publishConfig( PublishController::TEST_ID, $test ? (string) get_permalink( $test ) : '' ) + array(
			'documentUrl'     => rest_url( TestDocumentController::NAMESPACE . TestDocumentController::ROUTE ),
			'canvasStylesUrl' => CanvasStyles::url(),
			'page'            => array(
				'id'        => null,
				'title'     => __( 'Test document', 'cobalt' ),
				'viewUrl'   => $test ? get_permalink( $test ) : null,
				'viewLabel' => __( 'View test page', 'cobalt' ),
				'backUrl'   => admin_url( 'admin.php?page=' . self::PAGES_SLUG ),
			),
		);
	}

	/** @return array<int, array> The manifests of the element types plugins registered. */
	private static function pluginElements(): array {
		$manifests = array();
		foreach ( ElementTypes::site()->manifests() as $type => $manifest ) {
			if ( ! in_array( $type, ElementTypes::builtInNames(), true ) ) {
				$manifests[] = $manifest->toArray();
			}
		}
		return $manifests;
	}

	/**
	 * Publishing: the publish routes of a document ("12" or "test") and its page in preview mode.
	 *
	 * @return array{publishUrl: string, publishImpactUrl: string, revertUrl: string, previewUrl: string|null}
	 */
	private static function publishConfig( string $id, string $frontUrl ): array {
		return array(
			'publishUrl'       => PublishController::url( $id, 'publish' ),
			'publishImpactUrl' => PublishController::url( $id, 'publish-impact' ),
			'revertUrl'        => PublishController::url( $id, 'revert' ),
			'previewUrl'       => '' !== $frontUrl ? PreviewMode::url( $frontUrl ) : null,
		);
	}

	public function module_tag( $tag, $handle ) {
		if ( self::HANDLE !== $handle ) {
			return $tag;
		}
		// The tag also holds the inline config script; only the bundle itself is a module.
		return str_replace( ' id="' . self::HANDLE . '-js"', ' type="module" id="' . self::HANDLE . '-js"', $tag );
	}
}
