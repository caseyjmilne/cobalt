<?php

namespace Cobalt\Document;

use Cobalt\Document\StyleProperties;
use Cobalt\Elements\ElementRegistry;
use stdClass;

/**
 * Cleans a document before it is saved, and shapes it for JSON encoding.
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

			if ( isset( $node['styles'] ) && is_array( $node['styles'] ) ) {
				$node['styles'] = $this->normalizeStyles( (string) $id, $node['styles'] );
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

	/**
	 * Returns a copy where every position the spec defines as an object is a stdClass,
	 * so empty objects encode as {} rather than [].
	 *
	 * @return array|object
	 */
	public function forJson( array $document ) {
		if ( ! isset( $document['nodes'] ) || ! is_array( $document['nodes'] ) ) {
			return $document;
		}

		$nodes = new stdClass();
		foreach ( $document['nodes'] as $id => $node ) {
			$nodes->{$id} = is_array( $node ) ? $this->nodeForJson( $node ) : $node;
		}
		$document['nodes'] = $nodes;

		return $document;
	}

	public function isSafeStyleValue( $value ): bool {
		if ( ! is_string( $value ) ) {
			return false;
		}

		if ( preg_match( '/[;{}<]/', $value ) || false !== stripos( $value, 'expression(' ) ) {
			return false;
		}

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

	private function normalizeStyles( string $id, array $styles ): array {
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

	private function filterStyleValues( string $id, string $bucket, array $values ): array {
		foreach ( $values as $property => $value ) {
			if ( ! in_array( (string) $property, StyleProperties::ALLOWED, true ) ) {
				unset( $values[ $property ] );
				$this->warnings[] = sprintf( 'Dropped style "%s" on node %s (%s): not on the allowlist.', $property, $id, $bucket );
			} elseif ( ! $this->isSafeStyleValue( $value ) ) {
				unset( $values[ $property ] );
				$this->warnings[] = sprintf( 'Dropped style "%s" on node %s (%s): unsafe value.', $property, $id, $bucket );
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

	private function nodeForJson( array $node ): array {
		foreach ( array( 'props', 'flags' ) as $key ) {
			if ( isset( $node[ $key ] ) && is_array( $node[ $key ] ) ) {
				$node[ $key ] = (object) $node[ $key ];
			}
		}

		foreach ( array( 'layout', 'frame' ) as $key ) {
			if ( isset( $node[ $key ] ) && is_array( $node[ $key ] ) ) {
				$node[ $key ] = $this->responsiveForJson( $node[ $key ] );
			}
		}

		if ( isset( $node['styles'] ) && is_array( $node['styles'] ) ) {
			$styles = $node['styles'];
			if ( isset( $styles['states'] ) && is_array( $styles['states'] ) ) {
				foreach ( $styles['states'] as $state => $stateStyles ) {
					if ( is_array( $stateStyles ) ) {
						$styles['states'][ $state ] = $this->responsiveForJson( $stateStyles );
					}
				}
				$styles['states'] = (object) $styles['states'];
			}
			$node['styles'] = $this->responsiveForJson( $styles );
		}

		if ( isset( $node['bindings'] ) && is_array( $node['bindings'] ) ) {
			$bindings = array();
			foreach ( $node['bindings'] as $prop => $binding ) {
				$bindings[ $prop ] = is_array( $binding ) ? (object) $binding : $binding;
			}
			$node['bindings'] = (object) $bindings;
		}

		return $node;
	}

	private function responsiveForJson( array $buckets ): stdClass {
		foreach ( $buckets as $bucket => $values ) {
			if ( is_array( $values ) ) {
				$buckets[ $bucket ] = (object) $values;
			}
		}

		return (object) $buckets;
	}
}
