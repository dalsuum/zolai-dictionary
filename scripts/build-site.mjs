// Publish a clean allowlist. Never expose rules, tools, dependencies or secrets.
import { cpSync, mkdirSync, rmSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';

const root = fileURLToPath(new URL('../', import.meta.url));
const target = join(root, 'public');
rmSync(target, { recursive: true, force: true });
mkdirSync(target);
for (const item of ['index.html', 'admin.html', 'metrics.html', 'app', 'assets', 'db/words.json']) {
  cpSync(join(root, item), join(target, item), {
    recursive: true,
    filter: file => !file.split(/[\\/]/).pop().startsWith('.'),
  });
}
