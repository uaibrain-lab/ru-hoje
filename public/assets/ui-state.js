// Estados de lista compartilhados (vazio, erro e carregamento) para Grupos e Festas.
// Mesma estrutura e mesmo CSS (.ui-state) em todas as abas.
export function uiState({kind = 'empty', title, text = '', onRetry = null, retryLabel = 'Tentar novamente'}) {
  const box = document.createElement('div');
  box.className = `ui-state ui-state--${kind}`;
  if (kind === 'error') box.setAttribute('role', 'alert');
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
