<?php

namespace Cobalt\Fonts;

/**
 * Self-hosted Google fonts: a page's font stylesheet (GoogleFonts::stylesheetUrl()) is downloaded
 * once, with its font files, into the uploads folder, and pages link that copy. Visitors' browsers
 * never contact Google. A download is tried when the page is published; if it fails it is tried
 * again on a later page view, at most once an hour, and the page meanwhile shows its fallback
 * fonts (it never falls back to Google).
 *
 *     uploads/cobalt-fonts/<md5 of the Google URL>.css    the stylesheet, pointing at:
 *     uploads/cobalt-fonts/files/<md5 of the file URL>.woff2
 */
final class FontCache {

	/** Asked as a current browser, Google serves woff2 files. */
	const USER_AGENT = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36';

	const FONT_HOST = 'https://fonts.gstatic.com/';

	/** Seconds before a failed download is tried again. */
	const RETRY_AFTER = 3600;

	/** @var string */
	private $dir;

	/** @var string */
	private $url;

	/** @var callable(string): ?string Fetches a URL's body, or null on failure. */
	private $fetch;

	/** @var callable(): int */
	private $now;

	/**
	 * @param string   $dir   The folder the fonts are kept in.
	 * @param string   $url   Its URL.
	 * @param callable $fetch function ( string $url ): ?string, the body or null on failure.
	 */
	public function __construct( string $dir, string $url, callable $fetch, ?callable $now = null ) {
		$this->dir   = rtrim( $dir, '/' );
		$this->url   = rtrim( $url, '/' );
		$this->fetch = $fetch;
		$this->now   = $now ?? 'time';
	}

	/** The site's: uploads/cobalt-fonts, downloaded with WordPress's HTTP API. */
	public static function forSite(): self {
		$uploads = wp_upload_dir( null, false );
		return new self(
			$uploads['basedir'] . '/cobalt-fonts',
			set_url_scheme( $uploads['baseurl'] . '/cobalt-fonts' ),
			static function ( string $url ): ?string {
				$response = wp_remote_get(
					$url,
					array(
						'timeout'    => 15,
						'user-agent' => self::USER_AGENT,
					)
				);
				if ( is_wp_error( $response ) || 200 !== wp_remote_retrieve_response_code( $response ) ) {
					return null;
				}
				$body = wp_remote_retrieve_body( $response );
				return '' === $body ? null : $body;
			}
		);
	}

	/**
	 * The URL of the site's copy of a Google font stylesheet, downloading it if it is not there yet;
	 * null when it is not a Google font stylesheet, or the download failed.
	 */
	public function localUrl( string $googleUrl ): ?string {
		if ( 0 !== strpos( $googleUrl, GoogleFonts::CSS_URL . '?' ) ) {
			return null;
		}
		$name = md5( $googleUrl );
		if ( is_file( "{$this->dir}/$name.css" ) ) {
			return "{$this->url}/$name.css";
		}
		$failed = "{$this->dir}/$name.failed";
		if ( is_file( $failed ) && ( $this->now )() - (int) file_get_contents( $failed ) < self::RETRY_AFTER ) {
			return null;
		}

		$css = $this->download( $googleUrl );
		if ( null === $css ) {
			$this->write( $failed, (string) ( $this->now )() );
			return null;
		}
		$this->write( "{$this->dir}/$name.css", $css );
		if ( is_file( $failed ) ) {
			unlink( $failed );
		}
		return "{$this->url}/$name.css";
	}

	/** The stylesheet with its font files saved here and pointed at, or null if anything failed. */
	private function download( string $googleUrl ): ?string {
		$css = ( $this->fetch )( $googleUrl );
		if ( null === $css || false === strpos( $css, '@font-face' ) ) {
			return null;
		}

		preg_match_all( '/url\(\s*([\'"]?)([^\'")\s]+)\1\s*\)/', $css, $matches );
		$local = array();
		foreach ( array_unique( $matches[2] ) as $fileUrl ) {
			// Only Google's font files, nothing else a stylesheet could point at.
			if ( 0 !== strpos( $fileUrl, self::FONT_HOST ) || ! preg_match( '/\.(woff2|woff|ttf|otf)$/', (string) parse_url( $fileUrl, PHP_URL_PATH ), $extension ) ) {
				return null;
			}
			$file = 'files/' . md5( $fileUrl ) . '.' . $extension[1];
			if ( ! is_file( "{$this->dir}/$file" ) ) {
				$body = ( $this->fetch )( $fileUrl );
				if ( null === $body ) {
					return null;
				}
				$this->write( "{$this->dir}/$file", $body );
			}
			$local[ $fileUrl ] = $file;
		}

		// Relative to the stylesheet, so the copy works on any domain the site answers to.
		return "/* Google Fonts, self-hosted by Cobalt from $googleUrl */\n" . strtr( $css, $local );
	}

	private function write( string $path, string $contents ): void {
		if ( ! is_dir( dirname( $path ) ) ) {
			mkdir( dirname( $path ), 0755, true );
		}
		// Written whole, then moved into place: a page never links a half-written file.
		$temporary = $path . '.' . uniqid( '', true ) . '.tmp';
		file_put_contents( $temporary, $contents );
		rename( $temporary, $path );
	}
}

