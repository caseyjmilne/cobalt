<?php

namespace Cobalt\Tests\Unit\Document;

use Cobalt\Document\Document;
use Cobalt\Document\DocumentValidator;
use Cobalt\Tests\Support\TestElements;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\TestCase;

class DocumentValidatorTest extends TestCase {

	private DocumentValidator $validator;

	protected function setUp(): void {
		$this->validator = new DocumentValidator( TestElements::registry() );
	}

	public function testMinimalExampleHasNoErrors(): void {
		$this->assertSame( array(), $this->validator->validate( TestElements::fixture( 'minimal' ) ) );
	}

	public function testEmptyDocumentHasNoErrors(): void {
		$this->assertSame( array(), $this->validator->validate( Document::emptyDocument() ) );
	}

	/**
	 * @param string[] $expectedPaths
	 */
	#[DataProvider( 'invalidFixtures' )]
	public function testInvalidFixtureProducesExpectedErrorPaths( string $fixture, array $expectedPaths ): void {
		$errors = $this->validator->validate( TestElements::fixture( $fixture ) );
		$paths  = array_column( $errors, 'path' );

		sort( $paths );
		sort( $expectedPaths );

		$this->assertSame( $expectedPaths, $paths, json_encode( $errors, JSON_PRETTY_PRINT ) );
	}

	public function testEveryInvalidFixtureIsCovered(): void {
		$files = glob( dirname( __DIR__, 2 ) . '/fixtures/documents/invalid-*.json' );
		$names = array_map(
			function ( $file ) {
				return basename( $file, '.json' );
			},
			$files
		);

		$covered = array_keys( self::invalidFixtures() );

		sort( $names );
		sort( $covered );

		$this->assertSame( $names, $covered );
	}

	/**
	 * @return array<string, array{0: string, 1: string[]}>
	 */
	public static function invalidFixtures(): array {
		return array(
			'invalid-root-missing'      => array( 'invalid-root-missing', array( 'rootId' ) ),
			'invalid-root-type'         => array( 'invalid-root-type', array( 'nodes.root.type' ) ),
			'invalid-root-parent'       => array( 'invalid-root-parent', array( 'nodes.root.parent' ) ),
			'invalid-id-mismatch'       => array( 'invalid-id-mismatch', array( 'nodes.n_title1.id' ) ),
			'invalid-missing-child'     => array( 'invalid-missing-child', array( 'nodes.n_hero01.children.1' ) ),
			'invalid-child-backref'     => array( 'invalid-child-backref', array( 'nodes.n_title1.parent' ) ),
			'invalid-multiple-parents'  => array( 'invalid-multiple-parents', array( 'nodes.n_title1' ) ),
			'invalid-cycle'             => array( 'invalid-cycle', array( 'nodes.n_loopa1.parent', 'nodes.n_loopb1.parent' ) ),
			'invalid-orphan'            => array( 'invalid-orphan', array( 'nodes.n_orphan1' ) ),
			'invalid-unregistered-type' => array( 'invalid-unregistered-type', array( 'nodes.n_title1.type' ) ),
			'invalid-disallowed-child'  => array( 'invalid-disallowed-child', array( 'nodes.n_title1.children.0' ) ),
			'invalid-breakpoint-ref'    => array( 'invalid-breakpoint-ref', array( 'nodes.n_title1.styles.wide' ) ),
			'invalid-binding-key'       => array( 'invalid-binding-key', array( 'nodes.n_title1.bindings.subtitle' ) ),
			'invalid-visibility-breakpoint' => array( 'invalid-visibility-breakpoint', array( 'nodes.n_title1.visibility.wide' ) ),
		);
	}
}
