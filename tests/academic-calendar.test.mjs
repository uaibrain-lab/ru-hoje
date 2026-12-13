import test from 'node:test';
import assert from 'node:assert/strict';
import {hoursFor,currentOpening,weeklySummary} from '../public/assets/hours.js';
import {isNonOperatingDay} from '../public/assets/date-availability.js';
const c=globalThis.HubAcademicCalendar;
const time=(iso,h='12:00')=>new Date(iso+'T'+h+':00-03:00');
test('CEPE: fronteiras de férias e semestre',()=>{
  for(const [iso,expected] of [['2026-12-07','feriasRecessos'],['2027-02-26','feriasRecessos'],['2027-03-01','diasUteis'],['2027-07-05','feriasRecessos'],['2027-08-02','diasUteis'],['2027-12-06','feriasRecessos']])assert.equal(c.transportDay(time(iso)).category,expected);
  assert.equal(c.transportDay(time('2026-12-13')).operates,false);
  assert.equal(c.transportDay(time('2027-01-09')).category,'sabado');
  assert.equal(c.localDate(new Date('2027-03-01T02:59:00Z')).iso,'2027-02-28');
});
test('Fump: horários, unidades fechadas, exceções e retorno',()=>{
  for(const id of ['setorial-i','direito']){assert.deepEqual(hoursFor(id,'2026-12-14'),[]);assert.match(currentOpening(id,time('2026-12-14')).message,/férias/);assert.ok(hoursFor(id,'2027-03-01').length);}
  assert.deepEqual(hoursFor('setorial-ii','2026-12-07'),[]);
  assert.deepEqual(hoursFor('saude','2026-12-07'),[]);
  assert.deepEqual(hoursFor('saude','2026-12-08'),[]);
  for(const iso of ['2026-12-07','2026-12-08','2026-12-09'])assert.deepEqual(hoursFor('ica',iso).map(x=>[x.id,x.start,x.end]),[['almoco','11:00','13:00']]);
  for(const iso of ['2026-12-24','2026-12-25','2026-12-31','2027-01-01','2027-01-09'])for(const id of ['saude','setorial-ii','ica'])assert.deepEqual(hoursFor(id,iso),[]);
  assert.deepEqual(hoursFor('saude','2027-01-04').map(x=>[x.start,x.end]),[['07:00','08:00'],['11:00','13:00'],['17:00','19:00']]);
  assert.equal(hoursFor('ica','2027-01-04').length,1);
  assert.equal(isNonOperatingDay('2026-12-14','setorial-i'),true);
  assert.equal(weeklySummary('saude','2026-12-24')[0].services.length,0);
  assert.equal(hoursFor('saude','2027-03-01')[1].end,'14:00');
});

import {readFileSync} from 'node:fs';
const remote=JSON.parse(readFileSync(new URL('../public/data/operacao.json',import.meta.url),'utf8'));
test('JSON publicado e fallback válidos; rejeita dados incorretos',()=>{
  assert.equal(c.valid(remote),true);assert.equal(c.valid(c.snapshot()),true);
  for(const mutate of [x=>x.schemaVersion=2,x=>x.breaks[0].start='2026-02-30',x=>x.regularHours.saude.weekdays.cafe=['08:00','07:00'],x=>x.sources.ru='javascript:alert(1)',x=>x.transportDepartures.DU10=['99:00']]){const x=structuredClone(c.snapshot());mutate(x);assert.equal(c.valid(x),false)}
});
test('atualização remota atômica, horário alterado, erro preserva última versão e rollback',async()=>{
  const baseline=structuredClone(c.snapshot());const x=structuredClone(baseline);x.regularHours.saude.weekdays.almoco=['11:20','13:40'];x.transportOverrides.push({date:'2027-03-01',category:'feriasRecessos',operates:false});x.transportDepartures.DU10=['07:00'];
  const fetchJson=payload=>async()=>new Response(JSON.stringify(payload));
  try{assert.equal(await c.refresh({force:true,fetchFn:fetchJson(x)}),true);assert.equal(hoursFor('saude','2027-03-01')[1].start,'11:20');assert.equal(c.transportDay(time('2027-03-01')).operates,false);assert.deepEqual(c.departures('DU10',[]),['07:00']);assert.equal(await c.refresh({force:true,fetchFn:fetchJson({schemaVersion:2})}),false);assert.equal(hoursFor('saude','2027-03-01')[1].start,'11:20');assert.equal(await c.refresh({force:true,fetchFn:async()=>{throw Error('offline')}}),false);assert.equal(c.snapshot().schemaVersion,1);}finally{await c.refresh({force:true,fetchFn:fetchJson(baseline)})}
  assert.equal(hoursFor('saude','2027-03-01')[1].start,'10:30');
});

test('horários externos só apontam para IDs reais do catálogo dos internos',()=>{
  const html=readFileSync(new URL('../public/interno/index.html',import.meta.url),'utf8');
  const ids=new Set(remote.transportCatalog.linhas.categoriasDias.flatMap(g=>g.linhas.map(l=>l.idRota)));
  assert.ok(ids.size>0);
  for(const id of Object.keys(remote.transportDepartures))assert.ok(ids.has(id),'idRota desconhecido: '+id);
});

test('lista vazia de partidas é válida e representa suspensão de uma linha',()=>{
  const x=structuredClone(c.snapshot());x.transportDepartures.DU10=[];assert.equal(c.valid(x),true);
  const html=readFileSync(new URL('../public/interno/index.html',import.meta.url),'utf8');assert.match(html,/if\(!hs\.length\)return/);
});

test('catálogo remoto valida paradas, trajetos, coordenadas e referências',()=>{
  const d=remote.transportCatalog;assert.equal(c.validCatalog(d),true);
  for(const mutate of [x=>x.paradas[0].coordenadas=[100,0],x=>x.paradas[0].nome='<img src=x>',x=>x.paradas.push(x.paradas[0]),x=>x.linhas.categoriasDias[0].linhas[0].itinerarioParadasIds.push('P999'),x=>x.linhas.categoriasDias[0].linhas[0].corHex='red;position:fixed']){const x=structuredClone(d);mutate(x);assert.equal(c.validCatalog(x),false)}
  const x=structuredClone(remote);x.transportDepartures.UNKNOWN=['07:00'];assert.equal(c.valid(x),false);
});

test('avisos, links e regras de sentido são dados validados e opcionais',()=>{
  const c=globalThis.HubAcademicCalendar,x=structuredClone(c.snapshot());
  x.notices=[{id:'qa',scope:'ru',start:'2026-12-13',end:'2026-12-14',text:'Aviso de teste'}];
  x.institutionalLinks=[{id:'catm',kind:'footer',label:'CATM',url:'https://www.instagram.com/catmufmg/'}];
  assert.equal(c.valid(x),true);
  for(const mutate of [y=>y.notices[0].text='<script>',y=>y.notices[0].end='2026-01-01',y=>y.institutionalLinks[0].url='javascript:alert(1)',y=>y.municipalDirectionRules=[{patternId:'bad',routeCode:'51',firstStop:'1',lastStop:'1',stopSequence:['1','2','1'],segments:[{from:'1',through:'2',destination:'Centro'}]}]]){const y=structuredClone(x);mutate(y);assert.equal(c.valid(y),false)}
});

test('URLs institucionais não colidem com a constante do endpoint operacional',()=>{const x=structuredClone(c.snapshot());x.institutionalLinks=[{id:'catm',kind:'footer',label:'CATM',url:'https://www.instagram.com/catmufmg/'}];assert.equal(c.valid(x),true);x.institutionalLinks[0].url='https://user:pass@example.com/';assert.equal(c.valid(x),false)});

test('dados reais do GitHub governam horários e atualização remota sem deploy',async()=>{
  const baseline=structuredClone(c.snapshot());
  const fetchJson=payload=>async()=>new Response(JSON.stringify(payload));
  try{
    await c.refresh({force:true,fetchFn:fetchJson(remote)});
    for(const period of remote.ruPeriods){
      for(const [id,unit] of Object.entries(period.units)){
        const day=new Date(period.start+'T12:00:00Z');
        while(day.toISOString().slice(0,10)<=period.end){
          const iso=day.toISOString().slice(0,10);
          const override=remote.ruOverrides.find(o=>o.date===iso)?.units[id];
          const expected=override??(day.getUTCDay()===0?{}:day.getUTCDay()===6?unit.saturday:unit.weekdays);
          assert.deepEqual(hoursFor(id,iso).map(s=>[s.id,s.start,s.end]),['cafe','almoco','jantar'].filter(k=>expected[k]).map(k=>[k,...expected[k]]));
          day.setUTCDate(day.getUTCDate()+1);
        }
      }
    }
    const edited=structuredClone(remote),iso='2099-01-05';
    edited.ruOverrides.push({date:iso,units:{saude:{cafe:null,almoco:['11:15','13:15'],jantar:null}}});
    assert.equal(await c.refresh({force:true,fetchFn:fetchJson(edited)}),true);
    assert.deepEqual(hoursFor('saude',iso).map(s=>[s.id,s.start,s.end]),[['almoco','11:15','13:15']]);
    assert.match(currentOpening('saude',time(iso,'11:00')).message,/abre às 11h15/);
    assert.ok(weeklySummary('saude',iso)[0].services.includes('Almoço 11h15–13h15'));
    assert.equal(await c.refresh({force:true,fetchFn:async()=>{throw Error('offline')}}),false);
    assert.equal(hoursFor('saude',iso)[0].start,'11:15');
  }finally{await c.refresh({force:true,fetchFn:fetchJson(baseline)});}
});
test('restrição Fump aparece apenas no card de café, nunca no horário do RU',()=>{
  const app=readFileSync(new URL('../public/assets/app.js',import.meta.url),'utf8');
  const occurrences=app.split('\n').filter(line=>line.includes('Exclusivo pra FUMP I, II e III'));
  assert.equal(occurrences.length,1);
  assert.match(occurrences[0],/if\(mealId === 'cafe'\)/);
});
