<?php

namespace Cobalt\Document;

use stdClass;

/**
 * Encodes and decodes documents as JSON (spec §1).
 *
 * PHP decodes an empty JSON object to an empty array, which would encode back as []. Positions the
 * spec defines as objects are turned into stdClass before encoding so they stay {}.
 */
final class DocumentJson {

	/**
	 * @return string|false
	 */
	public static function encode( array $document ) {
		return wp_json_encode( self::toJsonShape( $document ), JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE );
	}

	/**
	 * @return array|null Null when the JSON is invalid or not an object.
	 */
	public static function decode( string $json ): ?array {
		$document = json_decode( $json, true );
		return is_array( $document ) ? $document : null;
	}

	/**
	 * Returns a copy where every position the spec defines as an object is a stdClass,
	 * so empty objects encode as {} rather than [].
	 *
	 * @return array|object
	 */
	public static function toJsonShape( array $document ) {
		if ( ! isset( $document['nodes'] ) || ! is_array( $document['nodes'] ) ) {
			return $document;
		}

		$nodes = new stdClass();
		foreach ( $document['nodes'] as $id => $node ) {
			$nodes->{$id} = is_array( $node ) ? self::nodeForJson( $node ) : $node;
		}
		$document['nodes'] = $nodes;

		return $document;
	}

	private static function nodeForJson( array $node ): array {
		foreach ( array( 'props', 'flags' ) as $key ) {
			if ( isset( $node[ $key ] ) && is_array( $node[ $key ] ) ) {
				$node[ $key ] = (object) $node[ $key ];
			}
		}

		foreach ( array( 'layout', 'frame', 'visibility' ) as $key ) {
			if ( isset( $node[ $key ] ) && is_array( $node[ $key ] ) ) {
				$node[ $key ] = self::responsiveForJson( $node[ $key ] );
			}
		}

		if ( isset( $node['styles'] ) && is_array( $node['styles'] ) ) {
			$node['styles'] = self::stylesForJson( $node['styles'] );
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

	/**
	 * A styles object (node or global class) shaped so empty objects encode as {} rather than [].
	 */
	public static function stylesForJson( array $styles ): stdClass {
		if ( isset( $styles['states'] ) && is_array( $styles['states'] ) ) {
			foreach ( $styles['states'] as $state => $stateStyles ) {
				if ( is_array( $stateStyles ) ) {
					$styles['states'][ $state ] = self::responsiveForJson( $stateStyles );
				}
			}
			$styles['states'] = (object) $styles['states'];
		}
		return self::responsiveForJson( $styles );
	}

	private static function responsiveForJson( array $buckets ): stdClass {
		foreach ( $buckets as $bucket => $values ) {
			if ( is_array( $values ) ) {
				$buckets[ $bucket ] = (object) $values;
			}
		}

		return (object) $buckets;
	}
}
