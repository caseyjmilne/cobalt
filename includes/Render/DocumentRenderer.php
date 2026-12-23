<?php

namespace Cobalt\Render;

use Cobalt\Elements\ElementTypes;
use Cobalt\Render\CssCompiler;
use Cobalt\Render\ElementRenderer;

/**
 * Front-end HTML for a document: walks the tree from the root in children order and renders each
 * node with its element's renderer. Hidden nodes and unknown types are skipped.
 *
 * The output matches the editor canvas markup (src/renderer/NodeRenderer.tsx) minus the editor's
 * data-co-id attributes; tests/fixtures/render/*.html is checked by the PHP and the JS tests.
 */
class DocumentRenderer {

	/** @var array<string, ElementRenderer> */
	private $renderers;

	/** @var array<string, array> Default props by element type (from the manifests). */
	private $defaults;

	/**
	 * @param array<string, ElementRenderer> $renderers By element type.
	 * @param array<string, array>           $defaults  Default props by element type; a type
	 *                                                  without them uses its renderer's.
	 */
	public function __construct( array $renderers, array $defaults = array() ) {
		$this->renderers = $renderers;
		$this->defaults  = $defaults;
	}

	/** @var callable(): ElementTypes|null Gives the element types on first render (see forSite()). */
	private $typesProvider;

	/** The registered element types' renderers, with their manifests' default props. */
	public static function forTypes( ElementTypes $types ): self {
		$defaults = array();
		foreach ( $types->manifests() as $type => $manifest ) {
			$defaults[ $type ] = $manifest->defaultProps();
		}
		return new self( $types->renderers(), $defaults );
	}

	/**
	 * The site's element types (ElementTypes::site()), looked up on first render: built when
	 * the plugin loads, before other plugins register theirs.
	 */
	public static function forSite(): self {
		$renderer                = new self( array() );
		$renderer->typesProvider = array( ElementTypes::class, 'site' );
		return $renderer;
	}

	/** Cobalt's own elements only. */
	public static function withDefaultElements(): self {
		return self::forTypes( ElementTypes::builtIn() );
	}

	/** @var array<string, string> Class names by class id, for the render in progress. */
	private $classNames = array();

	/**
	 * @param array<int, array{id: string|int, name: string}> $classes The global classes the
	 *        document uses (as CssCompiler gets them): their names go in the nodes' class
	 *        attributes. Classes not given are left out.
	 */
	public function render( array $document, array $classes = array() ): string {
		if ( $this->typesProvider ) {
			$site                = self::forTypes( call_user_func( $this->typesProvider ) );
			$this->renderers     = $site->renderers;
			$this->defaults      = $site->defaults;
			$this->typesProvider = null;
		}

		$nodes  = isset( $document['nodes'] ) && is_array( $document['nodes'] ) ? $document['nodes'] : array();
		$rootId = $document['rootId'] ?? null;

		$this->classNames = array();
		foreach ( $classes as $class ) {
			$this->classNames[ (string) $class['id'] ] = (string) $class['name'];
		}

		return is_string( $rootId ) ? $this->renderNode( $rootId, $nodes, array() ) : '';
	}

	/** A node's class attribute: `co-<id>`, then its global classes' names. Mirrors classAttribute() in classCss.ts. */
	private function classAttribute( string $id, array $node ): string {
		$classes = array( 'co-' . $id );
		foreach ( is_array( $node['classes'] ?? null ) ? $node['classes'] : array() as $classId ) {
			if ( isset( $this->classNames[ (string) $classId ] ) ) {
				$classes[] = $this->classNames[ (string) $classId ];
			}
		}
		return implode( ' ', $classes );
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

		$defaults = $this->defaults[ $node['type'] ] ?? $renderer->defaultProps();
		$props    = array_merge( $defaults, is_array( $node['props'] ?? null ) ? $node['props'] : array() );

		return self::withHtmlId( $renderer->render( $node, $props, $this->classAttribute( $id, $node ), $children ), $node['htmlId'] ?? null );
	}

	/** The pattern an element ID (General > ID) must match. Mirrors HTML_ID_PATTERN in mutations.ts. */
	const HTML_ID_PATTERN = '/^[A-Za-z][A-Za-z0-9_-]*$/';

	/**
	 * An element's HTML with its ID (General > ID) on the root tag, right after its class, as the
	 * editor canvas places it.
	 *
	 * @param mixed $htmlId
	 */
	private static function withHtmlId( string $html, $htmlId ): string {
		if ( ! is_string( $htmlId ) || ! preg_match( self::HTML_ID_PATTERN, $htmlId ) ) {
			return $html;
		}
		$id = ' id="' . $htmlId . '"';
		if ( preg_match( '/^<[a-zA-Z][a-zA-Z0-9]*\b[^>]*?\sclass="[^"]*"/', $html, $match ) ) {
			return $match[0] . $id . substr( $html, strlen( $match[0] ) );
		}
		return (string) preg_replace( '/^<[a-zA-Z][a-zA-Z0-9]*/', '$0' . $id, $html, 1 );
	}
}
