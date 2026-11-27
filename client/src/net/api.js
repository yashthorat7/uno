export async function wakeServer() {
  for (let attempt = 0; attempt < 6; attempt++) {
    try {
      const res = await fetch('/health');
      if (res.ok) return true;
    } catch {
      // retry while server wakes up
    }
    await new Promise((r) => setTimeout(r, 500));
  }
  return false;
}

export async function verifySession(token) {
  if (!token) return false;
  try {
    const res = await fetch('/api/auth/verify', {
      headers: { Authorization: `Bearer ${token}` }
    });
    return res.ok;
  } catch {
    return false;
  }
}

export async function submitPasscode(passcode) {
  try {
    const res = await fetch('/api/passcode', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ passcode })
    });
    if (!res.ok) return { ok: false };
    const data = await res.json();
    return { ok: Boolean(data?.token), token: data?.token || null };
  } catch {
    return { ok: false };
  }
}
