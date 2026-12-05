const CACHE_TTL_MS = 24 * 60 * 60 * 1000;
const FAIL_CACHE_TTL_MS = 5 * 60 * 1000;
const MAX_CACHE_ENTRIES = 1000;
const LOOKUP_TIMEOUT_MS = 1800;

export function isPublicIp(rawIp) {
  const ip = String(rawIp || '').trim().toLowerCase();
  if (!ip) return false;
  if (ip === '::1' || ip === '::' || ip.startsWith('fe80:') || ip.startsWith('fc') || ip.startsWith('fd')) {
    return false;
  }
  const parts = ip.split('.');
  if (parts.length !== 4) return ip.includes(':');
  const nums = parts.map((p) => Number(p));
  if (nums.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) return false;
  const [a, b] = nums;
  if (a === 0 || a === 10 || a === 127) return false;
  if (a === 169 && b === 254) return false;
  if (a === 172 && b >= 16 && b <= 31) return false;
  if (a === 192 && b === 168) return false;
  if (a === 100 && b >= 64 && b <= 127) return false;
  return true;
}

export function formatLocationLabel(loc) {
  if (!loc || typeof loc !== 'object') return null;
  if (loc.code === 'LOCAL' || loc.country === 'Local') return 'Local';
  const parts = [];
  if (loc.city) parts.push(loc.city);
  if (loc.region && loc.region !== loc.city) parts.push(loc.region);
  const cc = loc.code || loc.country;
  if (cc) parts.push(cc);
  return parts.length > 0 ? parts.join(', ') : null;
}

function cleanText(val, max = 64) {
  const s = String(val || '').trim().slice(0, max);
  return s || null;
}

function extractHeaderLocation(headers = {}) {
  const country = cleanText(headers['cf-ipcountry'] || headers['x-vercel-ip-country'], 16);
  const city = cleanText(headers['cf-ipcity'] || headers['x-vercel-ip-city'], 64);
  const region = cleanText(headers['cf-region'] || headers['x-vercel-ip-country-region'], 64);
  const tz = cleanText(headers['cf-timezone'] || headers['x-vercel-ip-timezone'], 64);
  const lat = Number(headers['cf-iplatitude'] || headers['x-vercel-ip-latitude']);
  const lon = Number(headers['cf-iplongitude'] || headers['x-vercel-ip-longitude']);

  const validCode = country && country !== 'XX' && country !== 'T1' ? country.toUpperCase() : null;
  if (!city && !region && !validCode) return null;

  const loc = {
    ...(city ? { city } : {}),
    ...(region ? { region } : {}),
    ...(validCode ? { code: validCode } : {}),
    ...(tz ? { tz } : {}),
    ...(Number.isFinite(lat) && Number.isFinite(lon)
      ? { lat: Math.round(lat * 100) / 100, lon: Math.round(lon * 100) / 100 }
      : {})
  };
  const label = formatLocationLabel(loc);
  return label ? { ...loc, label } : null;
}

async function fetchJsonWithTimeout(fetchImpl, url, timeoutMs) {
  const controller = typeof AbortController === 'function' ? new AbortController() : null;
  const timer = controller ? setTimeout(() => controller.abort(), timeoutMs) : null;
  timer?.unref?.();
  try {
    const res = await fetchImpl(url, controller ? { signal: controller.signal } : undefined);
    if (!res?.ok) return null;
    return await res.json();
  } catch {
    return null;
  } finally {
    if (timer) clearTimeout(timer);
  }
}

function parseIpWhoIs(data) {
  if (!data || data.success === false) return null;
  const city = cleanText(data.city, 64);
  const region = cleanText(data.region, 64);
  const country = cleanText(data.country, 64);
  const code = cleanText(data.country_code, 8)?.toUpperCase() || null;
  const tz = cleanText(data.timezone?.id, 64);
  const isp = cleanText(data.connection?.isp || data.connection?.org, 80);
  const lat = Number(data.latitude);
  const lon = Number(data.longitude);
  if (!city && !region && !country && !code) return null;

  const loc = {
    ...(city ? { city } : {}),
    ...(region ? { region } : {}),
    ...(country ? { country } : {}),
    ...(code ? { code } : {}),
    ...(tz ? { tz } : {}),
    ...(isp ? { isp } : {}),
    ...(Number.isFinite(lat) && Number.isFinite(lon)
      ? { lat: Math.round(lat * 100) / 100, lon: Math.round(lon * 100) / 100 }
      : {})
  };
  return { ...loc, label: formatLocationLabel(loc) };
}

function parseIpApi(data) {
  if (!data || data.status !== 'success') return null;
  const city = cleanText(data.city, 64);
  const region = cleanText(data.regionName, 64);
  const country = cleanText(data.country, 64);
  const code = cleanText(data.countryCode, 8)?.toUpperCase() || null;
  const tz = cleanText(data.timezone, 64);
  const isp = cleanText(data.isp, 80);
  const lat = Number(data.lat);
  const lon = Number(data.lon);
  if (!city && !region && !country && !code) return null;

  const loc = {
    ...(city ? { city } : {}),
    ...(region ? { region } : {}),
    ...(country ? { country } : {}),
    ...(code ? { code } : {}),
    ...(tz ? { tz } : {}),
    ...(isp ? { isp } : {}),
    ...(Number.isFinite(lat) && Number.isFinite(lon)
      ? { lat: Math.round(lat * 100) / 100, lon: Math.round(lon * 100) / 100 }
      : {})
  };
  return { ...loc, label: formatLocationLabel(loc) };
}

export function createGeoResolver({
  fetchImpl = globalThis.fetch,
  timeoutMs = LOOKUP_TIMEOUT_MS,
  ttlMs = CACHE_TTL_MS
} = {}) {
  const cache = new Map();
  const inFlight = new Map();

  function getCached(ip) {
    const entry = cache.get(ip);
    if (!entry) return undefined;
    if (Date.now() >= entry.expiresAt) {
      cache.delete(ip);
      return undefined;
    }
    return entry.value;
  }

  function setCached(ip, value, entryTtlMs = ttlMs) {
    if (cache.size >= MAX_CACHE_ENTRIES) {
      const oldestKey = cache.keys().next().value;
      if (oldestKey !== undefined) cache.delete(oldestKey);
    }
    cache.set(ip, { value, expiresAt: Date.now() + entryTtlMs });
  }

  async function lookupPublicIp(ip) {
    if (typeof fetchImpl !== 'function') return null;
    const encoded = encodeURIComponent(ip);
    const primary = parseIpWhoIs(
      await fetchJsonWithTimeout(fetchImpl, `https://ipwho.is/${encoded}`, timeoutMs)
    );
    if (primary) return primary;

    return parseIpApi(
      await fetchJsonWithTimeout(
        fetchImpl,
        `http://ip-api.com/json/${encoded}?fields=status,country,countryCode,regionName,city,isp,timezone,lat,lon`,
        timeoutMs
      )
    );
  }

  async function resolveIpLocation(ip, headers = {}) {
    const headerLoc = extractHeaderLocation(headers);
    if (headerLoc?.city && headerLoc?.code) return headerLoc;

    const cleanIp = cleanText(ip, 64);
    if (!cleanIp) return headerLoc || null;
    if (!isPublicIp(cleanIp)) {
      return headerLoc || { city: 'Local', country: 'Local', code: 'LOCAL', label: 'Local' };
    }

    const cached = getCached(cleanIp);
    if (cached !== undefined) {
      return cached ? { ...headerLoc, ...cached, label: cached.label || headerLoc?.label } : headerLoc;
    }

    let pending = inFlight.get(cleanIp);
    if (!pending) {
      pending = lookupPublicIp(cleanIp)
        .then((loc) => {
          setCached(cleanIp, loc, loc ? ttlMs : FAIL_CACHE_TTL_MS);
          return loc;
        })
        .finally(() => {
          if (inFlight.get(cleanIp) === pending) inFlight.delete(cleanIp);
        });
      inFlight.set(cleanIp, pending);
    }

    const resolved = await pending;
    if (!resolved) return headerLoc || null;
    const merged = { ...headerLoc, ...resolved };
    merged.label = formatLocationLabel(merged);
    return merged;
  }

  return { resolveIpLocation };
}

const defaultGeo = createGeoResolver();

export const { resolveIpLocation } = defaultGeo;
