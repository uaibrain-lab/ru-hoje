#!/usr/bin/env node
// Carimba as versões do Hub UFMG a partir do conteúdo dos arquivos, sem edição manual:
//   - ?v= de cada script/CSS de public/index.html (hash do arquivo + tudo o que ele importa;
//     o app.js usa a versão da release inteira);
//   - VERSION do service worker e releaseKey do app.js (hash de todo o código publicado).
// Uso: node scripts/stamp-version.mjs          (reescreve os arquivos)
//      node scripts/stamp-version.mjs --check  (falha se algo estiver desatualizado)
import {createHash} from 'node:crypto';
import {existsSync, readFileSync, readdirSync, statSync, writeFileSync} from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

// Carregados só sob demanda: não entram no pré-cache do service worker.
export const LAZY_ASSETS = new Set(['/assets/festas-admin.js']);

const sha = (data) => createHash('sha256').update(data).digest('hex');
const read = (file) => readFileSync(file, 'utf8');

const VERSION_RE = /(const VERSION = ')[^']*(')/;
const RELEASE_RE = /(ruhoje:sw-refresh:)[^']*(')/;
const QUERY_RE = /(\/assets\/[A-Za-z0-9._\/-]+\.(?:js|css))\?v=[^"'\s>]*/g;

function listFiles(dir) {
  return readdirSync(dir).flatMap((name) => {
    const full = path.join(dir, name);
    return statSync(full).isDirectory() ? listFiles(full) : [full];
  }).sort();
}

// Conteúdo sem os carimbos, para o hash não depender do próprio carimbo.
function normalized(file, text) {
  const name = path.basename(file);
  if (name === 'index.html') return text.replace(QUERY_RE, '$1?v=');
  if (name === 'service-worker.js') return text.replace(VERSION_RE, '$1@$2');
  if (name === 'app.js') return text.replace(RELEASE_RE, '$1@$2');
  return text;
}

function localImports(file, text) {
  const found = new Set();
  const re = /(?:import\s*(?:[^'"()]*?\sfrom\s*)?|import\s*\(\s*)['"](\.{1,2}\/[^'"]+)['"]/g;
  for (const match of text.matchAll(re)) found.add(path.resolve(path.dirname(file), match[1].split('?')[0]));
  return [...found];
}

function closure(entry, seen = new Set()) {
  if (seen.has(entry) || !existsSync(entry)) return seen;
  seen.add(entry);
  if (entry.endsWith('.js')) for (const dep of localImports(entry, read(entry))) closure(dep, seen);
  return seen;
}

export function compute(publicDir) {
  const index = path.join(publicDir, 'index.html');
  const html = read(index);
  const code = [index, path.join(publicDir, 'interno/index.html'), path.join(publicDir, 'manifest.webmanifest'), path.join(publicDir, 'service-worker.js'),
    ...listFiles(path.join(publicDir, 'assets'))].filter(existsSync);
  const release = 'hub-v' + sha(code.map((f) => `${path.relative(publicDir, f)}\n${normalized(f, readFileSync(f).toString('latin1'))}`).join('\n--\n')).slice(0, 12);
  const entries = {};
  for (const match of html.matchAll(QUERY_RE)) {
    const url = match[1];
    const file = path.join(publicDir, url);
    const parts = [...closure(file)].sort().map((f) => `${path.relative(publicDir, f)}\n${normalized(f, read(f))}`);
    entries[url] = 'hub-' + sha(parts.join('\n--\n')).slice(0, 10);
  }
  // O app.js acompanha a versão da release inteira (mesmo valor do service worker).
  entries['/assets/app.js'] = release;
  return {entries, release};
}

// Todo módulo estático alcançável a partir do HTML precisa estar no pré-cache; todo item do pré-cache precisa existir.
export function precacheProblems(publicDir) {
  const problems = [];
  const sw = read(path.join(publicDir, 'service-worker.js'));
  const listed = (name) => {
    const m = sw.match(new RegExp(`const ${name} = \\[([\\s\\S]*?)\\];`));
    return new Set([...(m?.[1] ?? '').matchAll(/'(\/[^']*)'/g)].map((x) => x[1]));
  };
  const shell = listed('SHELL');
  const html = read(path.join(publicDir, 'index.html'));
  const needed = new Set();
  for (const match of html.matchAll(/(?:src|href)="(\/assets\/[^"?]+\.(?:js|css))/g)) {
    for (const file of closure(path.join(publicDir, match[1]))) needed.add('/' + path.relative(publicDir, file).split(path.sep).join('/'));
  }
  for (const url of needed) if (!shell.has(url) && !LAZY_ASSETS.has(url)) problems.push(`falta no SHELL do service worker: ${url}`);
  for (const url of shell) if (url !== '/' && !url.startsWith('/interno') && !existsSync(path.join(publicDir, url))) problems.push(`SHELL aponta para arquivo inexistente: ${url}`);
  return problems;
}

export function stamp(publicDir, {write = true} = {}) {
  const {entries, release} = compute(publicDir);
  const stale = [];
  const apply = (file, transform) => {
    const before = read(file);
    const after = transform(before);
    if (after !== before) {
      stale.push(path.relative(publicDir, file));
      if (write) writeFileSync(file, after);
    }
  };
  apply(path.join(publicDir, 'index.html'), (t) => t.replace(QUERY_RE, (all, url) => `${url}?v=${entries[url]}`));
  apply(path.join(publicDir, 'service-worker.js'), (t) => t.replace(VERSION_RE, `$1${release}$2`));
  apply(path.join(publicDir, 'assets/app.js'), (t) => t.replace(RELEASE_RE, `$1${release}$2`));
  return {stale, entries, release, problems: precacheProblems(publicDir)};
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const publicDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../public');
  const check = process.argv.includes('--check');
  const result = stamp(publicDir, {write: !check});
  for (const problem of result.problems) console.error('ERRO:', problem);
  if (check && result.stale.length) console.error(`Versões desatualizadas em: ${result.stale.join(', ')}. Rode: npm run stamp`);
  if (!check) console.log(result.stale.length ? `Carimbado (${result.release}): ${result.stale.join(', ')}` : `Já carimbado (${result.release}).`);
  process.exit(result.problems.length || (check && result.stale.length) ? 1 : 0);
}
