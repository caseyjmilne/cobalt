<?php

namespace Cobalt\Frontend;

use Cobalt\Classes\ClassRepository;
use Cobalt\Document\BuilderMode;
use Cobalt\Document\DocumentRepository;
use Cobalt\Frontend\DocumentView;
use Cobalt\Render\CssCompiler;
use Cobalt\Render\DocumentRenderer;

/**
 * Pages built with Cobalt: on a singular post with builder mode on, its Cobalt document replaces
 * the post's content (see DocumentView for the published and preview modes). The theme's header
 * and footer stay.
 */
class PageRenderer extends DocumentView {

	/** @var callable(int): DocumentRepository */
	private $repositoryFor;

	/** @var array<int, DocumentRepository> */
	private $repositories = array();

	public function __construct( callable $repositoryFor, DocumentRenderer $renderer, CssCompiler $css, ?ClassRepository $classes = null ) {
		parent::__construct( $renderer, $css, $classes );
		$this->repositoryFor = $repositoryFor;
	}

	/** The post shown by this request, if it is built with Cobalt. */
	public function cobalt_post_id(): ?int {
		if ( ! is_singular() ) {
			return null;
		}
		$id = (int) get_queried_object_id();
		return $id && BuilderMode::supports( $id ) && BuilderMode::isEnabled( $id ) ? $id : null;
	}

	protected function target(): ?array {
		$id = $this->cobalt_post_id();
		if ( null === $id ) {
			return null;
		}
		$this->repositories[ $id ] = $this->repositories[ $id ] ?? call_user_func( $this->repositoryFor, $id );

		return array(
			'repository' => $this->repositories[ $id ],
			'canPreview' => current_user_can( 'edit_post', $id ),
			'url'        => (string) get_permalink( $id ),
		);
	}
}
