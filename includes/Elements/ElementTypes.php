<?php

namespace Cobalt\Elements;

use Cobalt\Elements\ElementManifest;
use Cobalt\Elements\ElementRegistry;
use Cobalt\Render\ElementRenderer;
use Cobalt\Render\Elements\BoxRenderer;
use Cobalt\Render\Elements\CallbackRenderer;
use Cobalt\Render\Elements\RootRenderer;
use Cobalt\Render\Elements\TextRenderer;
use InvalidArgumentException;

/**
 * The registered element types: their manifests (element.json) and their PHP renderers. The
 * document validator and normalizer, the front-end renderer and the editor all read it, so an
 * element type is declared once.
 *
 * Cobalt's own elements (elements/*) are always there. Plugins add theirs on the
 * `cobalt_register_elements` action with cobalt_register_element().
 */
final class ElementTypes implements ElementRegistry {

	/** Cobalt's own elements: directory name => PHP renderer class. */
	const BUILT_IN = array(
		'root' => RootRenderer::class,
		'box'  => BoxRenderer::class,
		'text' => TextRenderer::class,
	);

	/** @var array<string, ElementManifest> */
	private $manifests = array();

	/** @var array<string, ElementRenderer> */
	private $renderers = array();

	/** @var self|null The site's registry, built on first use. */
	private static $site;

	/** @var array<string, ElementManifest> Parsed once per request. */
	private static $builtInManifests;

	/** Cobalt's own elements only. */
	public static function builtIn(): self {
		$types = new self();
		foreach ( self::builtInManifests() as $name => $manifest ) {
			$class = self::BUILT_IN[ $name ];
			$types->add( $manifest, new $class() );
		}
		return $types;
	}

	/**
	 * The site's element types: Cobalt's own, then those plugins register on
	 * `cobalt_register_elements`. Built once per request.
	 */
	public static function site(): self {
		if ( null === self::$site ) {
			if ( function_exists( 'did_action' ) && ! did_action( 'init' ) && function_exists( '_doing_it_wrong' ) ) {
				// Plugins that load later would miss the registration action.
				_doing_it_wrong( __METHOD__, 'Cobalt element types are only complete once WordPress has run init.', '0.1.0' );
			}
			self::$site = self::builtIn();
			/**
			 * Register element types: call cobalt_register_element() here.
			 *
			 * @param ElementTypes $types The registry being built.
			 */
			do_action( 'cobalt_register_elements', self::$site );
		}
		return self::$site;
	}

	/** Tests: forget the site registry. */
	public static function resetSite(): void {
		self::$site = null;
	}

	/** @return array<string, ElementManifest> */
	private static function builtInManifests(): array {
		if ( null === self::$builtInManifests ) {
			self::$builtInManifests = array();
			foreach ( array_keys( self::BUILT_IN ) as $name ) {
				self::$builtInManifests[ $name ] = ElementManifest::fromFile( dirname( __DIR__, 2 ) . '/elements/' . $name );
			}
		}
		return self::$builtInManifests;
	}

	/**
	 * Registers an element type.
	 *
	 * @param ElementManifest           $manifest
	 * @param ElementRenderer|callable  $renderer Renders the element on the front end:
	 *        function ( array $node, array $props, string $class, string $children ): string.
	 *        Without one, the element renders nothing on the front end.
	 * @throws InvalidArgumentException When the type is taken, or a bare (un-namespaced) name is
	 *                                  used by a plugin.
	 */
	public function register( ElementManifest $manifest, $renderer = null ): void {
		$name = $manifest->name();
		if ( false === strpos( $name, '/' ) ) {
			throw new InvalidArgumentException( sprintf( 'Element type "%s" must be namespaced (vendor/name): bare names are reserved for Cobalt.', $name ) );
		}
		$this->add( $manifest, $renderer );
	}

	private function add( ElementManifest $manifest, $renderer ): void {
		$name = $manifest->name();
		if ( isset( $this->manifests[ $name ] ) ) {
			throw new InvalidArgumentException( sprintf( 'Element type "%s" is already registered.', $name ) );
		}
		if ( null !== $renderer && ! $renderer instanceof ElementRenderer ) {
			if ( ! is_callable( $renderer ) ) {
				throw new InvalidArgumentException( sprintf( 'The renderer of "%s" must be an ElementRenderer or a callable.', $name ) );
			}
			$renderer = new CallbackRenderer( $renderer, $manifest->defaultProps() );
		}

		$this->manifests[ $name ] = $manifest;
		if ( $renderer ) {
			$this->renderers[ $name ] = $renderer;
		}
	}

	public function has( string $type ): bool {
		return isset( $this->manifests[ $type ] );
	}

	public function allowedChildren( string $type ): ?array {
		return isset( $this->manifests[ $type ] ) ? $this->manifests[ $type ]->allowedChildren() : array();
	}

	public function propNames( string $type ): array {
		return isset( $this->manifests[ $type ] ) ? $this->manifests[ $type ]->propNames() : array();
	}

	public function styleProperties( string $type ): ?array {
		return isset( $this->manifests[ $type ] ) ? $this->manifests[ $type ]->styleProperties() : null;
	}

	public function manifest( string $type ): ?ElementManifest {
		return $this->manifests[ $type ] ?? null;
	}

	/** @return array<string, ElementManifest> By type, in registration order. */
	public function manifests(): array {
		return $this->manifests;
	}

	/** @return array<string, ElementRenderer> By type. */
	public function renderers(): array {
		return $this->renderers;
	}
}
