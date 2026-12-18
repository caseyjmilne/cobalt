<?php

namespace Cobalt\Document;

use RuntimeException;

/**
 * Brings stored documents up to the current schema version (spec §8).
 *
 * Each migration is pure: array in, array out. Register a new one as
 * `<from version> => callable` in defaultMigrations() when bumping CURRENT_VERSION,
 * e.g. `1 => array( self::class, 'migrate_1_to_2' )`.
 */
class DocumentMigrator {

	const CURRENT_VERSION = 1;

	/** @var array<int, callable> */
	private $migrations;

	/** @var int */
	private $currentVersion;

	public function __construct( ?array $migrations = null, int $currentVersion = self::CURRENT_VERSION ) {
		$this->migrations     = $migrations ?? self::defaultMigrations();
		$this->currentVersion = $currentVersion;
	}

	/**
	 * @return array<int, callable>
	 */
	public static function defaultMigrations(): array {
		return array();
	}

	public function needsMigration( array $document ): bool {
		return $this->versionOf( $document ) < $this->currentVersion;
	}

	/**
	 * Runs every migration between the document's version and the current one.
	 * Documents from a newer version are returned unchanged; the validator reports them.
	 *
	 * @throws RuntimeException When a migration step is missing.
	 */
	public function migrate( array $document ): array {
		$version = $this->versionOf( $document );

		while ( $version < $this->currentVersion ) {
			if ( ! isset( $this->migrations[ $version ] ) ) {
				throw new RuntimeException( sprintf( 'No document migration from schema version %d.', $version ) );
			}

			$document                  = call_user_func( $this->migrations[ $version ], $document );
			$version                  += 1;
			$document['schemaVersion'] = $version;
		}

		return self::addDefaults( $document );
	}

	/**
	 * Additive changes that need no version bump: keys added to the format later get their
	 * default on load. Pure; only fills keys that are missing.
	 *
	 * - classes (global class ids): []
	 */
	public static function addDefaults( array $document ): array {
		if ( ! isset( $document['nodes'] ) || ! is_array( $document['nodes'] ) ) {
			return $document;
		}
		foreach ( $document['nodes'] as $id => $node ) {
			if ( is_array( $node ) && ! array_key_exists( 'classes', $node ) ) {
				$document['nodes'][ $id ]['classes'] = array();
			}
		}
		return $document;
	}

	private function versionOf( array $document ): int {
		return isset( $document['schemaVersion'] ) && is_int( $document['schemaVersion'] )
			? $document['schemaVersion']
			: 1;
	}
}
