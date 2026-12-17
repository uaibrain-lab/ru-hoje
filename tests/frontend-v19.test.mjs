import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
const root=new URL('../',import.meta.url);
const get=p=>fs.readFileSync(new URL(p,root),'utf8');
const app=get('public/assets/app.js');
const index=get('public/index.html');
const sw=get('public/service-worker.js');
test('nome do projeto e rodapé corretos',()=>{
  assert.match(index,/<title>Hub UFMG<\/title>/);
  assert.doesNotMatch(index,/>RU Hoje</);
  assert.match(index,/instagram.com\/catmufmg/);
  assert.match(index,/fump.ufmg.br\/cardapio-do-dia/);
});
test('14 dias futuros a partir de hoje, sem dias anteriores',()=>{
  assert.match(app,/for \(let offset = 0; offset < 15; offset\+\+\)/);
  assert.match(app,/dateStrip.scrollLeft = 0/);
});
test('refresco continua exibido e categorias têm ícones',()=>{
  // Ícones SVG de traço (sem emojis) para todas as categorias.
  for (const name of ['Pratos principais','Opção vegetariana','Guarnições','Acompanhamentos','Saladas','Molhos','Sobremesas','Bebidas','Outros'])
    assert.match(app,new RegExp("'"+name+"':'<(?:path|circle)"));
  assert.doesNotMatch(app,/'Bebidas':'🥤'/);
  assert.match(app,/const GROUP_ORDER/);
  assert.doesNotMatch(app,/groupDisplayItems/);
});
test('tema do site publicado acompanha a preferência de cores do sistema',()=>{
  assert.match(index,/matchMedia\('\(prefers-color-scheme: dark\)'\)/);
  assert.match(app,/window\.matchMedia\('\(prefers-color-scheme: dark\)'\)/);
  assert.match(app,/document\.documentElement\.dataset\.theme = active/);
});
test('fotos reais locais para cinco RUs, inclusive saúde e direito distintos',()=>{
  for(const id of ['setorial-i','setorial-ii','direito','saude','ica']){
    assert.ok(fs.statSync(new URL('public/assets/restaurantes/'+id+'.webp',root)).size>1000);
    assert.ok(app.includes('/assets/restaurantes/'+id+'.webp'));
    assert.ok(sw.includes('/assets/restaurantes/'+id+'.webp'));
  }
});
