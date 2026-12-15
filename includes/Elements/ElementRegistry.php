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
	 * Prop names declared in the element's props schema.
	 *
	 * @return string[]
	 */
	public function propNames( string $type ): array;
}
