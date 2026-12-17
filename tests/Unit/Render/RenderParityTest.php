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

	public function testSkipsUnknownTypesAndSurvivesCycles(): void {
		$document = json_decode( file_get_contents( dirname( __DIR__, 2 ) . '/fixtures/documents/minimal.json' ), true );
		$document['nodes']['n_title1']['type']     = 'video';
		$document['nodes']['n_hero01']['children'] = array( 'n_title1', 'root' );

		$this->assertSame( '<div class="pb-root"><section class="pb-n_hero01"></section></div>', DocumentRenderer::withDefaultElements()->render( $document ) );
	}

	public function testComparesValuesAsStringsAcrossBreakpoints(): void {
		$document = json_decode( file_get_contents( dirname( __DIR__, 2 ) . '/fixtures/documents/minimal.json' ), true );
		$document['nodes']['n_title1']['styles']['tablet'] = array( 'lineHeight' => '1.10' );

		$css = ( new CssCompiler() )->compile( $document );

		$this->assertStringContainsString( "@media (max-width: 1024px) {\n  .pb-n_title1 {\n    line-height: 1.10;", $css );
	}
}

