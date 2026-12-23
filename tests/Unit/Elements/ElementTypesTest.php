<?php

namespace Cobalt\Tests\Unit\Elements;

use Cobalt\Document\DocumentNormalizer;
use Cobalt\Document\DocumentValidator;
use Cobalt\Elements\ElementManifest;
use Cobalt\Elements\ElementTypes;
use Cobalt\Render\CssCompiler;
use Cobalt\Render\DocumentRenderer;
use Cobalt\Tests\Support\TestElements;
use InvalidArgumentException;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\TestCase;

class ElementTypesTest extends TestCase {

	protected function setUp(): void {
		ElementTypes::resetSite();
		$GLOBALS['cobalt_test_doing_it_wrong'] = array();
	}

	protected function tearDown(): void {
		ElementTypes::resetSite();
	}

	/** A third-party button, as a plugin would ship it. */
	private static function button( array $overrides = array() ): array {
		return array_replace_recursive(
			array(
				'name'     => 'acme/button',
				'title'    => 'Button',
				'icon'     => '<svg viewBox="0 0 16 16"><rect width="16" height="8"/></svg>',
				'props'    => array(
					'text' => array( 'type' => 'string', 'label' => 'Text', 'default' => 'Click me' ),
					'url'  => array( 'type' => 'url', 'label' => 'Link', 'default' => '' ),
					'size' => array( 'type' => 'enum', 'enum' => array( 'sm', 'lg' ), 'default' => 'sm' ),
				),
				'children' => array( 'allowed' => array() ),
				'styles'   => array( 'typography' => true, 'spacing' => true ),
			),
			$overrides
		);
	}

	private static function buttonRenderer(): callable {
		return static function ( array $node, array $props, string $class, string $children ): string {
			return '<a class="' . htmlspecialchars( $class ) . '" href="' . htmlspecialchars( $props['url'] ) . '">' . htmlspecialchars( $props['text'] ) . '</a>';
		};
	}

	public function testTheBuiltInElementsComeFromTheirManifests(): void {
		$types = ElementTypes::builtIn();

		$this->assertSame( array( 'root', 'box', 'flex', 'text' ), array_keys( $types->manifests() ) );
		$this->assertSame( array( 'tag', 'content' ), $types->propNames( 'text' ) );
		$this->assertSame( array(), $types->allowedChildren( 'text' ) );
		$this->assertNull( $types->allowedChildren( 'box' ) );
		$this->assertSame( array( 'tag' => 'p', 'content' => 'Text' ), $types->manifest( 'text' )->defaultProps() );
		$this->assertFalse( $types->has( 'video' ) );
	}

	public function testEveryShippedManifestIsValid(): void {
		foreach ( glob( dirname( __DIR__, 3 ) . '/elements/*/element.json' ) as $path ) {
			$this->assertSame( array(), ElementManifest::errors( json_decode( file_get_contents( $path ), true ) ), $path );
		}
	}

	public function testPropOptionsForTheContentTabAreAccepted(): void {
		$manifest = self::button(
			array(
				'props' => array(
					'text' => array( 'placeholder' => 'Label', 'presets' => array( array( 'value' => 'Buy', 'label' => 'Buy' ), array( 'value' => 'More' ) ) ),
					'url'  => array( 'when' => array( 'prop' => 'size', 'is' => array( 'sm', 'lg' ) ), 'control' => 'acme/link-picker' ),
				),
			)
		);

		$this->assertSame( array(), ElementManifest::errors( $manifest ) );
	}

	public function testDefaultsAreFilledIn(): void {
		$manifest = ElementManifest::fromArray( array( 'name' => 'acme/plain', 'title' => 'Plain', 'props' => array() ) )->toArray();

		$this->assertSame( 'box', $manifest['icon'] );
		$this->assertSame( 'basic', $manifest['category'] );
		$this->assertSame( 1, $manifest['version'] );
		$this->assertTrue( $manifest['inserter'] );
		$this->assertSame( array( 'allowed' => array(), 'parent' => null, 'max' => null ), $manifest['children'], 'No children unless allowed, anywhere' );
		$this->assertSame( array(), $manifest['styles'] );
	}

	/**
	 * @return array<string, array{array, string}>
	 */
	public static function invalidManifests(): array {
		return array(
			'no name'              => array( array( 'name' => null ), 'name:' ),
			'uppercase name'       => array( array( 'name' => 'Acme/Button' ), 'name:' ),
			'empty title'          => array( array( 'title' => ' ' ), 'title:' ),
			'unknown key'          => array( array( 'color' => 'red' ), 'color: unknown key' ),
			'unknown prop type'    => array( array( 'props' => array( 'text' => array( 'type' => 'html' ) ) ), 'props.text.type:' ),
			'bad prop name'        => array( array( 'props' => array( 'my-text' => array( 'type' => 'string' ) ) ), 'props.my-text:' ),
			'enum without values'  => array( array( 'props' => array( 'tone' => array( 'type' => 'enum', 'enum' => array() ) ) ), 'props.tone.enum:' ),
			'default not in enum'  => array( array( 'props' => array( 'size' => array( 'default' => 'xl' ) ) ), 'props.size.default: must be one of the enum values' ),
			'default of wrong type' => array( array( 'props' => array( 'text' => array( 'default' => 3 ) ) ), 'props.text.default:' ),
			'unknown control'      => array( array( 'props' => array( 'text' => array( 'control' => 'slider' ) ) ), 'props.text.control:' ),
			'children not a list'  => array( array( 'children' => array( 'allowed' => 'text' ) ), 'children.allowed:' ),
			'bad part name'        => array( array( 'parts' => array( 'Icon' => array( 'title' => 'Icon', 'styles' => 'text' ) ) ), 'parts.Icon: a part name' ),
			'part without styles'  => array( array( 'parts' => array( 'icon' => array( 'title' => 'Icon' ) ) ), 'parts.icon.styles: required' ),
			'part bad styles'      => array( array( 'parts' => array( 'icon' => array( 'title' => 'Icon', 'styles' => array( 'shadow' => true ) ) ) ), 'parts.icon.styles.shadow: unknown style feature' ),
			'template part unknown' => array( array( 'template' => array( 'tag' => 'a', 'children' => array( array( 'tag' => 'span', 'part' => 'icon' ) ) ) ), 'template.children[0].part: must name a part' ),
			'template root part'   => array( array( 'parts' => array( 'icon' => array( 'title' => 'Icon', 'styles' => 'text' ) ), 'template' => array( 'tag' => 'a', 'part' => 'icon' ) ), 'template.part: the root is the element itself' ),
			'layout mode'          => array( array( 'children' => array( 'allowed' => null ), 'layout' => array( 'mode' => 'grid' ) ), 'layout.mode: must be one of flex' ),
			'layout no children'   => array( array( 'layout' => array( 'mode' => 'flex' ) ), 'layout: the element takes no children' ),
			'layout direction'     => array( array( 'children' => array( 'allowed' => null ), 'layout' => array( 'mode' => 'flex', 'default' => array( 'direction' => 'diagonal' ) ) ), 'layout.default.direction:' ),
			'layout setting'       => array( array( 'children' => array( 'allowed' => null ), 'layout' => array( 'mode' => 'flex', 'default' => array( 'order' => 1 ) ) ), 'layout.default.order: not a flex setting' ),
			'negative position'    => array( array( 'position' => -1 ), 'position: must be an integer of 0 or more' ),
			'position not a number' => array( array( 'position' => '10' ), 'position:' ),
			'unknown children key' => array( array( 'children' => array( 'min' => 1 ) ), 'children.min: unknown key' ),
			'empty parent list'    => array( array( 'children' => array( 'parent' => array() ) ), 'children.parent:' ),
			'max below one'        => array( array( 'children' => array( 'allowed' => null, 'max' => 0 ) ), 'children.max: must be' ),
			'max without children' => array( array( 'children' => array( 'max' => 2 ) ), 'children.max: the element takes no children' ),
			'unknown style group'  => array( array( 'styles' => array( 'shadow' => true ) ), 'styles.shadow: unknown style feature' ),
			'bare plugin control'  => array( array( 'props' => array( 'text' => array( 'control' => 'iconpicker' ) ) ), 'props.text.control:' ),
			'placeholder type'     => array( array( 'props' => array( 'text' => array( 'placeholder' => 3 ) ) ), 'props.text.placeholder:' ),
			'preset value type'    => array( array( 'props' => array( 'size' => array( 'presets' => array( array( 'value' => 3 ) ) ) ) ), 'props.size.presets[0]:' ),
			'presets not a list'   => array( array( 'props' => array( 'size' => array( 'presets' => array( 'value' => 'sm' ) ) ) ), 'props.size.presets' ),
			'when unknown prop'    => array( array( 'props' => array( 'url' => array( 'when' => array( 'prop' => 'kind', 'is' => 'a' ) ) ) ), 'props.url.when:' ),
			'when on itself'       => array( array( 'props' => array( 'url' => array( 'when' => array( 'prop' => 'url', 'is' => 'a' ) ) ) ), 'props.url.when:' ),
		);
	}

	#[DataProvider( 'invalidManifests' )]
	public function testInvalidManifestsAreRefusedWithTheReason( array $overrides, string $error ): void {
		$manifest = self::button( $overrides );
		if ( array_key_exists( 'name', $overrides ) && null === $overrides['name'] ) {
			unset( $manifest['name'] );
		}

		try {
			ElementManifest::fromArray( $manifest );
			$this->fail( 'Expected the manifest to be refused' );
		} catch ( InvalidArgumentException $exception ) {
			$this->assertStringContainsString( $error, $exception->getMessage() );
		}
	}

	public function testAPluginElementIsUsedByTheValidatorAndTheRenderer(): void {
		$types = ElementTypes::builtIn();
		$types->register( ElementManifest::fromArray( self::button() ), self::buttonRenderer() );

		$document = TestElements::fixture( 'minimal' );
		$document['nodes']['n_hero01']['children'][] = 'n_button1';
		$document['nodes']['n_button1']              = array(
			'id'       => 'n_button1',
			'type'     => 'acme/button',
			'parent'   => 'n_hero01',
			'children' => array(),
			'classes'  => array(),
			'props'    => array( 'url' => 'https://example.test/', 'unknown' => 'x' ),
			'styles'   => array(),
			'bindings' => array(),
			'flags'    => array( 'hidden' => false, 'locked' => false ),
		);

		$normalized = ( new DocumentNormalizer( $types ) )->normalize( $document );
		$this->assertSame( array( 'url' => 'https://example.test/' ), $normalized['nodes']['n_button1']['props'], 'Props the manifest does not declare are dropped' );
		$this->assertSame( array(), ( new DocumentValidator( $types ) )->validate( $normalized ) );

		// Rendered with the manifest's defaults under the node's props.
		$this->assertStringContainsString(
			'<a class="co-n_button1" href="https://example.test/">Click me</a>',
			DocumentRenderer::forTypes( $types )->render( $normalized )
		);
	}

	public function testChildRulesComeFromTheManifest(): void {
		$types = ElementTypes::builtIn();
		$types->register( ElementManifest::fromArray( self::button() ), self::buttonRenderer() );
		$document = TestElements::fixture( 'minimal' );
		$document['nodes']['n_hero01']['type'] = 'acme/button';

		$this->assertContains( 'nodes.n_hero01.children.0', array_column( ( new DocumentValidator( $types ) )->validate( $document ), 'path' ) );
	}

	public function testParentAndMaxChildRulesComeFromTheManifest(): void {
		$types = ElementTypes::builtIn();
		$types->register( ElementManifest::fromArray( self::button( array( 'children' => array( 'parent' => array( 'acme/bar' ) ) ) ) ), self::buttonRenderer() );
		$types->register( ElementManifest::fromArray( self::button( array( 'name' => 'acme/bar', 'children' => array( 'allowed' => null, 'max' => 1 ) ) ) ), self::buttonRenderer() );
		$node     = static fn( string $id, string $type, string $parent ): array => array(
			'id'       => $id,
			'type'     => $type,
			'parent'   => $parent,
			'children' => array(),
			'classes'  => array(),
			'props'    => array(),
			'styles'   => array(),
			'bindings' => array(),
			'flags'    => array( 'hidden' => false, 'locked' => false ),
		);
		$document = TestElements::fixture( 'minimal' );
		$document['nodes']['n_hero01']['children'][] = 'n_button1';
		$document['nodes']['n_hero01']['children'][] = 'n_bar0001';
		$document['nodes']['n_button1']               = $node( 'n_button1', 'acme/button', 'n_hero01' );
		$document['nodes']['n_bar0001']               = $node( 'n_bar0001', 'acme/bar', 'n_hero01' );
		$document['nodes']['n_bar0001']['children']   = array( 'n_button2', 'n_button3' );
		$document['nodes']['n_button2']               = $node( 'n_button2', 'acme/button', 'n_bar0001' );
		$document['nodes']['n_button3']               = $node( 'n_button3', 'acme/button', 'n_bar0001' );

		$errors = array_column( ( new DocumentValidator( $types ) )->validate( $document ), 'message', 'path' );
		$this->assertSame( '"acme/button" can only be placed inside "acme/bar"', $errors['nodes.n_hero01.children.1'] ?? null );
		$this->assertSame( '"acme/bar" takes at most 1 children', $errors['nodes.n_bar0001.children'] ?? null );
		$this->assertArrayNotHasKey( 'nodes.n_bar0001.children.0', $errors, 'A button inside a bar is fine' );
	}

	public function testPartStylesAreValidatedAndNormalizedAgainstTheManifest(): void {
		$types = ElementTypes::builtIn();
		$types->register(
			ElementManifest::fromArray(
				self::button(
					array(
						'parts'    => array( 'icon' => array( 'title' => 'Icon', 'styles' => array( 'typography' => array( 'color' ) ) ) ),
						'template' => array( 'tag' => 'a', 'children' => array( array( 'tag' => 'span', 'part' => 'icon', 'children' => array( '→' ) ), '{{text}}' ) ),
					)
				)
			)
		);
		$this->assertSame( array( 'icon' => array( 'color' ) ), $types->parts( 'acme/button' ) );

		$document = TestElements::fixture( 'minimal' );
		$document['nodes']['n_hero01']['children'][] = 'n_button1';
		$document['nodes']['n_button1']              = array(
			'id'       => 'n_button1',
			'type'     => 'acme/button',
			'parent'   => 'n_hero01',
			'children' => array(),
			'classes'  => array(),
			'props'    => array(),
			'styles'   => array(
				'parts' => array(
					'icon'  => array(
						'base'   => array( 'color' => 'red', 'width' => '10px' ),
						'states' => array( 'hover' => array( 'base' => array( 'color' => 'blue' ) ) ),
					),
					'badge' => array( 'base' => array( 'color' => 'red' ) ),
				),
			),
			'bindings' => array(),
			'flags'    => array( 'hidden' => false, 'locked' => false ),
		);

		$errors = array_column( ( new DocumentValidator( $types ) )->validate( $document ), 'message', 'path' );
		$this->assertSame( array( 'nodes.n_button1.styles.parts.badge' => 'not a part of "acme/button"' ), $errors );

		$normalized = ( new DocumentNormalizer( $types ) )->normalize( $document );
		$this->assertSame(
			array(
				'icon' => array(
					'base'   => array( 'color' => 'red' ),
					'states' => array( 'hover' => array( 'base' => array( 'color' => 'blue' ) ) ),
				),
			),
			$normalized['nodes']['n_button1']['styles']['parts'],
			'Undeclared parts and styles the part does not support are dropped'
		);
		$this->assertStringContainsString( '<a class="co-n_button1"><span class="co-n_button1__icon">→</span>Click me</a>', DocumentRenderer::forTypes( $types )->render( $normalized ) );
	}

	public function testAFlexboxIsAlwaysFlex(): void {
		$types = ElementTypes::builtIn();
		$this->assertSame( 'flex', $types->layoutMode( 'flex' ) );
		$this->assertNull( $types->layoutMode( 'box' ) );

		$document = TestElements::fixture( 'minimal' );
		$document['nodes']['n_hero01']['type']   = 'flex';
		$document['nodes']['n_hero01']['layout'] = array(
			'base'   => array( 'mode' => 'flow', 'direction' => 'row' ),
			'mobile' => array( 'mode' => 'grid', 'direction' => 'column' ),
		);
		$normalized = ( new DocumentNormalizer( $types ) )->normalize( $document );

		$this->assertSame(
			array(
				'base'   => array( 'mode' => 'flex', 'direction' => 'row' ),
				'mobile' => array( 'direction' => 'column' ),
			),
			$normalized['nodes']['n_hero01']['layout']
		);
		$this->assertStringContainsString( "flex-direction: column;", ( new CssCompiler() )->compile( $normalized ) );

		// Separate column and row gaps, after gap so they win over it (as src/renderer/generateCss.ts).
		$normalized['nodes']['n_hero01']['layout']['base'] += array( 'gap' => '16px', 'columnGap' => '24px', 'rowGap' => '8px' );
		$this->assertStringContainsString( "gap: 16px;\n  column-gap: 24px;\n  row-gap: 8px;", ( new CssCompiler() )->compile( $normalized ) );

		// flex-wrap: a value, or true (older documents) for wrap (as src/renderer/generateCss.ts).
		$normalized['nodes']['n_hero01']['layout']['base']['wrap'] = 'wrap-reverse';
		$this->assertStringContainsString( 'flex-wrap: wrap-reverse;', ( new CssCompiler() )->compile( $normalized ) );
		$normalized['nodes']['n_hero01']['layout']['base']['wrap'] = true;
		$this->assertStringContainsString( 'flex-wrap: wrap;', ( new CssCompiler() )->compile( $normalized ) );
	}

	public function testIdsAndLinksAreValidated(): void {
		$types    = ElementTypes::builtIn();
		$document = TestElements::fixture( 'minimal' );
		$document['nodes']['n_hero01']['htmlId'] = 'same';
		$document['nodes']['n_title1']['htmlId'] = 'same';
		$document['nodes']['n_hero01']['link']   = array( 'url' => '/a' );
		$document['nodes']['n_title1']['link']   = array( 'url' => 'javascript:alert(1)' );
		$document['nodes']['root']['link']       = array( 'url' => '/root' );

		$errors = array_column( ( new DocumentValidator( $types ) )->validate( $document ), 'message', 'path' );
		$this->assertSame( '"same" is already the ID of n_hero01', $errors['nodes.n_title1.htmlId'] ?? null );
		$this->assertSame( '"root" has no link', $errors['nodes.root.link'] ?? null );
		$this->assertStringStartsWith( 'must be a relative', $errors['nodes.n_title1.link.url'] ?? '' );

		$document['nodes']['n_title1']['link'] = array( 'url' => '/b' );
		$errors = array_column( ( new DocumentValidator( $types ) )->validate( $document ), 'message', 'path' );
		$this->assertSame( 'is inside another link', $errors['nodes.n_title1.link'] ?? null );
	}

	public function testALinkedBoxIsTheLinkAndALinkedTextWrapsItsText(): void {
		$document = TestElements::fixture( 'minimal' );
		$document['nodes']['n_hero01']['link']   = array( 'url' => '/about', 'newTab' => true );
		$document['nodes']['n_hero01']['htmlId'] = 'hero';
		$html = DocumentRenderer::forTypes( ElementTypes::builtIn() )->render( $document );
		$this->assertStringContainsString( '<a class="co-n_hero01" id="hero" href="/about" target="_blank" rel="noopener"><h1 class="co-n_title1">Welcome</h1></a>', $html );
		// An <a> is inline: the linked box stays a block (as src/renderer/generateCss.ts).
		// Freeform here (block) on desktop and tablet; flex on mobile.
		$this->assertStringContainsString( "@media (min-width: 768px) {\n  .co-n_hero01.co-n_hero01 {\n    position: relative;\n    display: block;", ( new CssCompiler() )->compile( $document ) );
	}

	public function testBuiltInsAreFoundByFolderInPositionOrder(): void {
		$this->assertSame( array( 'root', 'box', 'flex', 'text' ), ElementTypes::builtInNames() );
		$this->assertSame( array( 0, 10, 15, 20 ), array_map( static fn( $manifest ) => $manifest->position(), array_values( ElementTypes::builtIn()->manifests() ) ) );
	}

	public function testElementsWithoutAPositionComeAfterThoseWithOne(): void {
		$manifests = array(
			ElementManifest::fromArray( self::button( array( 'name' => 'acme/z' ) ) ),
			ElementManifest::fromArray( self::button( array( 'name' => 'acme/b', 'position' => 15 ) ) ),
			ElementManifest::fromArray( self::button( array( 'name' => 'acme/a' ) ) ),
			ElementManifest::fromArray( self::button( array( 'name' => 'acme/c', 'position' => 5 ) ) ),
		);
		usort( $manifests, array( ElementManifest::class, 'compareByPosition' ) );
		$this->assertSame( array( 'acme/c', 'acme/b', 'acme/a', 'acme/z' ), array_map( static fn( $manifest ) => $manifest->name(), $manifests ) );
	}

	public function testPluginElementsMustBeNamespaced(): void {
		$this->expectException( InvalidArgumentException::class );
		ElementTypes::builtIn()->register( ElementManifest::fromArray( self::button( array( 'name' => 'button' ) ) ) );
	}

	public function testATypeIsRegisteredOnce(): void {
		$types = ElementTypes::builtIn();
		$types->register( ElementManifest::fromArray( self::button() ) );

		$this->expectException( InvalidArgumentException::class );
		$types->register( ElementManifest::fromArray( self::button() ) );
	}

	public function testAnElementWithoutARendererRendersNothing(): void {
		$types = ElementTypes::builtIn();
		$types->register( ElementManifest::fromArray( self::button() ) );
		$document                                  = TestElements::fixture( 'minimal' );
		$document['nodes']['n_title1']['type']     = 'acme/button';

		$this->assertSame( '<div class="co-root"><section class="co-n_hero01"></section></div>', DocumentRenderer::forTypes( $types )->render( $document ) );
	}

	public function testCobaltRegisterElementAddsToTheSiteRegistry(): void {
		$this->assertTrue( cobalt_register_element( self::button(), self::buttonRenderer() ) );

		$this->assertTrue( ElementTypes::site()->has( 'acme/button' ) );
		$this->assertTrue( ElementTypes::site()->has( 'text' ) );
		$this->assertContains( array( 'cobalt_register_elements', array( ElementTypes::site() ) ), $GLOBALS['cobalt_test_actions'] );
	}

	public function testCobaltRegisterElementReportsProblems(): void {
		$this->assertFalse( cobalt_register_element( self::button( array( 'props' => array( 'size' => array( 'default' => 'xl' ) ) ) ) ) );
		$this->assertFalse( cobalt_register_element( '/nowhere/element.json' ) );

		$this->assertCount( 2, $GLOBALS['cobalt_test_doing_it_wrong'] );
		$this->assertStringContainsString( 'props.size.default', $GLOBALS['cobalt_test_doing_it_wrong'][0] );
		$this->assertFalse( ElementTypes::site()->has( 'acme/button' ) );
	}

	public function testCobaltRegisterElementReadsAManifestDirectory(): void {
		$dir = sys_get_temp_dir() . '/cobalt-element-' . getmypid();
		@mkdir( $dir );
		file_put_contents( "$dir/element.json", json_encode( self::button( array( 'name' => 'acme/from-file' ) ) ) );

		$this->assertTrue( cobalt_register_element( $dir ) );
		$this->assertSame( 'Button', ElementTypes::site()->manifest( 'acme/from-file' )->toArray()['title'] );

		unlink( "$dir/element.json" );
		rmdir( $dir );
	}
}
