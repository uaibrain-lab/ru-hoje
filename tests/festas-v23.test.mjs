import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {EVENT_TAGS} from '../public/assets/festas-core.js';
const read=file=>fs.readFileSync(new URL('../'+file,import.meta.url),'utf8');
test('as únicas tags fixas são Open Bar, Open Food e Festa à fantasia',()=>{
  assert.deepEqual([...EVENT_TAGS],['Open Bar','Open Food','Festa à fantasia']);
  const code=['festas.js','festas-shared.js','festas-admin.js'].map(f=>read('public/assets/'+f)).join('\n');
  assert.match(code,/🍹/);assert.match(code,/🍔/);assert.match(code,/🎭/);
  assert.match(code,/admin-show-tag/);assert.match(code,/admin-tag-composer/);
});
test('editor usa upload e remove entrada de URL de imagem e comentário redundante de vagas',()=>{
  const html=read('public/index.html');
  assert.match(html,/id="admin-poster-file"/);
  assert.doesNotMatch(html,/admin-posterUrl|Ou URL HTTPS da imagem|não limita inscrições/);
  const script=['festas.js','festas-shared.js','festas-admin.js'].map(f=>read('public/assets/'+f)).join('\n');
  assert.doesNotMatch(script,/\$\('admin-posterUrl'\)/);
  assert.match(script,/festaTicketAction\('Ingressos','ticket','festa-ticket-action festa-action-primary'\)/);
});
test('Festas mantém descrição completa em detalhes recolhíveis sem propaganda repetida',()=>{
  const code=['festas.js','festas-shared.js','festas-admin.js'].map(f=>read('public/assets/'+f)).join('\n');
  const segment=code.slice(code.indexOf('function renderEvents'),code.indexOf('function setSignupStep'));
  assert.match(segment,/make\('details','festa-description-details'\)/);
  assert.match(segment,/make\('summary','','Sobre a festa'\)/);
  assert.match(segment,/make\('p','festa-description-full',clean\(e\.description,700\)\)/);
  assert.ok(segment.indexOf('festa-description-details')<segment.indexOf('festa-art'));
  assert.doesNotMatch(segment,/Publicidade · Parceria CATM/);
});
test('navegação possui quatro abas e Grupos avisa que os grupos não são administrados pelo CATM',()=>{
  const html=read('public/index.html'),code=['festas.js','festas-shared.js','festas-admin.js'].map(f=>read('public/assets/'+f)).join('\n'),css=read('public/assets/styles.css');
  for(const x of ['tab-menu','tab-festas','tab-interno','tab-grupos','grupos-page','interno-page','interno-frame'])assert.match(html,new RegExp(`id="${x}"`));
  assert.match(code,/initNav\(\)/);
  assert.match(read('public/assets/nav.js'),/id: 'menu'[\s\S]*id: 'interno'[\s\S]*id: 'festas'[\s\S]*id: 'grupos'/);
  assert.match(css,/position:fixed/);assert.match(css,/env\(safe-area-inset-bottom/);
  assert.ok(html.includes('não são administrados pelo CATM'));
  assert.ok(html.includes('descentralizados'));
  assert.doesNotMatch(html,/id="tab-sobre"|id="sobre-page"/);
});
