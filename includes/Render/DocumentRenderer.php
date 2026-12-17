<?php

namespace Cobalt\Render;

use Cobalt\Render\CssCompiler;
use Cobalt\Render\ElementRenderer;
use Cobalt\Render\Elements\BoxRenderer;
use Cobalt\Render\Elements\RootRenderer;
use Cobalt\Render\Elements\TextRenderer;

/**
 * Front-end HTML for a document: walks the tree from the root in children order and renders each
 * node with its element's renderer. Hidden nodes and unknown types are skipped.
 *
 * The output matches the editor canvas markup (src/renderer/NodeRenderer.tsx) minus the editor's
 * data-pb-id attributes; tests/fixtures/render/*.html is checked by the PHP and the JS tests.
 */
class DocumentRenderer {

	/** @var array<string, ElementRenderer> */
	private $renderers;

	/**
	 * @param array<string, ElementRenderer> $renderers By element type.
	 */
	public function __construct( array $renderers ) {
		$this->renderers = $renderers;
	}

	public static function withDefaultElements(): self {
		return new self(
			array(
				'root' => new RootRenderer(),
				'box'  => new BoxRenderer(),
				'text' => new TextRenderer(),
			)
		);
	}

	public function render( array $document ): string {
		$nodes  = isset( $document['nodes'] ) && is_array( $document['nodes'] ) ? $document['nodes'] : array();
		$rootId = $document['rootId'] ?? null;

		return is_string( $rootId ) ? $this->renderNode( $rootId, $nodes, array() ) : '';
	}

	/**
	 * @param array<string, true> $ancestors Guards against cycles in an invalid document.
	 */
	private function renderNode( string $id, array $nodes, array $ancestors ): string {
		$node = $nodes[ $id ] ?? null;
		if ( ! is_array( $node ) || ! empty( $node['flags']['hidden'] ) || isset( $ancestors[ $id ] ) || ! CssCompiler::isSafeId( $id ) ) {
			return '';
		}

		$renderer = $this->renderers[ $node['type'] ?? '' ] ?? null;
		if ( ! $renderer ) {
			return '';
		}

		$children = '';
		foreach ( $node['children'] ?? array() as $childId ) {
			if ( is_string( $childId ) ) {
				$children .= $this->renderNode( $childId, $nodes, $ancestors + array( $id => true ) );
			}
		}

		$props = array_merge( $renderer->defaultProps(), is_array( $node['props'] ?? null ) ? $node['props'] : array() );

		return $renderer->render( $node, $props, 'pb-' . $id, $children );
	}
}
