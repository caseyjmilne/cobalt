<?php

namespace Cobalt\Tests\Unit\Elements;

use Cobalt\Elements\ElementTemplate;
use Cobalt\Elements\TemplateCases;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\TestCase;

/**
 * Templates render the same markup in PHP as on the canvas: the cases in
 * tests/fixtures/templates/conformance.json are also checked by src/elements/template.test.tsx.
 */
class ElementTemplateTest extends TestCase {

	private static function fixture(): array {
		return json_decode( file_get_contents( dirname( __DIR__, 2 ) . '/fixtures/templates/conformance.json' ), true );
	}

	/**
	 * @return array<string, array{array}>
	 */
	public static function cases(): array {
		$cases = array();
		foreach ( self::fixture()['cases'] as $case ) {
			$cases[ $case['name'] ] = array( $case );
		}
		return $cases;
	}

	public function testTheConformanceTemplateIsValid(): void {
		$fixture = self::fixture();
		$this->assertSame( array(), ElementTemplate::errors( $fixture['template'], $fixture['props'], array_keys( $fixture['parts'] ) ) );
	}

	#[DataProvider( 'cases' )]
	public function testRendersTheExpectedMarkup( array $case ): void {
		$this->assertSame( array(), TemplateCases::check( self::fixture(), array( $case ) ) );
	}

	public function testTheParityKitReportsAMismatch(): void {
		$failures = TemplateCases::check( self::fixture(), array( array( 'name' => 'wrong', 'props' => array(), 'html' => '<p></p>' ) ) );
		$this->assertStringStartsWith( 'expected <p></p>, got ', $failures['wrong'] );
	}

	public function testTheParityKitReadsAManifestPath(): void {
		$this->assertSame( array(), TemplateCases::checkFile( dirname( __DIR__, 2 ) . '/fixtures/templates/text.json' ) );
	}

	public function testTheBuiltInFlexboxPassesItsCasesLinksIncluded(): void {
		$this->assertSame( array(), TemplateCases::checkFile( dirname( __DIR__, 2 ) . '/fixtures/templates/flex.json' ) );
	}

	/**
	 * @return array<string, array{mixed, string}>
	 */
	public static function invalidTemplates(): array {
		return array(
			'not a tag root'       => array( 'text', 'template: the root must be a tag node' ),
			'conditional root'     => array( array( 'tag' => 'div', 'if' => 'text' ), 'template.if:' ),
			'unsafe tag'           => array( array( 'tag' => 'script' ), 'template.tag: "script" is not an allowed tag' ),
			'tag from a string'    => array( array( 'tag' => '{{text}}' ), 'template.tag: a tag from a prop needs an enum prop' ),
			'event attribute'      => array( array( 'tag' => 'div', 'attrs' => array( 'onclick' => 'x' ) ), 'template.attrs.onclick: not an allowed attribute' ),
			'style attribute'      => array( array( 'tag' => 'div', 'attrs' => array( 'style' => 'x' ) ), 'template.attrs.style: not an allowed attribute' ),
			'root class'           => array( array( 'tag' => 'div', 'attrs' => array( 'class' => 'x' ) ), "template.attrs.class: the root's class" ),
			'unknown placeholder'  => array( array( 'tag' => 'div', 'children' => array( 'Hi {{name}}' ) ), 'template.children[0]: {{name}} is not a prop' ),
			'html not alone'       => array( array( 'tag' => 'div', 'children' => array( 'x', array( 'html' => 'text' ) ) ), 'template.children[1]: an html node must be its tag\'s only child' ),
			'html of unknown prop' => array( array( 'tag' => 'div', 'children' => array( array( 'html' => 'body' ) ) ), 'template.children[0].html:' ),
			'void with children'   => array( array( 'tag' => 'div', 'children' => array( array( 'tag' => 'img', 'children' => array( 'x' ) ) ) ), 'template.children[0].children: <img> has no children' ),
			'bad slot'             => array( array( 'tag' => 'div', 'children' => array( array( 'slot' => 'header' ) ) ), 'template.children[0]: a slot is' ),
			'unknown condition'    => array( array( 'tag' => 'div', 'children' => array( array( 'tag' => 'span', 'if' => 'nope' ) ) ), 'template.children[0].if:' ),
			'unknown key'          => array( array( 'tag' => 'div', 'style' => 'x' ), 'template.style: unknown key' ),
		);
	}

	#[DataProvider( 'invalidTemplates' )]
	public function testInvalidTemplatesAreRefused( $template, string $error ): void {
		$props = array( 'text' => array( 'type' => 'string' ) );
		$this->assertStringContainsString( $error, implode( "\n", ElementTemplate::errors( $template, $props ) ) );
	}

	public function testSafeUrls(): void {
		foreach ( array( '#top', '/about', 'about', '?a=1', 'https://x.test', 'HTTP://x.test', 'mailto:a@b.test', 'tel:+123', '' ) as $url ) {
			$this->assertTrue( ElementTemplate::isSafeUrl( $url ), $url );
		}
		foreach ( array( 'javascript:alert(1)', ' JavaScript:alert(1)', 'data:text/html,x', 'vbscript:x', 'file:///etc' ) as $url ) {
			$this->assertFalse( ElementTemplate::isSafeUrl( $url ), $url );
		}
	}
}
