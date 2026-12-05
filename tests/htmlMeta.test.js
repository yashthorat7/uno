import { describe, expect, it } from 'vitest';
import { injectOpenGraphOrigin } from '../server/src/htmlMeta.js';

const SAMPLE_HTML = `<!doctype html>
<html>
  <head>
    <meta property="og:url" content="/" />
    <meta property="og:image" content="/icons/og-thumb.png" />
    <meta name="twitter:image" content="/icons/og-thumb.png" />
  </head>
</html>`;

describe('injectOpenGraphOrigin', () => {
  it('rewrites relative og:image, og:url, and twitter:image to absolute https URLs for link previews', () => {
    const out = injectOpenGraphOrigin(SAMPLE_HTML, {
      protocol: 'https',
      originalUrl: '/lobby?room=AB123',
      get: (h) => (h.toLowerCase() === 'host' ? 'uno-app.onrender.com' : undefined)
    });

    expect(out).toContain('<meta property="og:url" content="https://uno-app.onrender.com/lobby?room=AB123" />');
    expect(out).toContain('<meta property="og:image" content="https://uno-app.onrender.com/icons/og-thumb.png" />');
    expect(out).toContain(
      '<meta property="og:image:secure_url" content="https://uno-app.onrender.com/icons/og-thumb.png" />'
    );
    expect(out).toContain('<meta name="twitter:image" content="https://uno-app.onrender.com/icons/og-thumb.png" />');
  });

  it('escapes untrusted query characters and ignores invalid host headers', () => {
    const out = injectOpenGraphOrigin(SAMPLE_HTML, {
      protocol: 'https',
      originalUrl: '/lobby?room=AB"1<2>',
      get: () => 'uno.example.com'
    });
    expect(out).toContain('content="https://uno.example.com/lobby?room=AB&quot;1&lt;2&gt;"');

    const badHost = injectOpenGraphOrigin(SAMPLE_HTML, {
      protocol: 'https',
      originalUrl: '/',
      get: () => 'evil.com"><script>'
    });
    expect(badHost).toBe(SAMPLE_HTML);
  });
});
