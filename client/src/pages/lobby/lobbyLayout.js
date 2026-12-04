import themes from './lobbyThemes.json' with { type: 'json' };

export function pickLobbyTheme() {
  let prevIdx = -1;
  try {
    prevIdx = Number(window.sessionStorage.getItem('uno_lobby_theme'));
  } catch {
    // ignore sessionStorage failure
  }
  const pool = themes.map((_, i) => i).filter((i) => i !== prevIdx);
  const nextIdx = pool[Math.floor(Math.random() * pool.length)] ?? 0;
  try {
    window.sessionStorage.setItem('uno_lobby_theme', String(nextIdx));
  } catch {
    // ignore sessionStorage failure
  }
  return themes[nextIdx];
}

export function getLobbyLayout(w, h, n) {
  const cx = w / 2;
  const cy = h / 2;
  const shortLandscape = h < 380 && w > h;
  const hScale = shortLandscape ? Math.max(0.5, Math.min(1, h / 385)) : 1;
  const mobile = w < 440;
  const baseScale = shortLandscape
    ? n >= 8
      ? 86
      : n >= 6
        ? 100
        : 116
    : n >= 8
      ? mobile
        ? 84
        : 96
      : n >= 6
        ? mobile
          ? 96
          : 110
        : mobile
          ? 106
          : 122;
  const seatScale = Math.round(baseScale * hScale);
  const hitSize = Math.round(seatScale * 0.8);
  const labelOffset = hitSize * 0.54 + (shortLandscape ? 12 : 16);
  const labelHalfH = shortLandscape ? 16 : 18;
  const maxVertR = shortLandscape ? Math.max(52, h * 0.5 - labelOffset * 0.94 - labelHalfH) : h * 0.36;
  const maxR = Math.min(w * 0.365, maxVertR, 196);
  const minR = shortLandscape ? Math.min(52, maxR) : 108;
  const idealR = (110 + Math.max(0, n - 2) * 11) * hScale;
  const r = Math.max(minR, Math.min(idealR, maxR));

  const coords = Array.from({ length: n }, (_, i) => {
    const theta = (i / n) * Math.PI * 2 + Math.PI / 2;
    const cos = Math.cos(theta);
    const sin = Math.sin(theta);
    const x = cx + r * cos;
    const y = cy + r * sin;
    const rawLx = cx + (r + labelOffset) * cos;
    const rawLy = cy + (r + labelOffset * 0.94) * sin;
    const lx = Math.min(w - 46, Math.max(46, rawLx));
    const ly = Math.min(h - labelHalfH, Math.max(labelHalfH, rawLy));
    const rotY = Math.atan2(-cos, -sin);
    return { x, y, lx, ly, cos, sin, rotY };
  });

  return { w, h, cx, cy, r, seatScale, hitSize, coords };
}
