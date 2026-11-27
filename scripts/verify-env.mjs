import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const envPath = resolve('.env');
const parsed = {};

if (existsSync(envPath)) {
  for (const line of readFileSync(envPath, 'utf8').split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eq = trimmed.indexOf('=');
    if (eq > 0) parsed[trimmed.slice(0, eq).trim()] = trimmed.slice(eq + 1).trim();
  }
}

const getVal = (key) => String(process.env[key] ?? parsed[key] ?? '').trim();
const required = ['FAMILY_PASSCODE', 'SESSION_SECRET'];
const missing = required.filter((key) => !getVal(key));

if (missing.length > 0) {
  process.stderr.write(`Missing required environment variables: ${missing.join(', ')}\n`);
  process.exit(1);
}

process.stdout.write('Environment variables verified.\n');
