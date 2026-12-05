function escapeAttr(val) {
  return String(val)
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function resolveRequestOrigin(req) {
  const rawHost = String(req.get?.('host') || req.headers?.host || '')
    .split(',')[0]
    .trim();
  if (!/^[a-zA-Z0-9.-]+(:\d{1,5})?$/.test(rawHost)) return '';
  const fwdProto = String(req.headers?.['x-forwarded-proto'] || '')
    .split(',')[0]
    .trim()
    .toLowerCase();
  const proto = req.protocol === 'https' || fwdProto === 'https' ? 'https' : 'http';
  return `${proto}://${rawHost}`;
}

export function injectOpenGraphOrigin(html, req) {
  const origin = resolveRequestOrigin(req);
  if (!origin) return html;

  const rawUrl = String(req.originalUrl || '/');
  const pagePath = rawUrl.startsWith('/') ? rawUrl : '/';
  const ogUrl = escapeAttr(`${origin}${pagePath}`);
  const ogImg = escapeAttr(`${origin}/icons/og-thumb.png`);
  const secureTag = origin.startsWith('https://')
    ? `\n    <meta property="og:image:secure_url" content="${ogImg}" />`
    : '';

  return html
    .replace('<meta property="og:url" content="/" />', `<meta property="og:url" content="${ogUrl}" />`)
    .replace(
      '<meta property="og:image" content="/icons/og-thumb.png" />',
      `<meta property="og:image" content="${ogImg}" />${secureTag}`
    )
    .replace(
      '<meta name="twitter:image" content="/icons/og-thumb.png" />',
      `<meta name="twitter:image" content="${ogImg}" />`
    );
}
