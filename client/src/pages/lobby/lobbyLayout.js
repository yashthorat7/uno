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
  const maxR = Math.min(w * 0.365, h * 0.36, 196);
  const idealR = 110 + Math.max(0, n - 2) * 11;
  const r = Math.max(108, Math.min(idealR, maxR));
  const mobile = w < 440;
  const seatScale = n >= 8 ? (mobile ? 84 : 96) : n >= 6 ? (mobile ? 96 : 110) : mobile ? 106 : 122;
  const hitSize = Math.round(seatScale * 0.8);
  const labelOffset = hitSize * 0.54 + 16;

  const coords = Array.from({ length: n }, (_, i) => {
    const theta = (i / n) * Math.PI * 2 + Math.PI / 2;
    const cos = Math.cos(theta);
    const sin = Math.sin(theta);
    const x = cx + r * cos;
    const y = cy + r * sin;
    const rawLx = cx + (r + labelOffset) * cos;
    const rawLy = cy + (r + labelOffset * 0.94) * sin;
    const lx = Math.min(w - 46, Math.max(46, rawLx));
    const ly = Math.min(h - 18, Math.max(18, rawLy));
    const rotY = Math.atan2(-cos, -sin);
    return { x, y, lx, ly, cos, sin, rotY };
  });

  return { w, h, cx, cy, r, seatScale, hitSize, coords };
}
