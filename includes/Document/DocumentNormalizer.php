<?php

namespace Cobalt\Document;

use Cobalt\Render\CssCompiler;
use Cobalt\Document\StyleProperties;
use Cobalt\Elements\ElementRegistry;

/**
 * Cleans a document before it is saved.
 *
 * - Drops props the element's registry schema does not declare (§4.1).
 * - Drops style properties off the shared allowlist and unsafe style values (§7).
 */
class DocumentNormalizer {

	/** @var ElementRegistry */
	private $registry;

	/** @var string|null */
	private $uploadsBaseUrl;

	/** @var string[] */
	private $warnings = array();

	/**
	 * @param string|null $uploadsBaseUrl Base URL that url() values must point into. Defaults to the WordPress uploads URL.
	 */
	public function __construct( ElementRegistry $registry, ?string $uploadsBaseUrl = null ) {
		$this->registry       = $registry;
		$this->uploadsBaseUrl = $uploadsBaseUrl;
	}

	/**
	 * Warnings from the last normalize() call.
	 *
	 * @return string[]
	 */
	public function warnings(): array {
		return $this->warnings;
	}

	public function normalize( array $document ): array {
		$this->warnings = array();

		if ( ! isset( $document['nodes'] ) || ! is_array( $document['nodes'] ) ) {
			return $document;
		}

		foreach ( $document['nodes'] as $id => $node ) {
			if ( ! is_array( $node ) ) {
				continue;
			}

			if ( isset( $node['props'] ) && is_array( $node['props'] ) && isset( $node['type'] ) && is_string( $node['type'] ) && $this->registry->has( $node['type'] ) ) {
				$node['props'] = $this->normalizeProps( (string) $id, $node['type'], $node['props'] );
			}

			$mode = isset( $node['type'] ) && is_string( $node['type'] ) ? $this->registry->layoutMode( $node['type'] ) : null;
			if ( null !== $mode ) {
				$node['layout'] = $this->keepLayoutMode( (string) $id, $mode, $node['layout'] ?? array() );
			}

			if ( isset( $node['styles'] ) && is_array( $node['styles'] ) ) {
				$parts = $node['styles']['parts'] ?? null;
				unset( $node['styles']['parts'] );
				$node['styles'] = $this->normalizeStyles( "node $id", $node['styles'] );
				$supported      = isset( $node['type'] ) && is_string( $node['type'] ) ? $this->registry->styleProperties( $node['type'] ) : null;
				if ( null !== $supported ) {
					$node['styles'] = $this->keepSupported( (string) $id, (string) $node['type'], $node['styles'], $supported );
				}
				if ( is_array( $parts ) && isset( $node['type'] ) && is_string( $node['type'] ) ) {
					$parts = $this->normalizeParts( (string) $id, $node['type'], $parts );
					if ( $parts ) {
						$node['styles']['parts'] = $parts;
					}
				}
			}

			$document['nodes'][ $id ] = $node;
		}

		if ( $this->warnings && defined( 'WP_DEBUG' ) && WP_DEBUG ) {
			foreach ( $this->warnings as $warning ) {
				error_log( '[cobalt] ' . $warning );
			}
		}

		return $document;
	}

	public function isSafeStyleValue( $value ): bool {
		if ( ! is_string( $value ) ) {
			return false;
		}

		if ( preg_match( '/[;{}<]/', $value ) || false !== stripos( $value, 'expression(' ) ) {
			return false;
		}
		return $this->urlsAreAttachments( $value );
	}

	/** Custom CSS (customCss): declarations only (CssCompiler::isSafeCustomCss()), url() only to this site's uploads. */
	public function isSafeCustomCss( $value ): bool {
		return CssCompiler::isSafeCustomCss( $value ) && $this->urlsAreAttachments( $value );
	}

	/** Whether every url() in a value points into this site's uploads. */
	private function urlsAreAttachments( string $value ): bool {
		$urlCount = substr_count( strtolower( $value ), 'url(' );
		if ( 0 === $urlCount ) {
			return true;
		}

		preg_match_all( '/url\(\s*([\'"]?)([^\'")]*)\1\s*\)/i', $value, $matches );
		if ( count( $matches[2] ) !== $urlCount ) {
			return false;
		}

		foreach ( $matches[2] as $url ) {
			if ( ! $this->isAttachmentUrl( $url ) ) {
				return false;
			}
		}

		return true;
	}

	private function normalizeProps( string $id, string $type, array $props ): array {
		$known = $this->registry->propNames( $type );

		foreach ( array_keys( $props ) as $name ) {
			if ( ! in_array( (string) $name, $known, true ) ) {
				unset( $props[ $name ] );
				$this->warnings[] = sprintf( 'Dropped unknown prop "%s" on node %s (%s).', $name, $id, $type );
			}
		}

		return $props;
	}

	/**
	 * Drops style properties off the allowlist and unsafe values from a styles object (base,
	 * breakpoints, states). Shared by node styles and global class styles.
	 *
	 * @param string $owner What the styles belong to, for warnings: "node n_abc123", "class 12".
	 */
	public function normalizeStyles( string $owner, array $styles ): array {
		$id = $owner;
		if ( isset( $styles['parts'] ) ) {
			// Parts are an element's own; nodes' part styles are normalized on their own.
			unset( $styles['parts'] );
			$this->warnings[] = sprintf( 'Dropped part styles of %s: only elements have parts.', $owner );
		}
		foreach ( $styles as $bucket => $values ) {
			if ( 'states' === $bucket ) {
				if ( ! is_array( $values ) ) {
					continue;
				}
				foreach ( $values as $state => $stateStyles ) {
					if ( ! is_array( $stateStyles ) ) {
						continue;
					}
					foreach ( $stateStyles as $stateBucket => $stateValues ) {
						if ( is_array( $stateValues ) ) {
							$styles['states'][ $state ][ $stateBucket ] = $this->filterStyleValues( $id, "states.$state.$stateBucket", $stateValues );
						}
					}
				}
				continue;
			}

			if ( is_array( $values ) ) {
				$styles[ $bucket ] = $this->filterStyleValues( $id, (string) $bucket, $values );
			}
		}

		return $styles;
	}

	/**
	 * The layout of a node whose element always has one mode (e.g. a Flexbox is always flex): the
	 * mode is set on the base and taken off every breakpoint.
	 *
	 * @param mixed $layout
	 */
	private function keepLayoutMode( string $id, string $mode, $layout ): array {
		$layout = is_array( $layout ) ? $layout : array();
		foreach ( $layout as $bucket => $values ) {
			if ( 'base' !== $bucket && is_array( $values ) && isset( $values['mode'] ) ) {
				unset( $layout[ $bucket ]['mode'] );
				$this->warnings[] = sprintf( 'Dropped the layout mode of node %s at %s: it is always %s.', $id, $bucket, $mode );
			}
		}
		$base = isset( $layout['base'] ) && is_array( $layout['base'] ) ? $layout['base'] : array();
		if ( ( $base['mode'] ?? null ) !== $mode ) {
			$this->warnings[] = sprintf( 'Set the layout mode of node %s to %s.', $id, $mode );
		}
		$layout['base'] = array( 'mode' => $mode ) + $base;
		return $layout;
	}

	/**
	 * A node's part styles: parts its type does not declare are dropped, and each part's styles
	 * are filtered as a node's are, to what the part supports.
	 */
	private function normalizeParts( string $id, string $type, array $parts ): array {
		$declared = $this->registry->parts( $type );
		foreach ( $parts as $part => $styles ) {
			if ( ! isset( $declared[ $part ] ) || ! is_array( $styles ) ) {
				unset( $parts[ $part ] );
				$this->warnings[] = sprintf( 'Dropped styles of part "%s" on node %s: %s has no such part.', $part, $id, $type );
				continue;
			}
			unset( $styles['parts'] );
			$parts[ $part ] = $this->keepSupported( "$id ($part)", $type, $this->normalizeStyles( "node $id ($part)", $styles ), $declared[ $part ] );
		}
		return $parts;
	}

	/**
	 * Drops the style properties the node's element type does not support (its manifest's style
	 * features), in every bucket and state.
	 *
	 * @param string[] $supported
	 */
	private function keepSupported( string $id, string $type, array $styles, array $supported ): array {
		$filter = function ( array $values, string $bucket ) use ( $id, $type, $supported ): array {
			foreach ( array_keys( $values ) as $property ) {
				if ( ! in_array( (string) $property, $supported, true ) ) {
					unset( $values[ $property ] );
					$this->warnings[] = sprintf( 'Dropped style "%s" on node %s (%s): %s does not support it.', $property, $id, $bucket, $type );
				}
			}
			return $values;
		};

		foreach ( $styles as $bucket => $values ) {
			if ( 'states' === $bucket && is_array( $values ) ) {
				foreach ( $values as $state => $stateStyles ) {
					foreach ( is_array( $stateStyles ) ? $stateStyles : array() as $stateBucket => $stateValues ) {
						if ( is_array( $stateValues ) ) {
							$styles['states'][ $state ][ $stateBucket ] = $filter( $stateValues, "states.$state.$stateBucket" );
						}
					}
				}
			} elseif ( is_array( $values ) ) {
				$styles[ $bucket ] = $filter( $values, (string) $bucket );
			}
		}
		return $styles;
	}

	private function filterStyleValues( string $id, string $bucket, array $values ): array {
		foreach ( $values as $property => $value ) {
			if ( ! in_array( (string) $property, StyleProperties::ALLOWED, true ) ) {
				unset( $values[ $property ] );
				$this->warnings[] = sprintf( 'Dropped style "%s" on %s (%s): not on the allowlist.', $property, $id, $bucket );
			} elseif ( 'customCss' === (string) $property ? ! $this->isSafeCustomCss( $value ) : ! $this->isSafeStyleValue( $value ) ) {
				unset( $values[ $property ] );
				$this->warnings[] = sprintf( 'Dropped style "%s" on %s (%s): unsafe value.', $property, $id, $bucket );
			}
		}

		return $values;
	}

	private function isAttachmentUrl( string $url ): bool {
		$base = $this->uploadsBaseUrl;
		if ( null === $base && function_exists( 'wp_get_upload_dir' ) ) {
			$uploads = wp_get_upload_dir();
			$base    = isset( $uploads['baseurl'] ) ? (string) $uploads['baseurl'] : '';
		}

		return is_string( $base ) && '' !== $base && 0 === strpos( $url, rtrim( $base, '/' ) . '/' );
	}
}
