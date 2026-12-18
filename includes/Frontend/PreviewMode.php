<?php

namespace Cobalt\Frontend;

/**
 * Preview mode on the front end: `?cobalt_preview=1` (not `preview`, which WordPress uses) shows
 * a Cobalt document's preview (the editor's saved state) instead of what is published, to users
 * who may edit it. Anyone else gets the published page, as if the argument were not there.
 */
final class PreviewMode {

	const QUERY_ARG = 'cobalt_preview';
	const PREVIEW   = 'preview';
	const PUBLISHED = 'published';

	/** Whether the request asks for preview mode. */
	public static function isRequested(): bool {
		return isset( $_GET[ self::QUERY_ARG ] ) && '1' === $_GET[ self::QUERY_ARG ]; // phpcs:ignore WordPress.Security.NonceVerification.Recommended -- read-only view switch, gated by capability.
	}

	/**
	 * The mode for a document: preview when asked for and allowed, else published.
	 *
	 * @param bool $canPreview Whether the current user may edit the document.
	 */
	public static function modeFor( bool $canPreview ): string {
		return $canPreview && self::isRequested() ? self::PREVIEW : self::PUBLISHED;
	}

	/** The URL that opens a page in preview mode. */
	public static function url( string $permalink ): string {
		return add_query_arg( self::QUERY_ARG, '1', $permalink );
	}

	/** A preview is per user and per moment: no browser, proxy or page cache may keep it. */
	public static function preventCaching(): void {
		nocache_headers();
		if ( ! defined( 'DONOTCACHEPAGE' ) ) {
			define( 'DONOTCACHEPAGE', true );
		}
	}

	/**
	 * The fixed bar that says the page is a preview, with a link to the published page. Styled
	 * inline so no theme restyles it.
	 */
	public static function bar( string $publishedUrl, bool $isPublished ): string {
		$style = 'position:fixed;left:0;right:0;bottom:0;z-index:99999;display:flex;gap:12px;align-items:center;justify-content:center;'
			. 'padding:10px 16px;background:#18181b;color:#fafafa;font:13px/1.4 -apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif;'
			. 'box-shadow:0 -1px 0 rgba(255,255,255,.08),0 -8px 24px rgba(0,0,0,.25)';
		$link  = 'color:#93c5fd;text-decoration:underline';

		return sprintf(
			'<div class="cobalt-preview-bar" role="status" style="%s"><strong>%s</strong><a href="%s" style="%s">%s</a></div>',
			esc_attr( $style ),
			esc_html__( 'Preview mode — not live', 'cobalt' ),
			esc_url( $publishedUrl ),
			esc_attr( $link ),
			$isPublished ? esc_html__( 'View the published page', 'cobalt' ) : esc_html__( 'Not published yet: view the live page', 'cobalt' )
		);
	}
}
