<?php

namespace Cobalt\Elements;

/**
 * What the document layer needs to know about element types.
 * The full registry (labels, editor UI, rendering) is a separate task.
 */
interface ElementRegistry {

	/**
	 * Whether the element type is registered.
	 */
	public function has( string $type ): bool;

	/**
	 * Child types this element accepts: null for any type, an empty array for none.
	 *
	 * @return string[]|null
	 */
	public function allowedChildren( string $type ): ?array;

	/**
	 * The types a node of this type may be placed inside: null for anywhere.
	 *
	 * @return string[]|null
	 */
	public function allowedParents( string $type ): ?array;

	/**
	 * The most children a node of this type may have: null for no limit.
	 */
	public function maxChildren( string $type ): ?int;

	/**
	 * The element's parts (inner pieces styled on their own) and the style properties each may
	 * set, by part name.
	 *
	 * @return array<string, string[]>
	 */
	public function parts( string $type ): array;

	/**
	 * The layout mode the element always has (element.json layout.mode, e.g. "flex"), or null.
	 */
	public function layoutMode( string $type ): ?string;

	/**
	 * Where a node's link goes (element.json link): "self", "content", or null for no link.
	 */
	public function linkMode( string $type ): ?string;

	/**
	 * Prop names declared in the element's props schema.
	 *
	 * @return string[]
	 */
	public function propNames( string $type ): array;

	/**
	 * The style properties a node of this type may set on itself (its manifest's style features),
	 * or null for no limit beyond the global allowlist.
	 *
	 * @return string[]|null
	 */
	public function styleProperties( string $type ): ?array;
}
