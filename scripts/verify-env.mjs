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
const port = getVal('PORT');
if (port && (!Number.isInteger(Number(port)) || Number(port) <= 0)) {
  process.stderr.write(`Invalid PORT value: ${port}\n`);
  process.exit(1);
}

const databaseUrl = getVal('DATABASE_URL');
if (databaseUrl) {
  let valid = false;
  try {
    const parsedUrl = new URL(databaseUrl);
    valid = parsedUrl.protocol === 'postgres:' || parsedUrl.protocol === 'postgresql:';
  } catch {
    valid = false;
  }
  if (!valid) {
    process.stderr.write('Invalid DATABASE_URL value.\n');
    process.exit(1);
  }
}

process.stdout.write('Environment variables verified.\n');
