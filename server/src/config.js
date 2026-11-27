import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';

const __dirname = dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: resolve(__dirname, '../../.env') });

export const config = Object.freeze({
  port: Number(process.env.PORT) || 3001,
  familyPasscode: String(process.env.FAMILY_PASSCODE || '').trim(),
  sessionSecret: String(process.env.SESSION_SECRET || 'uno-dev-secret').trim(),
  cfAccountId: String(process.env.CF_REALTIME_ACCOUNT_ID || '').trim(),
  cfAppId: String(process.env.CF_REALTIME_APP_ID || '').trim(),
  cfApiToken: String(process.env.CF_REALTIME_API_TOKEN || '').trim(),
  cfPreset: String(process.env.CF_REALTIME_PRESET || 'group_call_participant').trim()
});
