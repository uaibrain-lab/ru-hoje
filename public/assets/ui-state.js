// Estados de lista compartilhados (vazio, erro e carregamento) para Grupos e Festas.
// Mesma estrutura e mesmo CSS (.ui-state) em todas as abas.
const ICONS = {
  party: '<path d="m4 20 4.5-11 6.5 6.5L4 20Z"/><path d="M14 4v2M19 9h2M18 5l1.5-1.5M10 4.5l.5 1"/>',
  group: '<circle cx="9" cy="8" r="3"/><path d="M3.5 19a5.5 5.5 0 0 1 11 0"/><path d="M16 5.5a3 3 0 0 1 0 5.5M17 14a5.5 5.5 0 0 1 3.5 5"/>',
  search: '<circle cx="11" cy="11" r="6.5"/><path d="m20 20-4.2-4.2"/>',
  alert: '<circle cx="12" cy="12" r="8"/><path d="M12 8v5M12 16.2v.1"/>'
};

export function uiState({kind = 'empty', title, text = '', icon = '', onRetry = null, retryLabel = 'Tentar novamente'}) {
  const box = document.createElement('div');
  box.className = `ui-state ui-state--${kind}`;
  if (kind === 'error') box.setAttribute('role', 'alert');
  const paths = ICONS[icon || (kind === 'error' ? 'alert' : '')];
  if (paths) {
    const badge = document.createElement('span');
    badge.className = 'ui-state-icon';
    badge.setAttribute('aria-hidden', 'true');
    badge.innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${paths}</svg>`;
    box.append(badge);
  }
  const strong = document.createElement('strong');
  strong.textContent = title;
  box.append(strong);
  if (text) {
    const p = document.createElement('p');
    p.textContent = text;
    box.append(p);
  }
  if (typeof onRetry === 'function') {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'ui-state-retry';
    button.textContent = retryLabel;
    button.addEventListener('click', () => {
      button.disabled = true;
      button.textContent = 'Carregando…';
      onRetry();
    });
    box.append(button);
  }
  return box;
}
