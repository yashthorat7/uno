import { describe, expect, it } from 'vitest';
import { createVoiceRoomRegistry, getIceServers } from '../server/src/voice.js';

describe('voice room registry', () => {
  it('tracks joined peers sorted per room and cleans up empty rooms', () => {
    const registry = createVoiceRoomRegistry();

    expect(registry.join('ABCD1', 'u_b')).toEqual(['u_b']);
    expect(registry.join('ABCD1', 'u_a')).toEqual(['u_a', 'u_b']);
    expect(registry.join('ABCD1', 'u_a')).toEqual(['u_a', 'u_b']);
    expect(registry.getPeers('ABCD1')).toEqual(['u_a', 'u_b']);

    expect(registry.leave('ABCD1', 'u_x')).toBeNull();
    expect(registry.leave('ABCD1', 'u_a')).toEqual(['u_b']);
    expect(registry.leave('ABCD1', 'u_b')).toEqual([]);
    expect(registry.getPeers('ABCD1')).toEqual([]);

    registry.join('ABCD2', 'u_c');
    registry.clearRoom('ABCD2');
    expect(registry.getPeers('ABCD2')).toEqual([]);
  });

  it('always includes free STUN ICE servers by default', async () => {
    const servers = await getIceServers();
    expect(servers.length).toBeGreaterThanOrEqual(2);
    expect(servers.some((s) => String(s.urls).startsWith('stun:'))).toBe(true);
  });
});
