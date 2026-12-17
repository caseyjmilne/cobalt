import { describe, expect, it } from 'vitest';
import { sanitizeInlineHtml } from './sanitizeInlineHtml';

describe('sanitizeInlineHtml', () => {
  it('keeps the allowed inline tags', () => {
    expect(sanitizeInlineHtml('A <strong>b</strong> <em>c</em> <span>d</span><br><a href="https://x.test">e</a>')).toBe(
      'A <strong>b</strong> <em>c</em> <span>d</span><br><a href="https://x.test">e</a>',
    );
  });

  it('turns <b> and <i> into <strong> and <em>', () => {
    expect(sanitizeInlineHtml('<b>bold</b> and <i class="x">italic <b>both</b></i>')).toBe('<strong>bold</strong> and <em>italic <strong>both</strong></em>');
  });

  it('strips <script> with its content', () => {
    expect(sanitizeInlineHtml('Hi<script>alert(1)</script> there')).toBe('Hi there');
    expect(sanitizeInlineHtml('<style>body{}</style>Text')).toBe('Text');
  });

  it('strips block-level tags but keeps their text, one line each', () => {
    expect(sanitizeInlineHtml('<div>One</div><div>Two</div>')).toBe('One<br>Two');
    expect(sanitizeInlineHtml('<h1>Big</h1><p>Para <strong>bold</strong></p>')).toBe('Big<br>Para <strong>bold</strong>');
    expect(sanitizeInlineHtml('Before<div>Block</div>After')).toBe('Before<br>Block<br>After');
    expect(sanitizeInlineHtml('Line<br><div>Next</div>')).toBe('Line<br>Next');
  });

  it('drops attributes and unsafe links', () => {
    expect(sanitizeInlineHtml('<span style="color:red" onclick="x()">a</span>')).toBe('<span>a</span>');
    expect(sanitizeInlineHtml('<a href="javascript:alert(1)">a</a>')).toBe('<a>a</a>');
    expect(sanitizeInlineHtml('<img src=x onerror="alert(1)">ok')).toBe('ok');
  });
});
