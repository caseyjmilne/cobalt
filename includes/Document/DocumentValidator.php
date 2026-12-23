<?php

namespace Cobalt\Document;

use Cobalt\Elements\ElementTemplate;
use Cobalt\Render\DocumentRenderer;
use Cobalt\Classes\ClassRepository;
use Cobalt\Document\Document;
use Cobalt\Document\DocumentMigrator;
use Cobalt\Elements\ElementRegistry;

/**
 * Checks a document against the invariants in spec §10.
 *
 * Returns a list of errors, each `array( 'path' => 'nodes.n_abc123.parent', 'message' => '...' )`.
 * It never throws. Checks are ordered so one problem produces one error: a node that already
 * failed a structural check is not reported again as unreachable.
 */
class DocumentValidator {

	/** @var ElementRegistry */
	private $registry;

	/** @var ClassRepository|null */
	private $classes;

	/** @var array<int, array{path: string, message: string}> */
	private $errors = array();

	/** @var array<string, true> Node ids with a structural error. */
	private $flagged = array();

	/**
	 * @param ClassRepository|null $classes Checks that class ids exist. Without it, only their
	 *                                      format is checked.
	 */
	public function __construct( ElementRegistry $registry, ?ClassRepository $classes = null ) {
		$this->registry = $registry;
		$this->classes  = $classes;
	}

	/**
	 * @return array<int, array{path: string, message: string}>
	 */
	public function validate( array $document ): array {
		$this->errors  = array();
		$this->flagged = array();

		$this->validateSchemaVersion( $document );
		$breakpointIds = $this->validateBreakpoints( $document['breakpoints'] ?? null );

		if ( ! isset( $document['nodes'] ) || ! is_array( $document['nodes'] ) || ! $document['nodes'] ) {
			$this->error( 'nodes', 'must be a non-empty object of nodes keyed by id' );
			return $this->errors;
		}

		$nodes  = $this->validateNodeShapes( $document['nodes'] );
		$rootId = $this->validateRoot( $document['rootId'] ?? null, $nodes );

		$this->validateTree( $nodes, $rootId );
		$this->validateTypes( $nodes );
		$this->validateBreakpointRefs( $nodes, $breakpointIds );
		$this->validateBindings( $nodes );
		$this->validateIdsAndLinks( $nodes );
		$this->validateClasses( $nodes, $rootId );

		return $this->errors;
	}

	private function validateSchemaVersion( array $document ): void {
		if ( ! isset( $document['schemaVersion'] ) || ! is_int( $document['schemaVersion'] ) ) {
			$this->error( 'schemaVersion', 'must be an integer' );
		} elseif ( DocumentMigrator::CURRENT_VERSION !== $document['schemaVersion'] ) {
			$this->error( 'schemaVersion', sprintf( 'is %d, expected %d', $document['schemaVersion'], DocumentMigrator::CURRENT_VERSION ) );
		}
	}

	/**
	 * @return string[] Valid breakpoint ids.
	 */
	private function validateBreakpoints( $breakpoints ): array {
		if ( ! is_array( $breakpoints ) || ! $breakpoints || array_keys( $breakpoints ) !== range( 0, count( $breakpoints ) - 1 ) ) {
			$this->error( 'breakpoints', 'must be a non-empty array' );
			return array();
		}

		$ids = array();
		foreach ( $breakpoints as $i => $breakpoint ) {
			$path = "breakpoints.$i";
			if ( ! is_array( $breakpoint ) ) {
				$this->error( $path, 'must be an object' );
				continue;
			}

			$id = $breakpoint['id'] ?? null;
			if ( ! is_string( $id ) || ! preg_match( '/^[a-z][a-z0-9-]*$/', $id ) ) {
				$this->error( "$path.id", 'must be a lowercase slug' );
			} elseif ( in_array( $id, $ids, true ) ) {
				$this->error( "$path.id", sprintf( 'duplicates breakpoint "%s"', $id ) );
			} else {
				$ids[] = $id;
			}

			if ( 0 === $i && 'desktop' !== $id ) {
				$this->error( "$path.id", 'the first breakpoint must be "desktop"' );
			}
			if ( ! isset( $breakpoint['label'] ) || ! is_string( $breakpoint['label'] ) ) {
				$this->error( "$path.label", 'must be a string' );
			}
			if ( ! isset( $breakpoint['width'] ) || ! is_int( $breakpoint['width'] ) || $breakpoint['width'] < 1 ) {
				$this->error( "$path.width", 'must be a positive integer' );
			}

			$maxWidth = array_key_exists( 'maxWidth', $breakpoint ) ? $breakpoint['maxWidth'] : false;
			if ( 0 === $i && null !== $maxWidth ) {
				$this->error( "$path.maxWidth", 'must be null for the base breakpoint' );
			} elseif ( 0 !== $i && ( ! is_int( $maxWidth ) || $maxWidth < 1 ) ) {
				$this->error( "$path.maxWidth", 'must be a positive integer' );
			}
		}

		return $ids;
	}

	/**
	 * @return array<string, array> Nodes with a usable shape, keyed by id.
	 */
	private function validateNodeShapes( array $rawNodes ): array {
		$nodes = array();

		foreach ( $rawNodes as $key => $node ) {
			$key  = (string) $key;
			$path = "nodes.$key";

			if ( ! is_array( $node ) ) {
				$this->error( $path, 'must be an object' );
				continue;
			}

			if ( ! isset( $node['id'] ) || $node['id'] !== $key ) {
				$this->error( "$path.id", sprintf( 'must equal its key "%s"', $key ) );
			} elseif ( ! preg_match( Document::ID_PATTERN, $key ) ) {
				$this->error( "$path.id", 'must be n_ followed by 6-10 characters [a-z0-9]' );
			}

			$valid = true;
			if ( ! isset( $node['type'] ) || ! is_string( $node['type'] ) ) {
				$this->error( "$path.type", 'must be a string' );
				$valid = false;
			}
			if ( ! array_key_exists( 'parent', $node ) || ! ( null === $node['parent'] || is_string( $node['parent'] ) ) ) {
				$this->error( "$path.parent", 'must be a node id or null' );
				$valid = false;
			}
			if ( ! isset( $node['children'] ) || ! is_array( $node['children'] ) || ! $this->isListOfStrings( $node['children'] ) ) {
				$this->error( "$path.children", 'must be an array of node ids' );
				$valid = false;
			}
			foreach ( array( 'props', 'styles', 'bindings', 'flags' ) as $required ) {
				if ( ! isset( $node[ $required ] ) || ! is_array( $node[ $required ] ) ) {
					$this->error( "$path.$required", 'must be an object' );
				}
			}
			if ( ! isset( $node['classes'] ) || ! is_array( $node['classes'] ) || ! array_is_list( $node['classes'] ) ) {
				$this->error( "$path.classes", 'must be an array of class ids' );
			}

			if ( $valid ) {
				$nodes[ $key ] = $node;
			} else {
				$this->flagged[ $key ] = true;
			}
		}

		return $nodes;
	}

	private function validateRoot( $rootId, array $nodes ): ?string {
		if ( ! is_string( $rootId ) || ! isset( $nodes[ $rootId ] ) ) {
			$this->error( 'rootId', 'must reference an existing node' );
			return null;
		}

		if ( 'root' !== $nodes[ $rootId ]['type'] ) {
			$this->error( "nodes.$rootId.type", 'the root node must have type "root"' );
		}
		if ( null !== $nodes[ $rootId ]['parent'] ) {
			$this->error( "nodes.$rootId.parent", 'the root node must have a null parent' );
		}

		return $rootId;
	}

	private function validateTree( array $nodes, ?string $rootId ): void {
		// Where each node is listed as a child: child id => parent ids.
		$listedIn = array();

		foreach ( $nodes as $id => $node ) {
			foreach ( $node['children'] as $i => $childId ) {
				if ( ! isset( $nodes[ $childId ] ) ) {
					$this->error( "nodes.$id.children.$i", sprintf( 'references missing node "%s"', $childId ) );
				} elseif ( $childId === $rootId ) {
					$this->error( "nodes.$id.children.$i", 'cannot list the root node' );
				} else {
					$listedIn[ $childId ][] = $id;
				}
			}
		}

		foreach ( $nodes as $id => $node ) {
			if ( $id === $rootId ) {
				continue;
			}

			$parent  = $node['parent'];
			$parents = $listedIn[ $id ] ?? array();

			if ( count( $parents ) > 1 ) {
				$this->flag( $id, "nodes.$id", sprintf( 'is listed in the children of more than one node (%s)', implode( ', ', $parents ) ) );
			} elseif ( 1 === count( $parents ) && $parent !== $parents[0] ) {
				$this->flag( $id, "nodes.$id.parent", sprintf( 'must be "%s", the node that lists it in children', $parents[0] ) );
			} elseif ( is_string( $parent ) && ! isset( $nodes[ $parent ] ) ) {
				$this->flag( $id, "nodes.$id.parent", sprintf( 'references missing node "%s"', $parent ) );
			} elseif ( is_string( $parent ) && ! $parents ) {
				$this->flag( $id, "nodes.$id", sprintf( 'is not listed in the children of its parent "%s"', $parent ) );
			}
		}

		$this->validateCycles( $nodes, $rootId );

		if ( null === $rootId ) {
			return;
		}

		$reached = $this->reachableFrom( $rootId, $nodes );
		foreach ( array_keys( $nodes ) as $id ) {
			if ( ! isset( $reached[ $id ] ) && ! isset( $this->flagged[ $id ] ) ) {
				$this->flag( $id, "nodes.$id", 'is not reachable from the root' );
			}
		}
	}

	private function validateCycles( array $nodes, ?string $rootId ): void {
		foreach ( $nodes as $id => $node ) {
			if ( $id === $rootId || isset( $this->flagged[ $id ] ) ) {
				continue;
			}

			$seen    = array( $id => true );
			$current = $node['parent'];

			while ( is_string( $current ) && $current !== $rootId && isset( $nodes[ $current ] ) ) {
				if ( $current === $id ) {
					$this->flag( $id, "nodes.$id.parent", 'parent chain forms a cycle' );
					break;
				}
				if ( isset( $seen[ $current ] ) ) {
					break; // A cycle further up that does not include this node; reported on its own members.
				}
				$seen[ $current ] = true;
				$current          = $nodes[ $current ]['parent'];
			}
		}
	}

	/**
	 * @return array<string, true>
	 */
	private function reachableFrom( string $rootId, array $nodes ): array {
		$reached = array( $rootId => true );
		$queue   = array( $rootId );

		while ( $queue ) {
			$id = array_shift( $queue );
			foreach ( $nodes[ $id ]['children'] as $childId ) {
				if ( isset( $nodes[ $childId ] ) && ! isset( $reached[ $childId ] ) ) {
					$reached[ $childId ] = true;
					$queue[]             = $childId;
				}
			}
		}

		return $reached;
	}

	private function validateTypes( array $nodes ): void {
		foreach ( $nodes as $id => $node ) {
			if ( ! $this->registry->has( $node['type'] ) ) {
				$this->error( "nodes.$id.type", sprintf( 'unknown element type "%s"', $node['type'] ) );
			}
		}

		foreach ( $nodes as $id => $node ) {
			if ( ! $this->registry->has( $node['type'] ) ) {
				continue;
			}

			$allowed = $this->registry->allowedChildren( $node['type'] );
			$max     = $this->registry->maxChildren( $node['type'] );
			if ( null !== $max && count( $node['children'] ) > $max ) {
				$this->error( "nodes.$id.children", sprintf( '"%s" takes at most %d children', $node['type'], $max ) );
			}

			foreach ( $node['children'] as $i => $childId ) {
				if ( ! isset( $nodes[ $childId ] ) || ! $this->registry->has( $nodes[ $childId ]['type'] ) ) {
					continue;
				}
				$childType = $nodes[ $childId ]['type'];
				if ( null !== $allowed && ! in_array( $childType, $allowed, true ) ) {
					$this->error( "nodes.$id.children.$i", sprintf( '"%s" is not allowed inside "%s"', $childType, $node['type'] ) );
					continue;
				}
				$parents = $this->registry->allowedParents( $childType );
				if ( null !== $parents && ! in_array( $node['type'], $parents, true ) ) {
					$this->error( "nodes.$id.children.$i", sprintf( '"%s" can only be placed inside "%s"', $childType, implode( '", "', $parents ) ) );
				}
			}
		}
	}

	private function validateBreakpointRefs( array $nodes, array $breakpointIds ): void {
		foreach ( $nodes as $id => $node ) {
			foreach ( array( 'layout', 'frame', 'visibility' ) as $key ) {
				if ( isset( $node[ $key ] ) && is_array( $node[ $key ] ) ) {
					$this->checkBuckets( "nodes.$id.$key", $node[ $key ], $breakpointIds );
				}
			}

			if ( ! isset( $node['styles'] ) || ! is_array( $node['styles'] ) ) {
				continue;
			}

			$styles = $node['styles'];
			if ( isset( $styles['parts'] ) ) {
				$declared = isset( $node['type'] ) && is_string( $node['type'] ) ? $this->registry->parts( $node['type'] ) : array();
				if ( ! is_array( $styles['parts'] ) || ( $styles['parts'] && array_is_list( $styles['parts'] ) ) ) {
					$this->error( "nodes.$id.styles.parts", 'must be an object' );
				} else {
					foreach ( $styles['parts'] as $part => $partStyles ) {
						if ( ! isset( $declared[ $part ] ) ) {
							$this->error( "nodes.$id.styles.parts.$part", sprintf( 'not a part of "%s"', $node['type'] ?? '' ) );
						} elseif ( ! is_array( $partStyles ) ) {
							$this->error( "nodes.$id.styles.parts.$part", 'must be an object' );
						} else {
							// A part has no parts of its own: "parts" in it is an unknown breakpoint.
							$this->checkStyles( "nodes.$id.styles.parts.$part", $partStyles, $breakpointIds );
						}
					}
				}
				unset( $styles['parts'] );
			}

			$this->checkStyles( "nodes.$id.styles", $styles, $breakpointIds );
		}
	}

	/** A styles object's buckets and states (base, breakpoints, states.<state>.<bucket>). */
	private function checkStyles( string $path, array $styles, array $breakpointIds ): void {
		if ( isset( $styles['states'] ) ) {
			if ( ! is_array( $styles['states'] ) ) {
				$this->error( "$path.states", 'must be an object' );
			} else {
				foreach ( $styles['states'] as $state => $stateStyles ) {
					if ( ! in_array( $state, Document::STATES, true ) ) {
						$this->error( "$path.states.$state", sprintf( 'unknown state, expected one of %s', implode( ', ', Document::STATES ) ) );
					} elseif ( is_array( $stateStyles ) ) {
						$this->checkBuckets( "$path.states.$state", $stateStyles, $breakpointIds );
					}
				}
			}
			unset( $styles['states'] );
		}

		$this->checkBuckets( $path, $styles, $breakpointIds );
	}

	private function checkBuckets( string $path, array $buckets, array $breakpointIds ): void {
		foreach ( array_keys( $buckets ) as $bucket ) {
			$bucket = (string) $bucket;
			if ( 'base' !== $bucket && ! in_array( $bucket, $breakpointIds, true ) ) {
				$this->error( "$path.$bucket", sprintf( 'unknown breakpoint "%s"', $bucket ) );
			}
		}
	}

	/**
	 * Element IDs (General > ID): a valid HTML id, unique in the document. Links (General > Link):
	 * on elements that have one, a safe URL, and never inside another link (browsers split nested
	 * <a> elements apart).
	 */
	private function validateIdsAndLinks( array $nodes ): void {
		$seen = array();
		foreach ( $nodes as $id => $node ) {
			if ( ! is_array( $node ) ) {
				continue;
			}
			if ( array_key_exists( 'htmlId', $node ) ) {
				$htmlId = $node['htmlId'];
				if ( ! is_string( $htmlId ) || ! preg_match( DocumentRenderer::HTML_ID_PATTERN, $htmlId ) ) {
					$this->error( "nodes.$id.htmlId", 'must start with a letter, then letters, digits, - or _' );
				} elseif ( isset( $seen[ $htmlId ] ) ) {
					$this->error( "nodes.$id.htmlId", sprintf( '"%s" is already the ID of %s', $htmlId, $seen[ $htmlId ] ) );
				} else {
					$seen[ $htmlId ] = $id;
				}
			}
			if ( ! array_key_exists( 'link', $node ) ) {
				continue;
			}
			$link = $node['link'];
			if ( ! is_array( $link ) || ! is_string( $link['url'] ?? null ) || ( isset( $link['newTab'] ) && ! is_bool( $link['newTab'] ) ) || array_diff( array_keys( $link ), array( 'url', 'newTab' ) ) ) {
				$this->error( "nodes.$id.link", 'must be { url, newTab? }' );
			} elseif ( null === $this->registry->linkMode( (string) ( $node['type'] ?? '' ) ) ) {
				$this->error( "nodes.$id.link", sprintf( '"%s" has no link', $node['type'] ?? '' ) );
			} elseif ( ! ElementTemplate::isSafeUrl( trim( $link['url'] ) ) ) {
				$this->error( "nodes.$id.link.url", 'must be a relative, #, http(s), mailto or tel URL' );
			} else {
				for ( $parent = $node['parent'] ?? null, $guard = 0; is_string( $parent ) && isset( $nodes[ $parent ] ) && $guard < 1000; $parent = $nodes[ $parent ]['parent'] ?? null, $guard++ ) {
					if ( isset( $nodes[ $parent ]['link'] ) ) {
						$this->error( "nodes.$id.link", 'is inside another link' );
						break;
					}
				}
			}
		}
	}

	private function validateBindings( array $nodes ): void {
		foreach ( $nodes as $id => $node ) {
			if ( ! isset( $node['bindings'] ) || ! is_array( $node['bindings'] ) || ! $this->registry->has( $node['type'] ) ) {
				continue;
			}

			$props = $this->registry->propNames( $node['type'] );
			foreach ( $node['bindings'] as $prop => $binding ) {
				$path = "nodes.$id.bindings.$prop";
				if ( ! in_array( (string) $prop, $props, true ) ) {
					$this->error( $path, sprintf( 'binds "%s", which is not a prop of "%s"', $prop, $node['type'] ) );
				} elseif ( ! is_array( $binding ) || ! isset( $binding['source'], $binding['key'], $binding['context'] ) ) {
					$this->error( $path, 'must have source, key and context' );
				}
			}
		}
	}

	/**
	 * Class ids: unique numeric strings, none on the root, and (with a ClassRepository) each an
	 * existing class. All ids are looked up in one findMany() call.
	 */
	private function validateClasses( array $nodes, ?string $rootId ): void {
		$toCheck = array();

		foreach ( $nodes as $id => $node ) {
			if ( ! isset( $node['classes'] ) || ! is_array( $node['classes'] ) || ! array_is_list( $node['classes'] ) ) {
				continue; // Reported with the node's shape.
			}

			$seen = array();
			foreach ( $node['classes'] as $index => $classId ) {
				$path = "nodes.$id.classes[$index]";
				if ( $id === $rootId ) {
					$this->error( $path, 'the root node cannot have classes' );
				} elseif ( ! is_string( $classId ) || ! preg_match( '/^[0-9]+$/', $classId ) ) {
					$this->error( $path, 'must be a class id (a numeric string)' );
				} elseif ( isset( $seen[ $classId ] ) ) {
					$this->error( $path, sprintf( 'class "%s" is listed twice', $classId ) );
				} else {
					$seen[ $classId ]  = true;
					$toCheck[ $path ] = (int) $classId;
				}
			}
		}

		if ( ! $this->classes || ! $toCheck ) {
			return;
		}

		$existing = array_flip( array_column( $this->classes->findMany( array_values( $toCheck ) ), 'id' ) );
		foreach ( $toCheck as $path => $classId ) {
			if ( ! isset( $existing[ $classId ] ) ) {
				$this->error( $path, sprintf( 'unknown class "%d"', $classId ) );
			}
		}
	}

	private function isListOfStrings( array $items ): bool {
		if ( array_keys( $items ) !== range( 0, count( $items ) - 1 ) && $items ) {
			return false;
		}
		foreach ( $items as $item ) {
			if ( ! is_string( $item ) ) {
				return false;
			}
		}
		return true;
	}

	private function flag( string $id, string $path, string $message ): void {
		$this->flagged[ $id ] = true;
		$this->error( $path, $message );
	}

	private function error( string $path, string $message ): void {
		$this->errors[] = array(
			'path'    => $path,
			'message' => $message,
		);
	}
}
