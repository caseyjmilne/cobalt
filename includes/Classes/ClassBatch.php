<?php

namespace Cobalt\Classes;

use Cobalt\Classes\ClassRepository;
use Cobalt\Classes\ClassUsageIndex;

/**
 * One editor autosave of classes: { created[], updated[], deleted[], force? }.
 *
 * Every item is validated before anything is written: one invalid item and nothing changes.
 * Styles go to the draft (preview) only; names and order are written to the posts directly.
 *
 * - created[i]: { tempId, name, styles? }
 * - updated[i]: { id, name?, styles?, order? }
 * - deleted[i]: class id. A class in use is only deleted with force, which also takes it out of
 *   the documents' usage index (their JSON keeps the id). A published class is only marked
 *   deleted (see ClassRepository::delete): live pages keep it until republished without it.
 * - A created item whose tempId is the id of a class deleted in the editor but still kept (undo
 *   of a delete) brings that class back, under the same id.
 *
 * Names are drafts (Publish makes them live) and must be unique among the classes as they will
 * be after the batch, and must not take another class's published name: renames may swap names,
 * and the name of a deleted, never published class may be reused.
 */
final class ClassBatch {

	/** @var ClassRepository */
	private $classes;

	/** @var ClassUsageIndex */
	private $usage;

	/** @var array<int, array{path: string, message: string}> */
	private $errors = array();

	public function __construct( ClassRepository $classes, ClassUsageIndex $usage ) {
		$this->classes = $classes;
		$this->usage   = $usage;
	}

	/**
	 * @param mixed $request The decoded JSON body.
	 * @return array{errors: array<int, array{path: string, message: string}>}|array{idMap: array<string, int>, classes: array, deleted: int[]}
	 */
	public function apply( $request ): array {
		$plan = $this->validate( $request );
		if ( $this->errors ) {
			return array( 'errors' => $this->errors );
		}
		return $this->write( $plan );
	}

	/**
	 * Checks the whole request and returns what to write (names cleaned, styles sanitized).
	 *
	 * @param mixed $request
	 */
	private function validate( $request ): array {
		$this->errors = array();
		$plan         = array(
			'created' => array(),
			'updated' => array(),
			'deleted' => array(),
		);

		if ( ! is_array( $request ) ) {
			$this->error( '', 'must be an object' );
			return $plan;
		}

		$lists = array();
		foreach ( array( 'created', 'updated', 'deleted' ) as $key ) {
			$lists[ $key ] = $request[ $key ] ?? array();
			if ( ! is_array( $lists[ $key ] ) || ! array_is_list( $lists[ $key ] ) ) {
				$this->error( $key, 'must be an array' );
				$lists[ $key ] = array();
			}
		}
		$force = true === ( $request['force'] ?? false );
		$names = $this->classes->names();

		// Deleted: existing, not also updated, and unused unless forced.
		$updatedIds = array();
		foreach ( $lists['updated'] as $item ) {
			if ( is_array( $item ) && self::isId( $item['id'] ?? null ) ) {
				$updatedIds[] = (int) $item['id'];
			}
		}
		foreach ( $lists['deleted'] as $i => $id ) {
			$path = "deleted[$i]";
			if ( ! self::isId( $id ) || ! isset( $names[ (int) $id ] ) ) {
				$this->error( $path, 'Class not found' );
				continue;
			}
			$id = (int) $id;
			if ( in_array( $id, $updatedIds, true ) ) {
				$this->error( $path, 'A class cannot be both updated and deleted' );
				continue;
			}
			$documents = $this->classes->usage( $id );
			if ( $documents && ! $force ) {
				$this->error( $path, sprintf( 'Class is used by %d document(s); send "force": true to delete it anyway', count( $documents ) ) );
				continue;
			}
			$plan['deleted'][ $id ] = $id;
		}

		// The names after the batch, by id: deleted classes gone, renames applied.
		$final = array_diff_key( $names, $plan['deleted'] );
		$seen  = array();
		foreach ( $lists['updated'] as $i => $item ) {
			$path = "updated[$i]";
			if ( ! is_array( $item ) ) {
				$this->error( $path, 'must be an object' );
				continue;
			}
			if ( ! self::isId( $item['id'] ?? null ) || ! isset( $names[ (int) $item['id'] ] ) ) {
				$this->error( "$path.id", 'Class not found' );
				continue;
			}
			$id = (int) $item['id'];
			if ( isset( $seen[ $id ] ) ) {
				$this->error( "$path.id", 'The same class is updated twice' );
				continue;
			}
			$seen[ $id ] = true;
			$change      = array( 'id' => $id );

			if ( array_key_exists( 'name', $item ) ) {
				$name = $this->checkName( $item['name'], "$path.name" );
				if ( null !== $name ) {
					$change['name'] = $name;
					$final[ $id ]   = $name;
				}
			}
			if ( array_key_exists( 'order', $item ) ) {
				if ( ! is_int( $item['order'] ) || $item['order'] < 0 ) {
					$this->error( "$path.order", 'must be an integer of 0 or more' );
				} else {
					$change['order'] = $item['order'];
				}
			}
			if ( array_key_exists( 'styles', $item ) ) {
				$styles = $this->checkStyles( $item['styles'], "$path.styles" );
				if ( null !== $styles ) {
					$change['styles'] = $styles;
				}
			}
			$plan['updated'][] = $change;
		}

		// Created: unique temp ids; names checked below with everything else.
		$tempIds = array();
		$created = array();
		foreach ( $lists['created'] as $i => $item ) {
			$path = "created[$i]";
			if ( ! is_array( $item ) ) {
				$this->error( $path, 'must be an object' );
				continue;
			}
			$tempId = $item['tempId'] ?? null;
			if ( ! is_string( $tempId ) || '' === $tempId ) {
				$this->error( "$path.tempId", 'must be a non-empty string' );
			} elseif ( isset( $tempIds[ $tempId ] ) ) {
				$this->error( "$path.tempId", 'Duplicate temporary id' );
			}
			$tempIds[ (string) $tempId ] = true;

			$name   = $this->checkName( $item['name'] ?? null, "$path.name" );
			$styles = array_key_exists( 'styles', $item ) ? $this->checkStyles( $item['styles'], "$path.styles" ) : array();
			// Undo of a delete: the editor sends the class again under its old id.
			$restore = is_string( $tempId ) && ctype_digit( $tempId ) && $this->classes->isDeleted( (int) $tempId ) ? (int) $tempId : null;
			$created[ $i ] = array(
				'tempId'    => (string) $tempId,
				'name'      => $name,
				'styles'    => $styles,
				'restoreId' => $restore,
			);
			if ( null !== $restore && null !== $name ) {
				$final[ $restore ] = $name;
			}
		}

		// Uniqueness of the draft names, and no other class's published name (still live).
		$published = $this->classes->publishedNames();
		$takenByPublished = static function ( string $name, ?int $ownId ) use ( $published ): bool {
			foreach ( $published as $id => $publishedName ) {
				if ( $publishedName === $name && $id !== $ownId ) {
					return true;
				}
			}
			return false;
		};
		foreach ( $plan['updated'] as $i => $change ) {
			if ( isset( $change['name'] ) && ( count( array_keys( $final, $change['name'], true ) ) > 1 || $takenByPublished( $change['name'], $change['id'] ) ) ) {
				$this->error( "updated[$i].name", 'Name already exists' );
			}
		}
		$taken = array();
		foreach ( $final as $id => $name ) {
			$taken[ $name ][] = $id;
		}
		foreach ( $created as $i => $item ) {
			if ( null === $item['name'] ) {
				continue;
			}
			$others = array_diff( $taken[ $item['name'] ] ?? array(), array( $item['restoreId'] ) );
			if ( $others || $takenByPublished( $item['name'], $item['restoreId'] ) ) {
				$this->error( "created[$i].name", 'Name already exists' );
			}
			if ( null === $item['restoreId'] ) {
				$taken[ $item['name'] ][] = "created $i";
			}
		}
		$plan['created'] = array_values( $created );

		return $plan;
	}

	private function write( array $plan ): array {
		foreach ( $plan['deleted'] as $id ) {
			$this->usage->forgetClass( $id );
			$this->classes->delete( $id );
		}

		$updatedIds = array();
		foreach ( $plan['updated'] as $change ) {
			$id = $change['id'];
			if ( isset( $change['name'] ) ) {
				$this->classes->setName( $id, $change['name'] );
			}
			if ( isset( $change['order'] ) ) {
				$this->classes->setOrder( $id, $change['order'] );
			}
			if ( isset( $change['styles'] ) ) {
				$this->classes->writePreview( $id, $change['styles'] );
			}
			$updatedIds[] = $id;
		}

		$idMap = array();
		foreach ( $plan['created'] as $item ) {
			if ( null !== $item['restoreId'] ) {
				$id = $item['restoreId'];
				$this->classes->restore( $id );
				$this->classes->setName( $id, $item['name'] );
			} else {
				$id = $this->classes->create( $item['name'] );
			}
			$this->classes->writePreview( $id, $item['styles'] );
			$idMap[ $item['tempId'] ] = $id;
		}

		return array(
			'idMap'   => $idMap,
			'classes' => $this->classes->findMany( array_merge( array_values( $idMap ), $updatedIds ) ),
			'deleted' => array_values( $plan['deleted'] ),
		);
	}

	/**
	 * @param mixed $name
	 */
	private function checkName( $name, string $path ): ?string {
		if ( ! is_string( $name ) ) {
			$this->error( $path, 'must be a string' );
			return null;
		}
		$name  = ClassRepository::cleanName( $name );
		$error = ClassRepository::nameError( $name );
		if ( null !== $error ) {
			$this->error( $path, $error );
			return null;
		}
		return $name;
	}

	/**
	 * @param mixed $styles
	 */
	private function checkStyles( $styles, string $path ): ?array {
		$errors = $this->classes->checkStyles( $styles, $path );
		if ( $errors ) {
			array_push( $this->errors, ...$errors );
			return null;
		}
		return $this->classes->sanitizeStyles( $styles );
	}

	/**
	 * @param mixed $value
	 */
	private static function isId( $value ): bool {
		return is_int( $value ) && $value > 0;
	}

	private function error( string $path, string $message ): void {
		$this->errors[] = array(
			'path'    => $path,
			'message' => $message,
		);
	}
}
