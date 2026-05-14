// Make the vault available to the sync step.
//
// Order of preference:
//   1. $VAULT (explicit override) — use as-is.
//   2. ../NUPAX_QUAL — local dev on Jose's machine.
//   3. .vault/ (inside this project) — clone or pull from $VAULT_GIT.
//
// On Vercel, only #3 will apply: the vault is cloned fresh each build.

import { existsSync } from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SITE_ROOT = path.resolve(__dirname, '..');

const VAULT_GIT =
  process.env.VAULT_GIT ||
  'https://github.com/munozariasjm/notes-nupax-qual.git';

const LOCAL_VAULT = path.resolve(SITE_ROOT, '..', 'NUPAX_QUAL');
const CACHED_VAULT = path.resolve(SITE_ROOT, '.vault');

function run(cmd, args, opts = {}) {
  const r = spawnSync(cmd, args, { stdio: 'inherit', ...opts });
  if (r.status !== 0) {
    console.error(`[fetch] ${cmd} ${args.join(' ')} failed`);
    process.exit(r.status ?? 1);
  }
}

if (process.env.VAULT) {
  console.log('[fetch] $VAULT is set, using', process.env.VAULT);
  process.exit(0);
}

if (existsSync(LOCAL_VAULT)) {
  console.log('[fetch] using local vault at', LOCAL_VAULT);
  process.exit(0);
}

if (existsSync(CACHED_VAULT)) {
  console.log('[fetch] updating cached vault at', CACHED_VAULT);
  run('git', ['-C', CACHED_VAULT, 'fetch', '--depth', '1', 'origin']);
  run('git', ['-C', CACHED_VAULT, 'reset', '--hard', 'origin/HEAD']);
} else {
  console.log('[fetch] cloning', VAULT_GIT, '->', CACHED_VAULT);
  run('git', ['clone', '--depth', '1', VAULT_GIT, CACHED_VAULT]);
}
