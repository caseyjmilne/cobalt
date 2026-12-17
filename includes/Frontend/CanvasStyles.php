<?php

namespace Cobalt\Frontend;

/**
 * The theme's front-end styles for the editor canvas.
 *
 * A front-end request with ?cobalt_canvas_styles=1 from a user who can manage options gets a bare
 * page: the normal <head> (wp_head(), so the theme's stylesheets, theme.json global styles and
 * other plugins' front-end CSS) and the theme's body classes, with no admin bar and no content.
 * The editor reads the styles from it and loads them into the canvas iframe.
 */
class CanvasStyles {

	const QUERY_VAR = 'cobalt_canvas_styles';

	public function register(): void {
		// The admin bar decides early (template_redirect, priority 0) whether to load.
		add_filter( 'show_admin_bar', array( $this, 'filter_admin_bar' ) );
		add_action( 'template_redirect', array( $this, 'maybe_output' ), 99 );
	}

	/**
	 * The styles page for a post: its own URL when published (its template's body classes and
	 * styles), else the home page.
	 */
	public static function url( ?int $postId = null ): string {
		$base = $postId && 'publish' === get_post_status( $postId ) ? get_permalink( $postId ) : home_url( '/' );
		return add_query_arg( self::QUERY_VAR, '1', $base );
	}

	public function is_request(): bool {
		return isset( $_GET[ self::QUERY_VAR ] ) && current_user_can( 'manage_options' ); // phpcs:ignore WordPress.Security.NonceVerification.Recommended -- read-only, no state change.
	}

	/**
	 * @param bool $show
	 */
	public function filter_admin_bar( $show ) {
		return $this->is_request() ? false : $show;
	}

	public function maybe_output(): void {
		if ( ! $this->is_request() ) {
			return;
		}

		nocache_headers();
		header( 'Content-Type: text/html; charset=' . get_option( 'blog_charset' ) );
		echo $this->render(); // phpcs:ignore WordPress.Security.EscapeOutput.OutputNotEscaped -- wp_head() output.
		exit;
	}

	/** The bare page: the theme's <head> and body classes. */
	public function render(): string {
		ob_start();
		?>
<!DOCTYPE html>
<html <?php language_attributes(); ?>>
<head>
<meta charset="<?php bloginfo( 'charset' ); ?>">
<meta name="robots" content="noindex">
		<?php wp_head(); ?>
</head>
<body <?php body_class( 'cobalt-canvas-styles' ); ?>></body>
</html>
		<?php
		return (string) ob_get_clean();
	}
}
