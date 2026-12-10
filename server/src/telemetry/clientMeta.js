import { isPublicIp } from '../geo.js';

export function normalizeIp(raw) {
  const candidates = String(raw || '')
    .split(',')
    .map((s) => s.trim().replace(/^::ffff:/i, '').slice(0, 64))
    .filter(Boolean);
  if (candidates.length === 0) return null;
  return candidates.find(isPublicIp) || candidates[0];
}

export function parseUserAgent(rawUa) {
  const ua = String(rawUa || '').trim();
  if (!ua) {
    return { deviceType: 'unknown', os: 'unknown', browser: 'unknown' };
  }

  let deviceType = 'desktop';
  if (/iPad|Tablet|PlayBook|Silk|(Android(?!.*Mobile))/i.test(ua)) {
    deviceType = 'tablet';
  } else if (/Mobile|iPhone|iPod|Android.*Mobile|Windows Phone|BlackBerry/i.test(ua)) {
    deviceType = 'mobile';
  }

  let os = 'unknown';
  if (/iPhone|iPad|iPod/i.test(ua)) os = 'iOS';
  else if (/Android/i.test(ua)) os = 'Android';
  else if (/Windows NT/i.test(ua)) os = 'Windows';
  else if (/CrOS/i.test(ua)) os = 'ChromeOS';
  else if (/Mac OS X|Macintosh/i.test(ua)) os = 'macOS';
  else if (/Linux/i.test(ua)) os = 'Linux';

  let browser = 'unknown';
  if (/Edg\/|EdgiOS|EdgA/i.test(ua)) browser = 'Edge';
  else if (/OPR\/|Opera/i.test(ua)) browser = 'Opera';
  else if (/SamsungBrowser\//i.test(ua)) browser = 'Samsung Internet';
  else if (/Firefox\/|FxiOS/i.test(ua)) browser = 'Firefox';
  else if (/Chrome\/|CriOS/i.test(ua)) browser = 'Chrome';
  else if (/Safari\//i.test(ua)) browser = 'Safari';

  return { deviceType, os, browser };
}

function parseAcceptLanguage(raw) {
  const first = String(raw || '')
    .split(',')[0]
    ?.split(';')[0]
    ?.trim()
    .slice(0, 24);
  return first || null;
}

function pickGeoHeaders(headers = {}) {
  const out = {};
  for (const key of [
    'cf-ipcountry',
    'cf-ipcity',
    'cf-region',
    'cf-timezone',
    'cf-iplatitude',
    'cf-iplongitude',
    'x-vercel-ip-country',
    'x-vercel-ip-city',
    'x-vercel-ip-country-region',
    'x-vercel-ip-timezone',
    'x-vercel-ip-latitude',
    'x-vercel-ip-longitude'
  ]) {
    if (headers[key]) out[key] = headers[key];
  }
  return out;
}

export function extractClientMeta(reqOrSocket) {
  const headers = reqOrSocket?.headers || reqOrSocket?.handshake?.headers || {};
  const rawIp =
    headers['cf-connecting-ip'] ||
    headers['true-client-ip'] ||
    headers['x-real-ip'] ||
    (typeof headers['x-forwarded-for'] === 'string' && headers['x-forwarded-for']) ||
    reqOrSocket?.ip ||
    reqOrSocket?.handshake?.address ||
    reqOrSocket?.socket?.remoteAddress ||
    '';
  const ipAddress = normalizeIp(rawIp);
  const ua = headers['user-agent'] || '';
  const lang = parseAcceptLanguage(headers['accept-language']);
  const geoHeaders = pickGeoHeaders(headers);
  return {
    ipAddress,
    ...parseUserAgent(ua),
    ...(lang ? { lang } : {}),
    ...(Object.keys(geoHeaders).length > 0 ? { geoHeaders } : {})
  };
}
