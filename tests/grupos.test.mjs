import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {parseGroups,filterGroups,safeHttpsUrl,detectPlatform,MAX_GRUPOS} from '../public/assets/grupos-core.js';

const read=(name)=>readFileSync(new URL('../'+name,import.meta.url),'utf8');
const doc=(grupos)=>JSON.stringify({schemaVersion:1,atualizadoEm:'2026-12-17',grupos});
const ok=(extra={})=>({id:'medicina-ufmg',nome:'Medicina UFMG',descricao:'Avisos da graduação',categoria:'Cursos',url:'https://chat.whatsapp.com/abc123',...extra});

test('public/data/grupos.json publicado é válido e não tem entradas descartadas',()=>{
  const parsed=parseGroups(read('public/data/grupos.json'));
  assert.equal(parsed.ignorados,0,'há entradas inválidas ou duplicadas em grupos.json');
  assert.ok(parsed.grupos.length<=MAX_GRUPOS);
});
test('lista é lida do GitHub e cai para a cópia local, sem deploy para atualizar',()=>{
  const js=read('public/assets/grupos.js');
  assert.match(js,/raw\.githubusercontent\.com\/uaibrain-lab\/ru-hoje\/main\/public\/data\/grupos\.json/);
  assert.match(js,/'\/data\/grupos\.json'/);
  assert.match(js,/credentials: 'omit'/);
  assert.doesNotMatch(js,/innerHTML/);
});
test('aceita grupo válido e detecta a plataforma pelo endereço',()=>{
  const {grupos,categorias}=parseGroups(doc([ok(),ok({id:'tg',nome:'Caronas',categoria:'Caronas',url:'https://t.me/caronasufmg'})]));
  assert.equal(grupos.length,2);
  assert.deepEqual(categorias,['Caronas','Cursos']);
  assert.equal(grupos.find(g=>g.id==='medicina-ufmg').plataforma,'WhatsApp');
  assert.equal(grupos.find(g=>g.id==='tg').plataforma,'Telegram');
  assert.equal(detectPlatform('https://discord.gg/xyz'),'Discord');
  assert.equal(detectPlatform('https://exemplo.com/x'),'Link');
});
test('rejeita links que não são https seguros',()=>{
  for(const bad of ['http://chat.whatsapp.com/x','javascript:alert(1)','data:text/html,x','https://user:pw@t.me/x','https://localhost/x','//t.me/x','','   '])
    assert.equal(safeHttpsUrl(bad),'',bad);
  const {grupos,ignorados}=parseGroups(doc([ok({url:'javascript:alert(1)'}),ok({id:'b',url:'http://t.me/x'}),ok({id:'c',url:'https://t.me/ok'})]));
  assert.equal(grupos.length,1);
  assert.equal(ignorados,2);
});
test('um item quebrado não derruba os outros; duplicados e ativo:false são ignorados',()=>{
  const {grupos}=parseGroups(doc([null,'x',42,{nome:'sem link'},ok(),ok({id:'outro-id'}),ok({id:'oculto',url:'https://t.me/oculto',ativo:false})]));
  assert.equal(grupos.length,1);
  assert.equal(grupos[0].id,'medicina-ufmg');
});
test('texto do JSON é limpo e limitado',()=>{
  const {grupos}=parseGroups(doc([ok({nome:'  A\u0000   B  '+'x'.repeat(200),descricao:'d'.repeat(900)})]));
  assert.ok(!/[\u0000-\u001f]/.test(grupos[0].nome));
  assert.ok(grupos[0].nome.length<=80);
  assert.ok(grupos[0].descricao.length<=220);
});
test('rejeita documento com versão ou formato errado',()=>{
  assert.throws(()=>parseGroups('{"schemaVersion":2,"grupos":[]}'));
  assert.throws(()=>parseGroups('{"schemaVersion":1,"grupos":{}}'));
  assert.throws(()=>parseGroups('não é json'));
  assert.throws(()=>parseGroups('x'.repeat(600*1024)));
});
test('busca ignora acentos e maiúsculas e combina com categoria',()=>{
  const {grupos}=parseGroups(doc([
    ok(),
    ok({id:'rep',nome:'Repúblicas e moradia',categoria:'Moradia',descricao:'Vagas perto do campus',url:'https://t.me/rep'})
  ]));
  assert.deepEqual(filterGroups(grupos,{busca:'REPUBLICAS'}).map(g=>g.id),['rep']);
  assert.deepEqual(filterGroups(grupos,{busca:'graduacao'}).map(g=>g.id),['medicina-ufmg']);
  assert.equal(filterGroups(grupos,{categoria:'Moradia',busca:'medicina'}).length,0);
  assert.equal(filterGroups(grupos,{}).length,2);
});
test('aba Grupos substitui Sobre e mantém o aviso de descentralização',()=>{
  const html=read('public/index.html');
  assert.doesNotMatch(html,/tab-sobre|sobre-page|Sobre o CATM/);
  assert.match(html,/não são administrados pelo CATM/);
  assert.match(html,/descentralizados/);
  assert.match(html,/O CATM apenas divulga os links/);
  assert.match(html,/instagram\.com\/catmufmg/);
  assert.match(html,/Não são aceitos grupos vinculados a iniciativas privadas/);
  assert.doesNotMatch(read('public/assets/grupos.js'),/grupo-platform/);
  const sw=read('public/service-worker.js');
  assert.match(sw,/\/assets\/grupos\.js/);
  assert.match(sw,/\/assets\/grupos-core\.js/);
});
test('lista é ordenada de A a Z pelo nome, ignorando acentos e maiúsculas',()=>{
  const {grupos}=parseGroups(doc([
    ok({id:'z',nome:'Zebra',categoria:'A',url:'https://t.me/z'}),
    ok({id:'a',nome:'Árvore',categoria:'Z',url:'https://t.me/a'}),
    ok({id:'b',nome:'bola',categoria:'M',url:'https://t.me/b'})
  ]));
  assert.deepEqual(grupos.map(g=>g.nome),['Árvore','bola','Zebra']);
});
