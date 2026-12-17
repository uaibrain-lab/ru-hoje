// Regras puras da aba Grupos, compartilhadas pelo navegador e pelos testes.
// A lista vem de public/data/grupos.json: editar esse arquivo no GitHub basta.
export const MAX_GRUPOS = 500;
export const MAX_BYTES = 512 * 1024;
export const DEFAULT_CATEGORY = 'Outros';

const clean = (value, max) =>
  String(value ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);

export function fold(value) {
  return String(value ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
}

export function safeHttpsUrl(value) {
  const text = clean(value, 300);
  if (!text) return '';
  try {
    const url = new URL(text);
    if (url.protocol !== 'https:' || url.username || url.password) return '';
    if (!url.hostname.includes('.')) return '';
    return url.href;
  } catch {
    return '';
  }
}

export function detectPlatform(href) {
  let host = '';
  try { host = new URL(href).hostname.replace(/^www\./, ''); } catch { return 'Link'; }
  if (host === 'chat.whatsapp.com' || host === 'wa.me' || host.endsWith('whatsapp.com')) return 'WhatsApp';
  if (host === 't.me' || host === 'telegram.me' || host.endsWith('telegram.org')) return 'Telegram';
  if (host === 'discord.gg' || host.endsWith('discord.com') || host.endsWith('discord.gg')) return 'Discord';
  if (host.endsWith('instagram.com')) return 'Instagram';
  if (host.endsWith('facebook.com') || host === 'fb.me' || host === 'fb.com') return 'Facebook';
  if (host === 'groups.google.com') return 'Google Groups';
  if (host.endsWith('reddit.com')) return 'Reddit';
  return 'Link';
}

export function normalizeGroup(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  if (raw.ativo === false) return null;
  const nome = clean(raw.nome, 80);
  const url = safeHttpsUrl(raw.url);
  if (!nome || !url) return null;
  const id = clean(raw.id, 60).toLowerCase();
  return {
    id: /^[a-z0-9][a-z0-9-]{0,59}$/.test(id) ? id : '',
    nome,
    descricao: clean(raw.descricao, 220),
    categoria: clean(raw.categoria, 40) || DEFAULT_CATEGORY,
    plataforma: clean(raw.plataforma, 24) || detectPlatform(url),
    url
  };
}

// Entradas inválidas são descartadas uma a uma: um erro de digitação em um
// grupo não pode derrubar a lista inteira.
export function parseGroups(rawText) {
  if (typeof rawText !== 'string' || rawText.length > MAX_BYTES) throw new Error('GRUPOS_SIZE');
  const data = JSON.parse(rawText);
  if (!data || typeof data !== 'object' || data.schemaVersion !== 1 || !Array.isArray(data.grupos)) {
    throw new Error('GRUPOS_INVALID');
  }
  const seen = new Set();
  const grupos = [];
  let ignorados = 0;
  for (const raw of data.grupos.slice(0, MAX_GRUPOS)) {
    if (raw && typeof raw === 'object' && raw.ativo === false) continue;
    const group = normalizeGroup(raw);
    const key = group && (group.id || group.url);
    if (!group || seen.has(key) || seen.has(group.url)) { ignorados++; continue; }
    seen.add(key); seen.add(group.url);
    grupos.push(group);
  }
  ignorados += Math.max(0, data.grupos.length - MAX_GRUPOS);
  const collator = new Intl.Collator('pt-BR', { sensitivity: 'base' });
  grupos.sort((a, b) => collator.compare(a.categoria, b.categoria) || collator.compare(a.nome, b.nome));
  const categorias = [...new Set(grupos.map(g => g.categoria))]
    .sort((a, b) => (a === DEFAULT_CATEGORY) - (b === DEFAULT_CATEGORY) || collator.compare(a, b));
  return { grupos, categorias, ignorados, atualizadoEm: clean(data.atualizadoEm, 10) };
}

export function filterGroups(grupos, { categoria = '', busca = '' } = {}) {
  const terms = fold(busca).split(/\s+/).filter(Boolean);
  return grupos.filter(g => {
    if (categoria && g.categoria !== categoria) return false;
    if (!terms.length) return true;
    const haystack = fold(`${g.nome} ${g.descricao} ${g.categoria} ${g.plataforma}`);
    return terms.every(term => haystack.includes(term));
  });
}
