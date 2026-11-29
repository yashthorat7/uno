import { SINGLE_TAB_LOCK } from '@uno/shared';

const CHANNEL_NAME = 'uno:tab';
const ACTIVE_TAB_KEY = 'uno:v1:activeTab';
const TAB_INSTANCE_ID = `tab_${Math.random().toString(36).slice(2, 10)}_${Date.now().toString(36)}`;

let channel = null;
let displacedHandler = null;

function ensureChannel() {
  if (channel || typeof window === 'undefined' || typeof BroadcastChannel === 'undefined') {
    return channel;
  }
  try {
    channel = new BroadcastChannel(CHANNEL_NAME);
  } catch {
    channel = null;
  }
  return channel;
}

function broadcastClaim() {
  const payload = { id: TAB_INSTANCE_ID, ts: Date.now() };
  try {
    window.localStorage.setItem(ACTIVE_TAB_KEY, JSON.stringify(payload));
  } catch {
    // ignore storage failures in restricted contexts
  }
  try {
    ensureChannel()?.postMessage({ type: 'claim', id: TAB_INSTANCE_ID });
  } catch {
    // ignore BroadcastChannel failures
  }
}

export function claimActiveTab(onDisplaced) {
  if (!SINGLE_TAB_LOCK || typeof window === 'undefined') return () => {};
  displacedHandler = onDisplaced;

  const ch = ensureChannel();
  const handleChannelMsg = (ev) => {
    const data = ev?.data;
    if (data?.type === 'claim' && data.id && data.id !== TAB_INSTANCE_ID) {
      displacedHandler?.();
    }
  };
  const handleStorage = (ev) => {
    if (ev.key !== ACTIVE_TAB_KEY || !ev.newValue) return;
    try {
      const parsed = JSON.parse(ev.newValue);
      if (parsed?.id && parsed.id !== TAB_INSTANCE_ID) {
        displacedHandler?.();
      }
    } catch {
      // ignore malformed storage value
    }
  };

  ch?.addEventListener?.('message', handleChannelMsg);
  window.addEventListener('storage', handleStorage);
  broadcastClaim();

  return () => {
    ch?.removeEventListener?.('message', handleChannelMsg);
    window.removeEventListener('storage', handleStorage);
    if (displacedHandler === onDisplaced) displacedHandler = null;
  };
}

export function reclaimActiveTab() {
  if (!SINGLE_TAB_LOCK) return;
  broadcastClaim();
}
