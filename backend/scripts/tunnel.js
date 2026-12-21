import 'dotenv/config';
import { spawn } from 'node:child_process';

// Opens a public address to the API running on this computer.
const { NGROK_DOMAIN, PORT = '4000' } = process.env;
if (!/^[a-z0-9.-]+$/i.test(NGROK_DOMAIN ?? '')) {
  console.error('Set NGROK_DOMAIN in .env to the domain shown on your ngrok dashboard, without https://');
  process.exit(1);
}
// This password was published on GitHub: anyone could log in as DRH.
if (process.env.SEED_PASSWORD === 'Doxa2026!') {
  console.error('Change SEED_PASSWORD in .env, then run `npm run db:seed` before going online.');
  process.exit(1);
}
console.log(`Public address: https://${NGROK_DOMAIN}/api`);
spawn('ngrok', ['http', `--url=https://${NGROK_DOMAIN}`, PORT], { stdio: 'inherit' })
  .on('error', () => {
    console.error('ngrok was not found. Install it with: winget install Ngrok.Ngrok, then open a new terminal.');
    process.exit(1);
  })
  .on('exit', (code) => process.exit(code ?? 0));
