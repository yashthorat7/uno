import { existsSync, readFileSync, statSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';

const __dirname = dirname(fileURLToPath(import.meta.url));
const envPath = resolve(__dirname, '../../.env');

dotenv.config({ path: envPath });

const ENV_CHECK_INTERVAL_MS = 500;
let lastCheckedAt = Date.now();
let lastMtimeMs = existsSync(envPath) ? statSync(envPath).mtimeMs : 0;

function refreshEnvIfChanged() {
  const now = Date.now();
  if (now - lastCheckedAt < ENV_CHECK_INTERVAL_MS) return;
  lastCheckedAt = now;
  try {
    if (!existsSync(envPath)) return;
    const mtimeMs = statSync(envPath).mtimeMs;
    if (mtimeMs === lastMtimeMs) return;
    lastMtimeMs = mtimeMs;
    const parsed = dotenv.parse(readFileSync(envPath, 'utf8'));
    for (const [key, val] of Object.entries(parsed)) {
      process.env[key] = val;
    }
  } catch {
    // ignore transient editor lock while .env is being saved
  }
}

export const config = Object.freeze({
  get port() {
    return Number(process.env.PORT) || 3001;
  },
  get familyPasscode() {
    refreshEnvIfChanged();
    return String(process.env.FAMILY_PASSCODE || '').trim();
  },
  get sessionSecret() {
    refreshEnvIfChanged();
    return String(process.env.SESSION_SECRET || 'uno-dev-secret').trim();
  },
  get turnUrls() {
    refreshEnvIfChanged();
    return String(process.env.TURN_URLS || '').trim();
  },
  get turnUsername() {
    refreshEnvIfChanged();
    return String(process.env.TURN_USERNAME || '').trim();
  },
  get turnCredential() {
    refreshEnvIfChanged();
    return String(process.env.TURN_CREDENTIAL || '').trim();
  },
  get meteredDomain() {
    refreshEnvIfChanged();
    return String(process.env.METERED_TURN_DOMAIN || '').trim();
  },
  get meteredApiKey() {
    refreshEnvIfChanged();
    return String(process.env.METERED_TURN_API_KEY || '').trim();
  }
});
