export function sanitizeCodeInput(
  el,
  maxLen,
  setValue,
  setCaret,
  { resetOnOverflow = false } = {}
) {
  const pos = el.selectionStart ?? el.value.length;
  const raw = el.value;
  const cleanAll = raw.toUpperCase().replace(/[^A-Z0-9]/g, '');

  if (resetOnOverflow && maxLen > 0 && cleanAll.length > maxLen) {
    setValue('');
    setCaret?.(0);
    return true;
  }

  const clean = maxLen > 0 ? cleanAll.slice(0, maxLen) : cleanAll;
  if (raw !== clean) {
    const removed = raw.slice(0, pos).replace(/[A-Za-z0-9]/g, '').length;
    const next = Math.min(clean.length, Math.max(0, pos - removed));
    setValue(clean);
    setCaret?.(next);
    requestAnimationFrame(() => {
      el.setSelectionRange?.(next, next);
    });
    return false;
  }

  setValue(clean);
  setCaret?.(pos);
  return false;
}
