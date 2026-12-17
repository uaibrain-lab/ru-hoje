import { parseGroups, filterGroups } from './grupos-core.js';
import { uiState } from './ui-state.js';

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
    if (categoria) button.dataset.tone = String(toneFor(categoria));
    button.setAttribute('aria-pressed', String(categoria === state.categoria));
    button.addEventListener('click', () => {
      state.categoria = categoria;
      renderChips();
      renderList();
    });
    return button;
  }));
  updateChipFade();
}

// Degradê só nas bordas em que ainda há chips escondidos, para indicar que a fileira rola.
function updateChipFade() {
  const box = $('grupos-chips');
  if (!box) return;
  const max = box.scrollWidth - box.clientWidth;
  box.dataset.fadeStart = String(box.scrollLeft > 4);
  box.dataset.fadeEnd = String(max > 4 && box.scrollLeft < max - 4);
}

// Cada categoria ganha um tom (0–7) só para facilitar o escaneamento. Usa a posição na lista ordenada
// para espalhar os tons; com mais de 8 categorias os tons se repetem.
const TONES = 8;
export function toneFor(categoria) {
  const index = state.categorias.indexOf(categoria);
  return (index < 0 ? 0 : index) % TONES;
}

function groupCard(group) {
  // O cartão inteiro é o link: alvo grande no celular e sem botão repetido em cada item.
  const card = make('a', 'grupo-card');
  card.href = group.url;
  card.target = '_blank';
  card.rel = 'noopener noreferrer nofollow';
  card.dataset.tone = String(toneFor(group.categoria));
  card.setAttribute('aria-label', `${group.nome}, ${group.categoria} (abre o grupo em nova aba)`);
  const body = make('span', 'grupo-body');
  body.append(make('span', 'grupo-category', group.categoria), make('h3', 'grupo-name', group.nome));
  if (group.descricao) body.append(make('span', 'grupo-desc', group.descricao));
  const arrow = make('span', 'grupo-arrow', '↗');
  arrow.setAttribute('aria-hidden', 'true');
  card.append(body, arrow);
  return card;
}

function renderList() {
  const list = $('grupos-list'), status = $('grupos-status');
  if (!list || !status) return;
  if (!state.loaded) return;
  if (!state.grupos.length) {
    status.textContent = '';
    list.replaceChildren(uiState({icon: 'group', title: 'Ainda não há grupos por aqui', text: 'Assim que novos grupos forem divulgados, eles aparecem nesta página.'}));
    $('grupos-tools').hidden = true;
    return;
  }
  $('grupos-tools').hidden = false;
  const visible = filterGroups(state.grupos, { categoria: state.categoria, busca: state.busca });
  status.textContent = visible.length === 1 ? '1 grupo' : `${visible.length} grupos`;
  if (!visible.length) {
    list.replaceChildren(uiState({icon: 'search', title: 'Nenhum grupo encontrado', text: 'Tente outra palavra ou escolha “Todos”.'}));
    return;
  }
  list.replaceChildren(...visible.map(groupCard));
}

function showError() {
  const list = $('grupos-list');
  $('grupos-status').textContent = '';
  const box = uiState({kind: 'error', title: 'Não foi possível carregar os grupos', text: 'Verifique sua conexão e tente de novo.', onRetry: () => refresh({force: true})});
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
  window.addEventListener('hub:grupos:activated', () => { refresh(); requestAnimationFrame(updateChipFade); });
  $('grupos-chips')?.addEventListener('scroll', updateChipFade, { passive: true });
  window.addEventListener('resize', updateChipFade, { passive: true });
  // Link direto (?aba=grupos): a aba já nasce aberta antes deste módulo carregar.
  if (!$('grupos-page')?.hidden) refresh();
}

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init, { once: true });
else init();
