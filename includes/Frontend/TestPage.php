<?php

namespace Cobalt\Frontend;

use Cobalt\Document\DocumentRepository;
use Cobalt\Render\CssCompiler;
use Cobalt\Render\DocumentRenderer;

/**
 * Front-end preview while developing: on the page with the slug "test" (filter
 * `cobalt_test_page_slug`), the page's own content is replaced by the saved Cobalt document,
 * rendered in PHP, and its CSS is printed in <head>. The theme's header and footer stay.
 */
class TestPage {

	const DEFAULT_SLUG = 'test';

	/** @var DocumentRepository */
	private $repository;

	/** @var DocumentRenderer */
	private $renderer;

	/** @var CssCompiler */
	private $css;

	/** @var array|null Loaded once per request. */
	private $document;

	public function __construct( DocumentRepository $repository, DocumentRenderer $renderer, CssCompiler $css ) {
		$this->repository = $repository;
		$this->renderer   = $renderer;
		$this->css        = $css;
	}

	public function register(): void {
		// Late, after wpautop/shortcodes, so they do not touch the rendered markup.
		add_filter( 'the_content', array( $this, 'filter_content' ), 999 );
		add_action( 'wp_head', array( $this, 'print_styles' ) );
	}

	public static function slug(): string {
		return (string) apply_filters( 'cobalt_test_page_slug', self::DEFAULT_SLUG );
	}

	/** Whether this request is the test page. */
	public function is_test_page(): bool {
		return is_page( self::slug() );
	}

	/**
	 * Replaces the test page's content. Only for the queried page itself, not other posts whose
	 * content is shown on it (e.g. in a widget or a query loop).
	 *
	 * @param string $content
	 */
	public function filter_content( $content ) {
		if ( ! $this->is_test_page() || (int) get_the_ID() !== (int) get_queried_object_id() ) {
			return $content;
		}

		return $this->renderer->render( $this->document() );
	}

	public function print_styles(): void {
		if ( ! $this->is_test_page() ) {
			return;
		}

		$css = $this->css->compile( $this->document() );
		if ( '' !== $css ) {
			// The compiler only emits allowlisted properties and values without ; { } or <.
			echo "<style id=\"cobalt-document-css\">\n" . $css . "\n</style>\n"; // phpcs:ignore WordPress.Security.EscapeOutput.OutputNotEscaped
		}
	}

	private function document(): array {
		if ( null === $this->document ) {
			$this->document = $this->repository->load();
		}
		return $this->document;
	}
}
