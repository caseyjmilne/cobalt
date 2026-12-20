<?php

namespace Cobalt\Tests\Unit\Fonts;

use Cobalt\Fonts\GoogleFonts;
use PHPUnit\Framework\TestCase;

/** tests/fixtures/fonts/usage.json is also checked by src/fonts/googleFonts.test.ts: both build the same URL. */
class GoogleFontsTest extends TestCase {

	const EXPECTED = 'https://fonts.googleapis.com/css2?family=Molle:ital,wght@1,400&family=Open+Sans:ital,wght@0,300;0,400;0,600;0,700;1,300;1,400;1,600;1,700&family=Playfair+Display:ital,wght@0,400;0,600;0,700;1,400;1,600;1,700&family=Roboto:ital,wght@0,300;0,400;0,600;0,700;1,300;1,400;1,600;1,700&display=swap';

	private static function fixture(): array {
		return json_decode( file_get_contents( dirname( __DIR__, 2 ) . '/fixtures/fonts/usage.json' ), true );
	}

	public function testLoadsTheFontsAPageAndItsClassesUseInTheWeightsAndStylesItUses(): void {
		$fixture = self::fixture();
		$this->assertSame( self::EXPECTED, GoogleFonts::stylesheetUrl( $fixture['document'], $fixture['classes'] ) );
	}

	public function testLoadsNothingOnceNothingUsesAGoogleFont(): void {
		$document = self::fixture()['document'];
		foreach ( $document['nodes'] as $id => $node ) {
			$document['nodes'][ $id ]['styles'] = array();
		}
		$this->assertSame( '', GoogleFonts::stylesheetUrl( $document ) );
	}

	public function testOneWeightNeedsNoAxes(): void {
		$document = self::fixture()['document'];
		foreach ( $document['nodes'] as $id => $node ) {
			$document['nodes'][ $id ]['styles'] = array();
		}
		$document['nodes']['n_title1']['styles'] = array( 'base' => array( 'fontFamily' => 'Lobster' ) );
		$this->assertSame( 'https://fonts.googleapis.com/css2?family=Lobster&display=swap', GoogleFonts::stylesheetUrl( $document ) );
	}

	public function testFindsTheFamilyAValueStartsWith(): void {
		$this->assertSame( 'Open Sans', GoogleFonts::fontOf( "'open sans', Arial" )[0] );
		$this->assertNull( GoogleFonts::fontOf( 'Georgia, serif' ) );
	}
}
