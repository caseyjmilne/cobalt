<?php

namespace Cobalt\Tests\Unit\Elements;

use Cobalt\Document\DocumentNormalizer;
use Cobalt\Document\StyleProperties;
use Cobalt\Elements\ElementManifest;
use Cobalt\Elements\ElementTypes;
use Cobalt\Elements\StyleFeatures;
use Cobalt\Tests\Support\TestElements;
use InvalidArgumentException;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\TestCase;

class StyleFeaturesTest extends TestCase {

	public function testEveryAllowedStylePropertyBelongsToExactlyOneFeature(): void {
		$all = array();
		foreach ( StyleFeatures::ids() as $feature ) {
			$all = array_merge( $all, StyleFeatures::resolve( array( $feature => true ) )[ $feature ] );
		}
		sort( $all );
		$allowed = StyleProperties::ALLOWED;
		sort( $allowed );

		$this->assertSame( $allowed, $all );
	}

	public function testAPresetNamesItsFeaturesInTheTabOrder(): void {
		$this->assertSame( array( 'spacing', 'position', 'typography', 'background', 'border', 'effects' ), array_keys( StyleFeatures::resolve( 'text' ) ) );
		$this->assertSame( array( 'spacing', 'size', 'position', 'background', 'border', 'effects' ), array_keys( StyleFeatures::resolve( 'container' ) ) );
		$this->assertSame( array(), StyleFeatures::resolve( 'none' ) );
		$this->assertSame( array(), StyleFeatures::resolve( null ) );
	}

	public function testFeaturesAddToAndRemoveFromAPreset(): void {
		$features = StyleFeatures::resolve( array( 'preset' => 'container', 'border' => false, 'typography' => true ) );

		$this->assertSame( array( 'spacing', 'size', 'position', 'typography', 'background', 'effects' ), array_keys( $features ) );
	}

	public function testAListNarrowsAFeatureAndShorthandsCoverTheirLonghands(): void {
		$features = StyleFeatures::resolve( array( 'spacing' => array( 'padding' ), 'size' => array( 'width', 'minHeight' ) ) );

		$this->assertSame( array( 'padding', 'paddingTop', 'paddingRight', 'paddingBottom', 'paddingLeft' ), $features['spacing'] );
		$this->assertSame( array( 'width', 'minHeight' ), $features['size'], 'In the feature order' );
	}

	/**
	 * @return array<string, array{mixed, string}>
	 */
	public static function invalidStyles(): array {
		return array(
			'unknown preset'        => array( 'fancy', 'styles: unknown preset "fancy"' ),
			'unknown feature'       => array( array( 'shadow' => true ), 'styles.shadow: unknown style feature' ),
			'property of another'   => array( array( 'spacing' => array( 'color' ) ), 'styles.spacing: "color" is not one of its properties' ),
			'not a list'            => array( array( 'spacing' => 'padding' ), 'styles.spacing: must be true, false or a list' ),
			'unknown preset in obj' => array( array( 'preset' => 'fancy' ), 'styles.preset: must be one of' ),
			'a list'                => array( array( 'typography' ), 'styles: must be a preset name or an object' ),
		);
	}

	#[DataProvider( 'invalidStyles' )]
	public function testInvalidStylesAreReported( $styles, string $error ): void {
		$this->assertStringContainsString( $error, implode( "\n", StyleFeatures::errors( $styles ) ) );
		$this->expectException( InvalidArgumentException::class );
		StyleFeatures::resolve( $styles );
	}

	public function testDefaultStylesMustBeSupported(): void {
		$manifest = array(
			'name'          => 'acme/badge',
			'title'         => 'Badge',
			'props'         => array(),
			'styles'        => array( 'spacing' => array( 'padding' ) ),
			'defaultStyles' => array( 'base' => array( 'padding' => '4px', 'color' => 'red' ), 'states' => array( 'hover' => array( 'base' => array( 'opacity' => '0.5' ) ) ) ),
		);

		$errors = ElementManifest::errors( $manifest );

		$this->assertSame( array( 'defaultStyles.base.color: not a style this element supports (see styles)', 'defaultStyles.states.hover.base.opacity: not a style this element supports (see styles)' ), $errors );
	}

	public function testTheBuiltInElementsUsePresets(): void {
		$types = ElementTypes::builtIn();

		$this->assertSame( array( 'customCss' ), $types->styleProperties( 'root' ), 'The page has custom CSS only' );
		$this->assertContains( 'minHeight', $types->styleProperties( 'box' ) );
		$this->assertNotContains( 'fontSize', $types->styleProperties( 'box' ) );
		$this->assertContains( 'fontSize', $types->styleProperties( 'text' ) );
		$this->assertNotContains( 'width', $types->styleProperties( 'text' ) );
		$this->assertNull( $types->styleProperties( 'video' ), 'Unknown types are not limited here (the validator reports them)' );
	}

	public function testANodeKeepsOnlyTheStylesItsElementSupports(): void {
		$document = TestElements::fixture( 'minimal' );
		$document['nodes']['n_title1']['styles']['base']['width']                     = '100px';
		$document['nodes']['n_title1']['styles']['states']['hover']['base']['width']  = '120px';
		$document['nodes']['n_title1']['styles']['states']['hover']['base']['color']  = 'red';
		$document['nodes']['n_hero01']['styles']['base']['fontSize']                  = '20px';
		$document['nodes']['root']['styles']['base']['color']                         = 'red';

		$normalizer = new DocumentNormalizer( ElementTypes::builtIn() );
		$normalized = $normalizer->normalize( $document );

		$this->assertSame( array( 'fontSize' => '64px', 'lineHeight' => '1.1' ), $normalized['nodes']['n_title1']['styles']['base'] );
		$this->assertSame( array( 'color' => 'red' ), $normalized['nodes']['n_title1']['styles']['states']['hover']['base'] );
		$this->assertSame( array( 'minHeight' => '640px', 'backgroundColor' => 'var(--co-color-surface)' ), $normalized['nodes']['n_hero01']['styles']['base'] );
		$this->assertSame( array(), $normalized['nodes']['root']['styles']['base'] );
		$this->assertContains( 'Dropped style "width" on node n_title1 (base): text does not support it.', $normalizer->warnings() );
	}
}
