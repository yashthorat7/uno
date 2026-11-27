import { execSync } from 'node:child_process';

execSync('node scripts/check-assets.mjs', { stdio: 'inherit' });
execSync('pnpm --filter @uno/client build', { stdio: 'inherit' });
