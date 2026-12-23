<?php

namespace Cobalt\Render\Elements;

use Cobalt\Elements\ElementManifest;
use Cobalt\Elements\ElementTemplate;
use Cobalt\Render\ElementRenderer;

/** Renders an element from its element.json template (see ElementTemplate). */
final class TemplateRenderer implements ElementRenderer {

	/** @var ElementManifest */
	private $manifest;

	public function __construct( ElementManifest $manifest ) {
		$this->manifest = $manifest;
	}

	public function defaultProps(): array {
		return $this->manifest->defaultProps();
	}

	public function render( array $node, array $props, string $class, string $children ): string {
		$data = $this->manifest->toArray();
		return ElementTemplate::render( $data['template'], $props, $data['props'], $class, $children, 'co-' . $node['id'], is_array( $node['link'] ?? null ) ? $node['link'] : null, (string) $this->manifest->linkMode() );
	}
}
