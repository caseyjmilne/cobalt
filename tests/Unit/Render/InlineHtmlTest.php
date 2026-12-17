<?php

namespace Cobalt\Tests\Unit\Render;

use Cobalt\Render\InlineHtml;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\TestCase;

/**
 * Same cases as src/elements/sanitizeInlineHtml.test.ts.
 */
class InlineHtmlTest extends TestCase {

	/**
	 * @return array<string, array{0: string, 1: string}>
	 */
	public static function cases(): array {
		return array(
			'allowed inline tags'   => array( 'A <strong>b</strong> <em>c</em> <span>d</span><br><a href="https://x.test">e</a>', 'A <strong>b</strong> <em>c</em> <span>d</span><br><a href="https://x.test">e</a>' ),
			'b and i renamed'       => array( '<b>bold</b> and <i class="x">italic <b>both</b></i>', '<strong>bold</strong> and <em>italic <strong>both</strong></em>' ),
			'script with content'   => array( 'Hi<script>alert(1)</script> there', 'Hi there' ),
			'style with content'    => array( '<style>body{}</style>Text', 'Text' ),
			'blocks on own lines'   => array( '<div>One</div><div>Two</div>', 'One<br>Two' ),
			'headings and paras'    => array( '<h1>Big</h1><p>Para <strong>bold</strong></p>', 'Big<br>Para <strong>bold</strong>' ),
			'block between text'    => array( 'Before<div>Block</div>After', 'Before<br>Block<br>After' ),
			'no double breaks'      => array( 'Line<br><div>Next</div>', 'Line<br>Next' ),
			'attributes dropped'    => array( '<span style="color:red" onclick="x()">a</span>', '<span>a</span>' ),
			'javascript href'       => array( '<a href="javascript:alert(1)">a</a>', '<a>a</a>' ),
			'img removed'           => array( '<img src=x onerror="alert(1)">ok', 'ok' ),
			'unicode kept'          => array( 'café — 日本語 🚀 &amp; "quotes"', 'café — 日本語 🚀 &amp; "quotes"' ),
			'plain text'            => array( 'Welcome', 'Welcome' ),
		);
	}

	#[DataProvider( 'cases' )]
	public function testSanitize( string $html, string $expected ): void {
		$this->assertSame( $expected, InlineHtml::sanitize( $html ) );
	}
}
