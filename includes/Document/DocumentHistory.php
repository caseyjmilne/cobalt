<?php

namespace Cobalt\Document;

use Cobalt\Document\DocumentJson;

/**
 * The undo history as stored: restore points, each the whole document after one step, and the
 * index of the current point.
 *
 *     array(
 *         'entries' => array( array( 'id' => 3, 'label' => 'Add Text', 'at' => 1734470000000, 'document' => array( ... ) ), ... ),
 *         'index'   => 2,
 *     )
 */
final class DocumentHistory {

	/** Restore points kept; matches MAX_ENTRIES in src/document/history.ts. */
	const MAX_ENTRIES = 10;

	const MAX_LABEL_LENGTH = 200;

	/**
	 * Keeps only well-formed entries whose document passes `$check`, at most MAX_ENTRIES (the most
	 * recent), and an index that points at one of them. Null when nothing usable is left.
	 *
	 * @param mixed    $raw
	 * @param callable $check Takes a document, returns the cleaned document or null when it is invalid.
	 */
	public static function sanitize( $raw, callable $check ): ?array {
		if ( ! is_array( $raw ) || ! isset( $raw['entries'] ) || ! is_array( $raw['entries'] ) ) {
			return null;
		}

		$requested = isset( $raw['index'] ) && is_int( $raw['index'] ) ? $raw['index'] : count( $raw['entries'] ) - 1;
		$entries   = array();
		$index     = null;

		foreach ( array_values( $raw['entries'] ) as $position => $entry ) {
			if ( ! is_array( $entry ) || ! isset( $entry['document'], $entry['label'] ) || ! is_array( $entry['document'] ) || ! is_string( $entry['label'] ) ) {
				continue;
			}

			$document = $check( $entry['document'] );
			if ( null === $document ) {
				continue;
			}

			$entries[] = array(
				'id'       => isset( $entry['id'] ) && is_int( $entry['id'] ) ? $entry['id'] : $position + 1,
				'label'    => mb_substr( $entry['label'], 0, self::MAX_LABEL_LENGTH ),
				'at'       => isset( $entry['at'] ) && ( is_int( $entry['at'] ) || is_float( $entry['at'] ) ) ? (int) $entry['at'] : 0,
				'document' => $document,
			);

			// The current point, or the nearest kept point before it.
			if ( $position <= $requested ) {
				$index = count( $entries ) - 1;
			}
		}

		if ( ! $entries ) {
			return null;
		}

		$index   = $index ?? 0;
		$dropped = max( 0, count( $entries ) - self::MAX_ENTRIES );
		if ( $dropped ) {
			$entries = array_slice( $entries, $dropped );
			$index   = max( 0, $index - $dropped );
		}

		return array(
			'entries' => $entries,
			'index'   => $index,
		);
	}

	/**
	 * The history shaped for JSON: each document's empty objects stay {} (see DocumentJson).
	 */
	/**
	 * Adds a point after the current one (dropping the points that could be redone), as the
	 * editor's history does, keeping at most MAX_ENTRIES.
	 *
	 * @param array|null $history A sanitized history, or null for none.
	 * @param int        $at      Milliseconds since the epoch, like the editor's points.
	 */
	public static function append( ?array $history, array $document, string $label, int $at ): array {
		$all     = $history ? $history['entries'] : array();
		$entries = $history ? array_slice( $all, 0, $history['index'] + 1 ) : array();
		// After every id, dropped redo points included, so an id is never reused.
		$nextId = $all ? max( array_column( $all, 'id' ) ) + 1 : 1;

		$entries[] = array(
			'id'       => $nextId,
			'label'    => mb_substr( $label, 0, self::MAX_LABEL_LENGTH ),
			'at'       => $at,
			'document' => $document,
		);
		$entries = array_slice( $entries, -self::MAX_ENTRIES );

		return array(
			'entries' => $entries,
			'index'   => count( $entries ) - 1,
		);
	}

	public static function toJsonShape( array $history ): array {
		$history['entries'] = array_map(
			function ( array $entry ) {
				$entry['document'] = DocumentJson::toJsonShape( $entry['document'] );
				return $entry;
			},
			$history['entries']
		);
		return $history;
	}

	/**
	 * @return string|false
	 */
	public static function encode( array $history ) {
		return wp_json_encode( self::toJsonShape( $history ), JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE );
	}

	public static function decode( string $json ): ?array {
		$history = json_decode( $json, true );
		return is_array( $history ) && isset( $history['entries'], $history['index'] ) ? $history : null;
	}
}
