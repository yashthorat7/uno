import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';

const __dirname = dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: resolve(__dirname, '../../.env') });

function envStr(key, fallback = '') {
  return String(process.env[key] || fallback).trim();
}

export const config = Object.freeze({
  get port() {
    return Number(process.env.PORT) || 3001;
  },
  get databaseUrl() {
    return envStr('DATABASE_URL');
  },
  get statsTz() {
    return envStr('STATS_TZ', 'Asia/Kolkata');
  },
  get turnUrls() {
    return envStr('TURN_URLS');
  },
  get turnUsername() {
    return envStr('TURN_USERNAME');
  },
  get turnCredential() {
    return envStr('TURN_CREDENTIAL');
  },
  get meteredDomain() {
    return envStr('METERED_TURN_DOMAIN');
  },
  get meteredApiKey() {
    return envStr('METERED_TURN_API_KEY');
  },
  get livekitUrl() {
    return envStr('LIVEKIT_URL');
  },
  get livekitApiKey() {
    return envStr('LIVEKIT_API_KEY');
  },
  get livekitApiSecret() {
    return envStr('LIVEKIT_API_SECRET');
  }
});
