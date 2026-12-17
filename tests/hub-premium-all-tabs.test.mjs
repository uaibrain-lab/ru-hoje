import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const root=new URL('../',import.meta.url);
const html=readFileSync(new URL('public/index.html',root),'utf8');
const css=readFileSync(new URL('public/assets/styles.css',root),'utf8');

test('Festas tem título visível e introdução clara',()=>{
  assert.match(html,/<header class="festas-section-header">[\s\S]*?<h2 id="festas-heading">Festas<\/h2>/);
  assert.doesNotMatch(html,/<h2 id="festas-heading" class="sr-only">/);
  assert.match(css,/\.festas-section-header h2/);
});
test('Grupos tem título, aviso de descentralização, busca e lista',()=>{
  assert.match(html,/<header class="grupos-header">[\s\S]*?<h2 id="grupos-heading">Grupos<\/h2>/);
  assert.match(html,/class="menu-disclaimer grupos-disclaimer" role="note"/);
  assert.match(html,/não são administrados pelo CATM/);
  for(const id of ['grupos-search','grupos-chips','grupos-status','grupos-list'])assert.ok(html.includes('id="'+id+'"'),id);
  assert.match(css,/\.grupo-card\s*\{/);
  assert.match(css,/\.grupos-list\s*\{/);
});
test('Cardápio Festas Grupos usam tokens, foco e movimento reduzido',()=>{
  for(const token of ['--ui-space-2','--ui-space-4','--ui-space-5','--ui-radius-card','--ui-radius-control'])
    assert.ok(css.includes(token));
  assert.match(css,/#bandeco-main \.menu-disclaimer p/);
  assert.match(css,/#bandeco-main \.date-strip\{scroll-snap-type/);
  assert.match(css,/\.festa-poster-trigger:focus-visible/);
  assert.match(css,/@media\(prefers-reduced-motion:reduce\)/);
  assert.match(css,/\.grupo-card:focus-visible/);
});
test('Sem perda de abas, seletor do RU e instalação PWA',()=>{
  for(const id of ['tab-menu','tab-interno','tab-festas','tab-grupos','restaurant-trigger',
                   'date-strip','meal-list','festas-list','grupos-page','interno-frame',
                   'pwa-install-manual'])
    assert.ok(html.includes('id="'+id+'"'),'Faltou '+id);
});
