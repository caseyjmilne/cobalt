<?php

namespace Cobalt\Frontend;

use Cobalt\Classes\ClassRepository;
use Cobalt\Document\DocumentRepository;
use Cobalt\Fonts\FontCache;
use Cobalt\Fonts\GoogleFonts;
use Cobalt\Frontend\PreviewMode;
use Cobalt\Render\CssCompiler;
use Cobalt\Render\DocumentRenderer;

/**
 * Shows a Cobalt document on the front end in place of a page's content, in one of two modes:
 *
 * - published (visitors): the compiled cache written by Publish. Never published: Cobalt shows
 *   nothing and the theme's normal output stays.
 * - preview (?cobalt_preview=1, users who may edit the document): the preview document, rendered
 *   and compiled on every request, never cached, with a "Preview mode — not live" bar.
 *
 * Subclasses say which document, if any, the request shows. The output is full width: its
 * wrapper has WordPress's `alignfull` class, which block themes' post-content layout lets span the
 * whole viewport, as the editor canvas does.
 *
 * The output is exactly what the editor canvas shows. Block themes run wptexturize,
 * convert_smilies and wp_filter_content_tags over the whole page after the_content (curling
 * quotes, turning :) into images); so when WordPress buffers the page (6.9+), the content holds a
 * placeholder and the output goes in after those have run.
 */
abstract class DocumentView {

	/** @var DocumentRenderer */
	protected $renderer;

	/** @var CssCompiler */
	protected $css;

	/** @var ClassRepository|null */
	protected $classes;

	/** @var array<string, array{html: string, css: string, fonts: string}|null> Output by request (queried post and mode). */
	private $outputs = array();

	/** @var FontCache|null The site's copies of the Google fonts pages use. */
	private $fonts = null;

	/** @var string|null The placeholder that stands for the output in the buffered page. */
	private $placeholder = null;

	/** The handler WordPress's template enhancement output buffer runs. */
	private const PAGE_BUFFER = 'wp_finalize_template_enhancement_output_buffer';

	/**
	 * @param ClassRepository|null $classes The class styles: drafts in preview mode, published ones
	 *                                      when the published page is compiled without its cache.
	 */
	public function __construct( DocumentRenderer $renderer, CssCompiler $css, ?ClassRepository $classes = null ) {
		$this->renderer = $renderer;
		$this->css      = $css;
		$this->classes  = $classes;
	}

	/**
	 * The document this request shows: its repository, whether the current user may preview it,
	 * and the page's URL. Null when the request is not for a Cobalt document.
	 *
	 * @return array{repository: DocumentRepository, canPreview: bool, url: string}|null
	 */
	abstract protected function target(): ?array;

	/** Self-hosts the pages' Google fonts. Without it, pages link no fonts at all (never Google's). */
	public function useFonts( FontCache $fonts ): self {
		$this->fonts = $fonts;
		return $this;
	}

	public function register(): void {
		// Before any output, so preview mode can send its no-cache headers.
		add_action( 'template_redirect', array( $this, 'prepare' ) );
		// Late, after wpautop/shortcodes, so they do not touch the rendered markup.
		add_filter( 'the_content', array( $this, 'filter_content' ), 999 );
		add_action( 'wp_head', array( $this, 'print_styles' ) );
		add_action( 'wp_footer', array( $this, 'print_preview_bar' ) );
	}

	/** 'preview' or 'published' for this request; null when it shows no Cobalt document. */
	public function mode(): ?string {
		$target = $this->target();
		return $target ? PreviewMode::modeFor( $target['canPreview'] ) : null;
	}

	public function prepare(): void {
		$mode = $this->mode();
		if ( PreviewMode::PREVIEW === $mode ) {
			PreviewMode::preventCaching();
		}
		if ( null !== $mode ) {
			// Has WordPress buffer this page (6.9+), so the output can go in after the page's filters.
			add_filter( 'wp_template_enhancement_output_buffer', array( $this, 'insert_output' ) );
		}
	}

	/**
	 * Puts the output in place of its placeholder in the finished page.
	 *
	 * @param string $page
	 */
	public function insert_output( $page ) {
		$output = $this->output();
		if ( null === $this->placeholder || null === $output ) {
			return $page;
		}
		return str_replace( $this->placeholder, $output['html'], (string) $page );
	}

	/**
	 * Replaces the content of the queried post only, not of other posts shown on the page (e.g.
	 * in a widget or a query loop).
	 *
	 * @param string $content
	 */
	public function filter_content( $content ) {
		if ( (int) get_the_ID() !== (int) get_queried_object_id() ) {
			return $content;
		}
		$output = $this->output();
		if ( null === $output ) {
			return $content;
		}
		$html = $output['html'];
		if ( $this->pageIsBuffered() ) {
			// A comment: the page's filters leave it alone. Unique, so no content can forge it.
			$this->placeholder = $this->placeholder ?? '<!--cobalt-document:' . bin2hex( random_bytes( 8 ) ) . '-->';
			$html              = $this->placeholder;
		}
		return '<div class="cobalt-document alignfull">' . $html . '</div>';
	}

	/** Whether WordPress's page buffer is open, so insert_output() will run on the finished page. */
	private function pageIsBuffered(): bool {
		foreach ( ob_get_status( true ) as $buffer ) {
			if ( self::PAGE_BUFFER === ( $buffer['name'] ?? '' ) ) {
				return true;
			}
		}
		return false;
	}

	public function print_styles(): void {
		$output = $this->output();
		// The Google fonts the page uses (GoogleFonts::stylesheetUrl()), from the site's own copy.
		$fonts = null !== $output && '' !== ( $output['fonts'] ?? '' ) && $this->fonts ? $this->fonts->localUrl( $output['fonts'] ) : null;
		if ( null !== $fonts ) {
			echo '<link rel="stylesheet" id="cobalt-fonts-css" href="' . esc_url( $fonts ) . '">' . "\n";
		}
		if ( null !== $output && '' !== $output['css'] ) {
			// The compiler only emits allowlisted properties and values without ; { } or <.
			echo "<style id=\"cobalt-document-css\">\n" . $output['css'] . "\n</style>\n"; // phpcs:ignore WordPress.Security.EscapeOutput.OutputNotEscaped
		}
	}

	public function print_preview_bar(): void {
		$target = $this->target();
		if ( $target && PreviewMode::PREVIEW === PreviewMode::modeFor( $target['canPreview'] ) ) {
			echo PreviewMode::bar( $target['url'], null !== $target['repository']->status()['publishedAt'] ); // phpcs:ignore WordPress.Security.EscapeOutput.OutputNotEscaped -- escaped in bar().
		}
	}

	/**
	 * The HTML and CSS this request shows, or null for none (not a Cobalt document, or never
	 * published).
	 *
	 * @return array{html: string, css: string, fonts: string}|null
	 */
	public function output(): ?array {
		$target = $this->target();
		if ( ! $target ) {
			return null;
		}
		$mode = PreviewMode::modeFor( $target['canPreview'] );
		$key  = get_queried_object_id() . ':' . $mode;
		if ( ! array_key_exists( $key, $this->outputs ) ) {
			$this->outputs[ $key ] = $this->build( $target['repository'], $mode );
		}
		return $this->outputs[ $key ];
	}

	/** @return array{html: string, css: string, fonts: string}|null */
	private function build( DocumentRepository $repository, string $mode ): ?array {
		if ( PreviewMode::PREVIEW === $mode ) {
			// Compiled per request, with the class drafts: the preview changes with every autosave.
			return $this->compile( $repository->loadPreview(), true );
		}

		$compiled = $repository->loadCompiled();
		// A cache from before fonts were compiled counts as missing.
		if ( null !== $compiled && isset( $compiled['fonts'] ) ) {
			return array(
				'html'  => (string) $compiled['html'],
				'css'   => (string) $compiled['css'],
				'fonts' => (string) $compiled['fonts'],
			);
		}

		// Published before the cache existed (or it was cleared): compile, without storing.
		$published = $repository->loadPublished();
		return null === $published ? null : $this->compile( $published, false );
	}

	/** @return array{html: string, css: string, fonts: string} */
	private function compile( array $document, bool $preview ): array {
		$classes = $this->classes ? $this->classes->stylesFor( $document, $preview ) : array();
		return array(
			'html'  => $this->renderer->render( $document, $classes ),
			'css'   => $this->css->compile( $document, $classes ),
			'fonts' => GoogleFonts::stylesheetUrl( $document, $classes ),
		);
	}
}
