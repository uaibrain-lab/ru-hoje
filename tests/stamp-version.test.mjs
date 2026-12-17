import test from 'node:test';
import assert from 'node:assert/strict';
import {cpSync, mkdtempSync, readFileSync, writeFileSync, appendFileSync} from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {stamp, compute, precacheProblems} from '../scripts/stamp-version.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'public');

function copyPublic() {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'stamp-'));
  for (const name of ['index.html', 'service-worker.js', 'manifest.webmanifest', 'interno', 'assets']) {
    cpSync(path.join(root, name), path.join(dir, name), {recursive: true});
  }
  return dir;
}

test('versões publicadas estão carimbadas (rode "npm run stamp" se falhar)', () => {
  const result = stamp(root, {write: false});
  assert.deepEqual(result.stale, [], 'arquivos com versão desatualizada: ' + result.stale.join(', '));
  assert.deepEqual(result.problems, []);
});

test('carimbar é idempotente e a mesma versão aparece no SW e no app.js', () => {
  const dir = copyPublic();
  stamp(dir);
  const first = ['index.html', 'service-worker.js', 'assets/app.js'].map((f) => readFileSync(path.join(dir, f), 'utf8'));
  const again = stamp(dir);
  assert.deepEqual(again.stale, []);
  const release = again.release;
  assert.match(release, /^hub-v[0-9a-f]{12}$/);
  assert.ok(first[1].includes(`const VERSION = '${release}'`));
  assert.ok(first[2].includes(`ruhoje:sw-refresh:${release}'`));
  assert.ok(first[0].includes(`/assets/app.js?v=${release}"`), 'app.js usa a versão da release');
});

test('mudar um módulo importado muda a versão de quem o importa e só dele', () => {
  const dir = copyPublic();
  const before = compute(dir);
  appendFileSync(path.join(dir, 'assets/nav.js'), '\n// alteração\n');
  const after = compute(dir);
  assert.notEqual(after.release, before.release);
  assert.notEqual(after.entries['/assets/festas.js'], before.entries['/assets/festas.js']);
  assert.equal(after.entries['/assets/grupos.js'], before.entries['/assets/grupos.js']);
  assert.equal(after.entries['/assets/styles.css'], before.entries['/assets/styles.css']);
});

test('módulo novo fora do SHELL do service worker é detectado', () => {
  const dir = copyPublic();
  const swPath = path.join(dir, 'service-worker.js');
  writeFileSync(swPath, readFileSync(swPath, 'utf8').replaceAll("'/assets/ui-state.js', ", ''));
  const problems = precacheProblems(dir);
  assert.ok(problems.some((p) => p.includes('/assets/ui-state.js')), problems.join('\n'));
});

test('o painel administrativo é carregado sob demanda e fica fora do pré-cache', () => {
  const sw = readFileSync(path.join(root, 'service-worker.js'), 'utf8');
  assert.ok(!sw.includes('festas-admin.js'));
  const festas = readFileSync(path.join(root, 'assets/festas.js'), 'utf8');
  assert.match(festas, /import\('\.\/festas-admin\.js'\)/);
  assert.ok(!/from '\.\/festas-admin\.js'/.test(festas));
});
