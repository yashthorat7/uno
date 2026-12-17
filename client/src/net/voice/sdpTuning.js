const VOICE_MAX_BITRATE = 32000;

const OPUS_FMTP_DEFAULTS = {
  minptime: '10',
  useinbandfec: '1',
  usedtx: '1',
  stereo: '0',
  'sprop-stereo': '0',
  maxaveragebitrate: String(VOICE_MAX_BITRATE)
};

function mergeFmtpParams(rawParams) {
  const pairs = new Map();
  for (const part of String(rawParams || '').split(';')) {
    const trimmed = part.trim();
    if (!trimmed) continue;
    const eq = trimmed.indexOf('=');
    if (eq > 0) {
      pairs.set(trimmed.slice(0, eq).trim().toLowerCase(), trimmed.slice(eq + 1).trim());
    } else {
      pairs.set(trimmed, null);
    }
  }
  for (const [k, v] of Object.entries(OPUS_FMTP_DEFAULTS)) {
    pairs.set(k, v);
  }
  return Array.from(pairs.entries())
    .map(([k, v]) => (v === null ? k : `${k}=${v}`))
    .join(';');
}

export function tuneOpusSdp(desc) {
  const sdp = desc?.sdp;
  if (!sdp || !sdp.includes('opus/48000')) return desc;
  const match = sdp.match(/a=rtpmap:(\d+)\s+opus\/48000/i);
  if (!match) return desc;
  const pt = match[1];
  const fmtpRe = new RegExp(`(a=fmtp:${pt}\\s+)([^\\r\\n]+)`, 'i');
  const nextSdp = fmtpRe.test(sdp)
    ? sdp.replace(fmtpRe, (_, prefix, params) => `${prefix}${mergeFmtpParams(params)}`)
    : sdp.replace(match[0], `${match[0]}\r\na=fmtp:${pt} ${mergeFmtpParams('')}`);
  return { type: desc.type, sdp: nextSdp };
}

export function tuneVoiceSender(sender) {
  if (!sender || typeof sender.getParameters !== 'function' || typeof sender.setParameters !== 'function') {
    return;
  }
  try {
    const params = sender.getParameters();
    if (!params) return;
    if (!Array.isArray(params.encodings) || params.encodings.length === 0) {
      params.encodings = [{}];
    }
    params.encodings[0].maxBitrate = VOICE_MAX_BITRATE;
    params.encodings[0].priority = 'high';
    params.encodings[0].networkPriority = 'high';
    Promise.resolve(sender.setParameters(params)).catch(() => {});
  } catch {
    // ignore unsupported sender tuning parameters
  }
}
