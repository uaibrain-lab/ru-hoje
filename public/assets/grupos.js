import { parseGroups, filterGroups } from './grupos-core.js';

// Mesmo padrão de operacao.json: a lista é lida direto do GitHub (branch main),
// então adicionar ou remover um grupo não exige novo deploy do site.
const REMOTE_URL = 'https://raw.githubusercontent.com/uaibrain-lab/ru-hoje/main/public/data/grupos.json';
const LOCAL_URL = '/data/grupos.json';
const CACHE_KEY = 'hub:grupos:v1';
const TTL = 300000;

const $ = (id) => document.getElementById(id);
const state = { grupos: [], categorias: [], categoria: '', busca: '', loaded: false, lastAttempt: -Infinity, pending: null };

function make(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

async function fetchText(url, signal) {
  const response = await fetch(url, { cache: 'no-cache', credentials: 'omit', redirect: 'error', signal });
  if (!response.ok) throw new Error('HTTP_' + response.status);
  return response.text();
}

async function loadFromNetwork() {
  for (const url of [REMOTE_URL, LOCAL_URL]) {
    try {
      const raw = await fetchText(url, AbortSignal.timeout(8000));
      const parsed = parseGroups(raw);
      try { localStorage.setItem(CACHE_KEY, raw); } catch { /* armazenamento opcional */ }
      return parsed;
    } catch { /* tenta a próxima origem */ }
  }
  return null;
}

function readCached() {
  try {
    const raw = localStorage.getItem(CACHE_KEY);
    return raw ? parseGroups(raw) : null;
  } catch { return null; }
}

function apply(parsed) {
  state.grupos = parsed.grupos;
  state.categorias = parsed.categorias;
  state.loaded = true;
  if (state.categoria && !state.categorias.includes(state.categoria)) state.categoria = '';
  renderChips();
  renderList();
}

function renderChips() {
  const box = $('grupos-chips');
  if (!box) return;
  const options = ['', ...state.categorias];
  box.hidden = state.categorias.length < 2;
  box.replaceChildren(...options.map((categoria) => {
    const button = make('button', 'grupos-chip', categoria || 'Todos');
    button.type = 'button';
    button.setAttribute('aria-pressed', String(categoria === state.categoria));
    button.addEventListener('click', () => {
      state.categoria = categoria;
      renderChips();
      renderList();
    });
    return button;
  }));
}

function groupCard(group) {
  const card = make('article', 'grupo-card');
  const meta = make('div', 'grupo-meta');
  meta.append(make('span', 'grupo-platform', group.plataforma), make('span', 'grupo-category', group.categoria));
  const title = make('h3', 'grupo-name', group.nome);
  card.append(meta, title);
  if (group.descricao) card.append(make('p', 'grupo-desc', group.descricao));
  const link = make('a', 'grupo-join');
  link.href = group.url;
  link.target = '_blank';
  link.rel = 'noopener noreferrer nofollow';
  link.append(document.createTextNode('Entrar no grupo'), make('span', '', ' ↗'));
  link.lastChild.setAttribute('aria-hidden', 'true');
  link.setAttribute('aria-label', `Entrar no grupo ${group.nome} (abre em nova aba)`);
  card.append(link);
  return card;
}

function renderList() {
  const list = $('grupos-list'), status = $('grupos-status');
  if (!list || !status) return;
  if (!state.loaded) return;
  if (!state.grupos.length) {
    status.textContent = '';
    const empty = make('div', 'grupos-empty');
    empty.append(make('strong', '', 'Ainda não há grupos por aqui'), make('p', '', 'Assim que novos grupos forem divulgados, eles aparecem nesta página.'));
    list.replaceChildren(empty);
    $('grupos-tools').hidden = true;
    return;
  }
  $('grupos-tools').hidden = false;
  const visible = filterGroups(state.grupos, { categoria: state.categoria, busca: state.busca });
  status.textContent = visible.length === 1 ? '1 grupo' : `${visible.length} grupos`;
  if (!visible.length) {
    const empty = make('div', 'grupos-empty');
    empty.append(make('strong', '', 'Nenhum grupo encontrado'), make('p', '', 'Tente outra palavra ou escolha “Todos”.'));
    list.replaceChildren(empty);
    return;
  }
  list.replaceChildren(...visible.map(groupCard));
}

function showError() {
  const list = $('grupos-list');
  $('grupos-status').textContent = '';
  const box = make('div', 'grupos-empty');
  const retry = make('button', 'grupos-retry', 'Tentar novamente');
  retry.type = 'button';
  retry.addEventListener('click', () => refresh({ force: true }));
  box.append(make('strong', '', 'Não foi possível carregar os grupos'), make('p', '', 'Verifique sua conexão e tente de novo.'), retry);
  list.replaceChildren(box);
}

async function refresh({ force = false } = {}) {
  if (state.pending) return state.pending;
  if (!force && state.loaded && Date.now() - state.lastAttempt < TTL) return;
  state.lastAttempt = Date.now();
  if (!state.loaded) {
    const cached = readCached();
    if (cached) apply(cached);
  }
  state.pending = (async () => {
    const parsed = await loadFromNetwork();
    if (parsed) apply(parsed);
    else if (!state.loaded) showError();
  })();
  try { await state.pending; } finally { state.pending = null; }
}

function init() {
  const search = $('grupos-search');
  if (!search) return;
  let timer = null;
  search.addEventListener('input', () => {
    clearTimeout(timer);
    timer = setTimeout(() => { state.busca = search.value; renderList(); }, 120);
  });
  $('grupos-search-form')?.addEventListener('submit', (event) => event.preventDefault());
  window.addEventListener('hub:grupos:activated', () => refresh());
  // Link direto (?aba=grupos): a aba já nasce aberta antes deste módulo carregar.
  if (!$('grupos-page')?.hidden) refresh();
}

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init, { once: true });
else init();
