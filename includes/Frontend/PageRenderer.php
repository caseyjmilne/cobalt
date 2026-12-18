<?php

namespace Cobalt\Frontend;

use Cobalt\Document\BuilderMode;
use Cobalt\Document\DocumentRepository;
use Cobalt\Render\CssCompiler;
use Cobalt\Render\DocumentRenderer;

/**
 * Shows a page's Cobalt document on the front end: on a singular post with builder mode on, the
 * post's content is replaced by the document rendered in PHP, and its CSS is printed in <head>.
 * The theme's header and footer stay.
 *
 * The output is full width: its wrapper has WordPress's `alignfull` class, which block themes'
 * post-content layout lets span the whole viewport, as the editor canvas does.
 */
class PageRenderer {

	/** @var callable(int): DocumentRepository */
	private $repositoryFor;

	/** @var DocumentRenderer */
	private $renderer;

	/** @var CssCompiler */
	private $css;

	/** @var array<int, array> Documents loaded in this request, by post id. */
	private $documents = array();

	public function __construct( callable $repositoryFor, DocumentRenderer $renderer, CssCompiler $css ) {
		$this->repositoryFor = $repositoryFor;
		$this->renderer      = $renderer;
		$this->css           = $css;
	}

	public function register(): void {
		// Late, after wpautop/shortcodes, so they do not touch the rendered markup.
		add_filter( 'the_content', array( $this, 'filter_content' ), 999 );
		add_action( 'wp_head', array( $this, 'print_styles' ) );
	}

	/** The post shown by this request, if it is built with Cobalt. */
	public function cobalt_post_id(): ?int {
		if ( ! is_singular() ) {
			return null;
		}
		$id = (int) get_queried_object_id();
		return $id && BuilderMode::supports( $id ) && BuilderMode::isEnabled( $id ) ? $id : null;
	}

	/**
	 * Replaces the content of the queried post only, not of other posts shown on the page (e.g.
	 * in a widget or a query loop).
	 *
	 * @param string $content
	 */
	public function filter_content( $content ) {
		$id = $this->cobalt_post_id();
		if ( null === $id || (int) get_the_ID() !== $id ) {
			return $content;
		}

		return '<div class="cobalt-document alignfull">' . $this->renderer->render( $this->document( $id ) ) . '</div>';
	}

	public function print_styles(): void {
		$id = $this->cobalt_post_id();
		if ( null === $id ) {
			return;
		}

		$css = $this->css->compile( $this->document( $id ) );
		if ( '' !== $css ) {
			// The compiler only emits allowlisted properties and values without ; { } or <.
			echo "<style id=\"cobalt-document-css\">\n" . $css . "\n</style>\n"; // phpcs:ignore WordPress.Security.EscapeOutput.OutputNotEscaped
		}
	}

	private function document( int $id ): array {
		if ( ! isset( $this->documents[ $id ] ) ) {
			// Until preview mode exists (?cobalt_preview=1), the front end shows the preview: nothing
			// can be published yet. Visitors are then switched to the published document.
			$this->documents[ $id ] = call_user_func( $this->repositoryFor, $id )->loadPreview();
		}
		return $this->documents[ $id ];
	}
}
