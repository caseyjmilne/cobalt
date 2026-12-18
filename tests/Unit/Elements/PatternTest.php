<?php

namespace Cobalt\Tests\Unit\Elements;

use Cobalt\Elements\ElementManifest;
use Cobalt\Elements\ElementTypes;
use Cobalt\Patterns\Pattern;
use Cobalt\Patterns\Patterns;
use InvalidArgumentException;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\TestCase;

class PatternTest extends TestCase {

	private static function types(): ElementTypes {
		$types = ElementTypes::builtIn();
		$types->register(
			ElementManifest::fromArray(
				array(
					'name'     => 'acme/tab',
					'title'    => 'Tab',
					'props'    => array(),
					'children' => array(
						'allowed' => null,
						'parent'  => array( 'box' ),
					),
				)
			)
		);
		return $types;
	}

	private static function card( array $overrides = array() ): array {
		return array_replace(
			array(
				'name'    => 'acme/card',
				'title'   => 'Card',
				'content' => array(
					'type'     => 'box',
					'name'     => 'Card',
					'props'    => array( 'tag' => 'article' ),
					'styles'   => array( 'base' => array( 'paddingTop' => '24px' ) ),
					'children' => array(
						array(
							'type'  => 'text',
							'props' => array(
								'tag'     => 'h3',
								'content' => 'Title',
							),
						),
						array( 'type' => 'text' ),
					),
				),
			),
			$overrides
		);
	}

	public function testAValidPatternIsRegisteredWithDefaults(): void {
		$patterns = new Patterns( self::types() );
		$pattern  = $patterns->register( self::card() )->toArray();

		$this->assertSame( 'acme/card', $pattern['name'] );
		$this->assertSame( 'patterns', $pattern['category'] );
		$this->assertSame( 'article', $pattern['content']['props']['tag'] );
		$this->assertSame( array( 'acme/card' ), array_keys( $patterns->all() ) );
	}

	public function testARootThatOnlyGoesInsideAnotherTypeIsAllowed(): void {
		$this->assertSame( array(), Pattern::errors( self::card( array( 'content' => array( 'type' => 'acme/tab' ) ) ), self::types() ) );
	}

	/**
	 * @return array<string, array{array, string}>
	 */
	public static function invalidPatterns(): array {
		$text = static fn( array $node ): array => array( 'content' => array( 'type' => 'box', 'children' => array( $node ) ) );
		return array(
			'bare name'          => array( array( 'name' => 'card' ), 'name:' ),
			'no content'         => array( array( 'content' => null ), 'content:' ),
			'unknown type'       => array( $text( array( 'type' => 'acme/nope' ) ), 'content.children[0].type: must be a registered element type' ),
			'root type'          => array( array( 'content' => array( 'type' => 'root' ) ), 'content.type:' ),
			'unknown prop'       => array( $text( array( 'type' => 'text', 'props' => array( 'colour' => 'red' ) ) ), 'content.children[0].props.colour: not a prop of "text"' ),
			'unsupported style'  => array( $text( array( 'type' => 'text', 'styles' => array( 'base' => array( 'width' => '10px' ) ) ) ), 'content.children[0].styles.base.width: not a style "text" supports' ),
			'unknown node key'   => array( $text( array( 'type' => 'text', 'classes' => array() ) ), 'content.children[0].classes: unknown key' ),
			'child not allowed'  => array( array( 'content' => array( 'type' => 'text', 'children' => array( array( 'type' => 'text' ) ) ) ), 'content.children[0]: "text" is not allowed inside "text"' ),
			'unsafe style value' => array( array( 'content' => array( 'type' => 'box', 'styles' => array( 'base' => array( 'paddingTop' => 'url(x)' ) ) ) ), 'content.styles.base.paddingTop: not a safe style value' ),
		);
	}

	#[DataProvider( 'invalidPatterns' )]
	public function testInvalidPatternsAreRefusedWithTheReason( array $overrides, string $error ): void {
		$pattern = self::card( $overrides );
		if ( null === ( $pattern['content'] ?? 0 ) ) {
			unset( $pattern['content'] );
		}
		try {
			( new Patterns( self::types() ) )->register( $pattern );
			$this->fail( 'Expected the pattern to be refused' );
		} catch ( InvalidArgumentException $exception ) {
			$this->assertStringContainsString( $error, $exception->getMessage() );
		}
	}

	public function testATabOutsideABoxIsRefused(): void {
		$errors = Pattern::errors( self::card( array( 'content' => array( 'type' => 'acme/tab', 'children' => array( array( 'type' => 'acme/tab' ) ) ) ) ), self::types() );
		$this->assertSame( array( 'content.children[0]: "acme/tab" can only be placed inside "box"' ), $errors );
	}

	public function testNamesAreUnique(): void {
		$patterns = new Patterns( self::types() );
		$patterns->register( self::card() );
		$this->expectException( InvalidArgumentException::class );
		$patterns->register( self::card() );
	}
}
