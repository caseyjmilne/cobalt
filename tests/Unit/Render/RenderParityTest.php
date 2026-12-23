<?php

namespace Cobalt\Tests\Unit\Render;

use Cobalt\Render\CssCompiler;
use Cobalt\Render\DocumentRenderer;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\TestCase;

/**
 * The PHP front end must produce the same markup and CSS as the editor canvas. The expected
 * output in tests/fixtures/render/ is also checked by src/renderer/parity.test.tsx.
 */
class RenderParityTest extends TestCase {

	/**
	 * @return array<string, array{0: string, 1: string}>
	 */
	public static function documents(): array {
		$fixtures = dirname( __DIR__, 2 ) . '/fixtures';
		return array(
			'minimal'      => array( $fixtures . '/documents/minimal.json', $fixtures . '/render/minimal' ),
			'kitchen-sink' => array( $fixtures . '/render/kitchen-sink.json', $fixtures . '/render/kitchen-sink' ),
		);
	}

	#[DataProvider( 'documents' )]
	public function testCssMatchesTheEditor( string $documentPath, string $expectedPath ): void {
		$document = json_decode( file_get_contents( $documentPath ), true );
		$this->assertSame( file_get_contents( $expectedPath . '.css' ), ( new CssCompiler() )->compile( $document ) . "\n" );
	}

	#[DataProvider( 'documents' )]
	public function testMarkupMatchesTheEditor( string $documentPath, string $expectedPath ): void {
		$document = json_decode( file_get_contents( $documentPath ), true );
		$this->assertSame( file_get_contents( $expectedPath . '.html' ), DocumentRenderer::withDefaultElements()->render( $document ) . "\n" );
	}

	public function testClassesAndStatesMatchTheEditor(): void {
		$fixtures = dirname( __DIR__, 2 ) . '/fixtures/render';
		$fixture  = json_decode( file_get_contents( $fixtures . '/classes-states.json' ), true );

		$this->assertSame( file_get_contents( $fixtures . '/classes-states.css' ), ( new CssCompiler() )->compile( $fixture['document'], $fixture['classes'] ) . "\n" );
		$this->assertSame( file_get_contents( $fixtures . '/classes-states.html' ), DocumentRenderer::withDefaultElements()->render( $fixture['document'], $fixture['classes'] ) . "\n" );
	}

	public function testCustomCssMatchesTheEditor(): void {
		$fixtures = dirname( __DIR__, 2 ) . '/fixtures/render';
		$fixture  = json_decode( file_get_contents( $fixtures . '/custom-css.json' ), true );
		$css      = ( new CssCompiler() )->compile( $fixture['document'], $fixture['classes'] );

		$this->assertSame( file_get_contents( $fixtures . '/custom-css.css' ), $css . "\n" );
		$this->assertStringNotContainsString( 'display: none', $css, 'Custom CSS cannot leave its rule' );
	}

	public function testUnsafeCustomCssIsDroppedOnSave(): void {
		$normalizer = new \Cobalt\Document\DocumentNormalizer( \Cobalt\Elements\ElementTypes::builtIn(), 'https://site.test/wp-content/uploads' );
		$styles     = array(
			'base'   => array( 'customCss' => "color: red;\nbackground: url(https://site.test/wp-content/uploads/a.png)" ),
			'tablet' => array( 'customCss' => '} body { display: none' ),
			'mobile' => array( 'customCss' => 'background: url(https://evil.test/track.gif)' ),
		);
		$this->assertSame( array( 'base' => $styles['base'], 'tablet' => array(), 'mobile' => array() ), $normalizer->normalizeStyles( 'class 1', $styles ) );
	}

	public function testPartStylesMatchTheEditor(): void {
		$fixtures = dirname( __DIR__, 2 ) . '/fixtures/render';
		$document = json_decode( file_get_contents( $fixtures . '/parts.json' ), true );

		$this->assertSame( file_get_contents( $fixtures . '/parts.css' ), ( new CssCompiler() )->compile( $document ) . "\n" );
	}

	public function testWithoutClassStylesOnlyTheNodesOwnStylesApply(): void {
		$fixture = json_decode( file_get_contents( dirname( __DIR__, 2 ) . '/fixtures/render/classes-states.json' ), true );
		$css     = ( new CssCompiler() )->compile( $fixture['document'] );

		$this->assertDoesNotMatchRegularExpression( '/^\s*color:/m', $css );
		$this->assertStringContainsString( ".co-n_title1:hover {\n  letter-spacing: 1px;\n}", $css );
		$this->assertStringStartsWith( '.co-n_hero01.co-n_hero01 {', $css );
	}

	public function testSkipsUnknownTypesAndSurvivesCycles(): void {
		$document = json_decode( file_get_contents( dirname( __DIR__, 2 ) . '/fixtures/documents/minimal.json' ), true );
		$document['nodes']['n_title1']['type']     = 'video';
		$document['nodes']['n_hero01']['children'] = array( 'n_title1', 'root' );

		$this->assertSame( '<div class="co-root"><section class="co-n_hero01"></section></div>', DocumentRenderer::withDefaultElements()->render( $document ) );
	}

	public function testComparesValuesAsStringsAcrossBreakpoints(): void {
		$document = json_decode( file_get_contents( dirname( __DIR__, 2 ) . '/fixtures/documents/minimal.json' ), true );
		$document['nodes']['n_title1']['styles']['tablet'] = array( 'lineHeight' => '1.10' );

		$css = ( new CssCompiler() )->compile( $document );

		$this->assertStringContainsString( "@media (max-width: 1024px) {\n  .co-n_title1.co-n_title1 {\n    line-height: 1.10;", $css );
	}
}

