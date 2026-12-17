import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {TABS,DEFAULT_TAB,tabFromSearch,titleFor} from '../public/assets/nav.js';

const html=readFileSync(new URL('../public/index.html',import.meta.url),'utf8');

test('cada aba de nav.js tem botão, página e título no HTML',()=>{
  assert.deepEqual(TABS.map(t=>t.id),['menu','interno','festas','grupos']);
  for(const tab of TABS){
    assert.match(html,new RegExp(`id="tab-${tab.id}"[^>]*aria-controls="${tab.page}"`),`botão de ${tab.id}`);
    assert.ok(html.includes(`id="${tab.page}"`),`página ${tab.page}`);
    assert.ok(html.includes(`id="${tab.heading}"`),`título ${tab.heading}`);
    assert.ok(html.includes(`<span>${tab.label}</span>`),`rótulo ${tab.label}`);
  }
  assert.equal((html.match(/id="tab-[a-z]+"/g)||[]).length,TABS.length,'botão sem aba em nav.js');
});
test('a URL ?aba= escolhe a aba; desconhecidas e links antigos caem no Cardápio',()=>{
  assert.equal(tabFromSearch(''),DEFAULT_TAB);
  assert.equal(tabFromSearch('?aba=grupos'),'grupos');
  assert.equal(tabFromSearch('?aba=festas'),'festas');
  assert.equal(tabFromSearch('?aba=onibus'),'interno');
  assert.equal(tabFromSearch('?aba=interno'),'interno');
  assert.equal(tabFromSearch('?aba=sobre'),'menu');
  assert.equal(tabFromSearch('?aba=%3Cscript%3E'),'menu');
});
test('título da página muda por aba',()=>{
  assert.equal(titleFor('menu'),'Hub UFMG');
  assert.equal(titleFor('grupos'),'Grupos · Hub UFMG');
  assert.equal(titleFor('interno'),'Ônibus · Hub UFMG');
  assert.equal(titleFor('inexistente'),'Hub UFMG');
});
test('service worker guarda nav.js e festas.js usa initNav',()=>{
  assert.match(readFileSync(new URL('../public/service-worker.js',import.meta.url),'utf8'),/\/assets\/nav\.js/);
  assert.match(readFileSync(new URL('../public/assets/festas.js',import.meta.url),'utf8'),/initNav\(\)/);
});
test('ui-state.js é compartilhado por Grupos e Festas e está no service worker',()=>{
  const sw=readFileSync(new URL('../public/service-worker.js',import.meta.url),'utf8');
  assert.ok((sw.match(/\/assets\/ui-state\.js/g)||[]).length>=2);
  for(const f of ['grupos.js','festas.js']) assert.match(readFileSync(new URL('../public/assets/'+f,import.meta.url),'utf8'),/from '\.\/ui-state\.js'/);
});
