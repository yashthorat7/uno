export function sanitizeCodeInput(el, maxLen, setValue) {
  const pos = el.selectionStart ?? el.value.length;
  const raw = el.value;
  const clean = raw
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, maxLen);

  if (raw !== clean) {
    const removed = raw.slice(0, pos).replace(/[A-Za-z0-9]/g, '').length;
    setValue(clean);
    requestAnimationFrame(() => {
      const next = Math.max(0, pos - removed);
      el.setSelectionRange?.(next, next);
    });
    return;
  }
  setValue(clean);
}
