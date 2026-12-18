<?php

namespace Cobalt\Frontend;

use Cobalt\Classes\ClassRepository;
use Cobalt\Document\BuilderMode;
use Cobalt\Document\DocumentRepository;
use Cobalt\Frontend\DocumentView;
use Cobalt\Render\CssCompiler;
use Cobalt\Render\DocumentRenderer;

/**
 * Test mode on the front end: the page with the slug "test" (filter `cobalt_test_page_slug`)
 * shows the test document (see DocumentView for the published and preview modes). Previewing it
 * needs manage_options, as editing it does.
 */
class TestPage extends DocumentView {

	const DEFAULT_SLUG = 'test';

	/** @var DocumentRepository */
	private $repository;

	public function __construct( DocumentRepository $repository, DocumentRenderer $renderer, CssCompiler $css, ?ClassRepository $classes = null ) {
		parent::__construct( $renderer, $css, $classes );
		$this->repository = $repository;
	}

	public static function slug(): string {
		return (string) apply_filters( 'cobalt_test_page_slug', self::DEFAULT_SLUG );
	}

	/** Whether this request is the test page. */
	public function is_test_page(): bool {
		return is_page( self::slug() );
	}

	protected function target(): ?array {
		// The test page edited with Cobalt as a page: its own document wins (PageRenderer).
		if ( ! $this->is_test_page() || BuilderMode::isEnabled( (int) get_queried_object_id() ) ) {
			return null;
		}
		return array(
			'repository' => $this->repository,
			'canPreview' => current_user_can( 'manage_options' ),
			'url'        => (string) get_permalink( (int) get_queried_object_id() ),
		);
	}
}
