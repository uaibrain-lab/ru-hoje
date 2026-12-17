// Navegação principal: única fonte da lista de abas.
// Para criar ou remover uma aba, edite TABS e o HTML (botão #tab-<id> e seção da página).
export const TABS = Object.freeze([
  {id: 'menu',   page: 'bandeco-main',  label: 'Cardápio', heading: 'restaurant-label'},
  {id: 'interno', page: 'interno-page', label: 'Ônibus',   heading: 'interno-heading', url: 'onibus'},
  {id: 'festas', page: 'festas-page',   label: 'Festas',   heading: 'festas-heading'},
  {id: 'grupos', page: 'grupos-page',   label: 'Grupos',   heading: 'grupos-heading'}
]);
export const DEFAULT_TAB = 'menu';
export const BASE_TITLE = 'Hub UFMG';

const $ = (id) => document.getElementById(id);
const byId = (id) => TABS.find((tab) => tab.id === id);

// O nome na URL (?aba=) pode diferir do id interno: "onibus" é a URL canônica de "interno".
// Nomes desconhecidos (inclusive links antigos como ?aba=sobre) caem no Cardápio.
export function tabFromSearch(search) {
  const name = new URLSearchParams(search).get('aba');
  return TABS.find((tab) => (tab.url ?? tab.id) === name || tab.id === name)?.id ?? DEFAULT_TAB;
}
export const tabFromLocation = () => tabFromSearch(window.location.search);
export const isMenuLocation = () => tabFromLocation() === DEFAULT_TAB;

export function titleFor(tabId) {
  const tab = byId(tabId);
  return !tab || tab.id === DEFAULT_TAB ? BASE_TITLE : `${tab.label} · ${BASE_TITLE}`;
}

function focusHeading(tab) {
  const heading = $(tab.heading);
  if (!heading) return;
  if (!heading.hasAttribute('tabindex')) heading.tabIndex = -1;
  heading.focus({preventScroll: true});
}

// Eventos: "hub:tab:switched" (DOM já atualizado, antes do histórico) para quem precisa reagir
// a qualquer troca; "hub:menu:activated/deactivated" e "hub:grupos:activated" seguem existindo.
export function switchTab(tabId, historyMode = 'push', {focus = false} = {}) {
  const target = byId(tabId);
  if (!target) return;
  const changed = $(target.page).hidden;
  document.querySelector('.site-wrap')?.classList.toggle('interno-active', tabId === 'interno');
  const footer = document.querySelector('.footer');
  if (footer) footer.hidden = tabId === 'interno';
  for (const tab of TABS) {
    $(tab.page).hidden = tab.id !== tabId;
    const button = $('tab-' + tab.id);
    button.setAttribute('aria-current', tab.id === tabId ? 'page' : 'false');
    button.classList.toggle('is-active', tab.id === tabId);
  }
  window.dispatchEvent(new CustomEvent('hub:tab:switched', {detail: {tab: tabId, changed}}));
  if (changed && historyMode === 'push') {
    const url = new URL(window.location.href);
    if (tabId === DEFAULT_TAB) url.searchParams.delete('aba');
    else url.searchParams.set('aba', target.url ?? target.id);
    if (tabId !== 'interno') url.searchParams.delete('tipo');
    window.history.pushState({hubTab: tabId}, '', url);
  }
  document.title = titleFor(tabId);
  if (changed) {
    window.dispatchEvent(new Event(tabId === DEFAULT_TAB ? 'hub:menu:activated' : 'hub:menu:deactivated'));
    if (tabId === 'grupos') window.dispatchEvent(new Event('hub:grupos:activated'));
    window.scrollTo(0, 0);
    if (focus) focusHeading(target);
  }
}

export function initNav() {
  for (const tab of TABS) $('tab-' + tab.id).addEventListener('click', () => switchTab(tab.id, 'push', {focus: true}));
  window.addEventListener('popstate', () => switchTab(tabFromLocation(), 'none', {focus: true}));
  switchTab(tabFromLocation(), 'none');
}
