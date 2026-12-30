import { describe, expect, it } from 'vitest';
import { renderMarkdown } from './markdown';

describe('renderMarkdown', () => {
  it('renders headings, emphasis, lists, quotes, code, and safe links', () => {
    const md = [
      '# Title',
      '## Subtitle',
      'Hello **bold** and *italic* and `code`.',
      '',
      '- one',
      '- two',
      '',
      '1. first',
      '2. second',
      '',
      '> quote line',
      '',
      '---',
      '',
      '[Docs](https://example.com/docs)',
      '',
      '```',
      '<script>alert(1)</script>',
      '```',
    ].join('\n');

    const html = renderMarkdown(md);
    expect(html).toContain('<h1>Title</h1>');
    expect(html).toContain('<h2>Subtitle</h2>');
    expect(html).toContain('<strong>bold</strong>');
    expect(html).toContain('<em>italic</em>');
    expect(html).toContain('<code>code</code>');
    expect(html).toContain('<ul>\n<li>one</li>\n<li>two</li>\n</ul>');
    expect(html).toContain('<ol>\n<li>first</li>\n<li>second</li>\n</ol>');
    expect(html).toContain('<blockquote><p>quote line</p></blockquote>');
    expect(html).toContain('<hr>');
    expect(html).toContain('<a href="https://example.com/docs" target="_blank" rel="noopener noreferrer">Docs</a>');
    expect(html).toContain('&lt;script&gt;alert(1)&lt;/script&gt;');
  });

  it('escapes raw HTML and strips unsafe link schemes', () => {
    const html = renderMarkdown('<img src=x onerror=alert(1)> [click](javascript:alert(1))');
    expect(html).not.toContain('<img');
    expect(html).not.toContain('href="javascript:');
    expect(html).toContain('&lt;img');
  });
});
