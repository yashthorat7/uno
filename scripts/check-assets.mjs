import { readdirSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';

const MAX_BYTES = 100 * 1024;
const ROOTS = ['client/public', 'client/src/assets'];
const violations = [];
let scanned = 0;

function walk(dir) {
  let entries = [];
  try {
    entries = readdirSync(dir, { withFileTypes: true });
  } catch {
    return;
  }
  for (const entry of entries) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) {
      walk(full);
      continue;
    }
    scanned++;
    const size = statSync(full).size;
    if (size > MAX_BYTES) {
      violations.push({ path: full, size });
    }
  }
}

for (const root of ROOTS) walk(resolve(root));

if (violations.length > 0) {
  for (const v of violations) {
    process.stderr.write(`Asset exceeds 100 KB (${v.size} bytes): ${v.path}\n`);
  }
  process.exit(1);
}

process.stdout.write(`Verified ${scanned} static assets under 100 KB.\n`);
