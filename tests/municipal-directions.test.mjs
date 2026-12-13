import test from 'node:test';
import assert from 'node:assert/strict';
import '../public/assets/municipal-directions.js';
const {label,labels}=globalThis.HubMunicipalDirections;
const stops={P:['Estação Pampulha - Plataforma G1'],Q:['Estação Pampulha - Plataforma F4'],C:['Avenida Bernardo Monteiro 640'],S:['Estação São Gabriel - Plataforma A1'],B:['Rua Souza Gomes 972']};
const route={code:'51',name:'Estação Pampulha / Centro / Hospitais'};
test('linha 51: circuito completo não é um sentido de ida à estação',()=>{
  const patterns=['Estação Pampulha','Estação Pampulha (Direta Manha)','Estação Pampulha (Direta Tarde)','ESTACAO PAMPULHA / CENTRO / HOSPITAIS - MADRUGAO'].map(headsign=>({headsign,stops:['P','C','P']}));
  assert.deepEqual(labels(patterns,route,stops),['Via Centro / Hospitais · circular','Via Centro / Hospitais · circular · Direta manhã','Via Centro / Hospitais · circular · Direta tarde','Via Centro / Hospitais · circular · Madrugão']);
});
test('plataformas distintas na mesma estação não criam sentido falso',()=>{
  assert.equal(label({headsign:'Estação Pampulha',stops:['P','C','Q']},route,stops),'Via Centro / Hospitais · circular');
});
test('última estação prevalece sobre headsign inconsistente',()=>{
  assert.equal(label({headsign:'São Bernardo (São Bernardo/Estação Pampulha)',stops:['B','P']},{name:'Estação Pampulha / São Bernardo'},stops),'Estação Pampulha');
  assert.equal(label({headsign:'Estação Pampulha / São Bernardo',stops:['P','B']},{name:'Estação Pampulha / São Bernardo'},stops),'São Bernardo');
  assert.equal(label({headsign:'Centro',stops:['P','S']},route,stops),'Estação São Gabriel');
});
test('sentido bairro confiável e nomes idênticos de variantes',()=>{
  const p={headsign:'São Bernardo (São Bernardo/Estação Pampulha)',stops:['P','B']};
  assert.equal(label(p,{name:'Estação Pampulha / São Bernardo'},stops),'São Bernardo');
  assert.deepEqual(labels([p,p],{name:'Estação Pampulha / São Bernardo'},stops),['São Bernardo · 2 paradas · opção 1','São Bernardo · 2 paradas · opção 2']);
});
test('não inventa bairro nem direção se faltam informações',()=>{
  assert.equal(label({headsign:'Centro',stops:['B','C']},{name:'Linha teste'},stops),'Centro');
  assert.equal(label({headsign:'',stops:['B','B']},{name:'Linha teste'},stops),'Circular');
});

import {readFileSync} from 'node:fs';
const fixture=JSON.parse(readFileSync(new URL('./fixtures/municipal-line51-audit.json',import.meta.url),'utf8'));
const api=globalThis.HubMunicipalDirections;
test('linha 51 real: sequência da Antônio Carlos distingue ida e retorno sem adivinhar trecho central',()=>{
  const p=fixture.patterns.find(p=>p.id==='1ae14649cb9ebe3ee05c');
  assert.equal(api.directionAtStop(p,fixture.route,fixture.stops,'14791950'),'Centro / Hospitais');
  assert.equal(api.directionAtStop(p,fixture.route,fixture.stops,'14791948'),'Estação Pampulha');
  assert.equal(api.directionAtStop(p,fixture.route,fixture.stops,'14792447'),null);
  assert.equal(api.directionAtStop(p,fixture.route,fixture.stops,'15252267'),null);
  assert.equal(api.consensusAtStop([p],fixture.route,fixture.stops,'14791948'),'Estação Pampulha');
  assert.equal(api.directionAtStop({...p,id:'new-unreviewed-pattern'},fixture.route,fixture.stops,'14791948'),null);
});
test('madrugão real: paradas diferentes, sentido verificado',()=>{
  const p=fixture.patterns.find(p=>p.id==='7a33815830de10c80f83');
  assert.equal(api.directionAtStop(p,fixture.route,fixture.stops,'14791501'),'Centro / Hospitais');
  assert.equal(api.directionAtStop(p,fixture.route,fixture.stops,'14787118'),'Estação Pampulha');
  assert.equal(api.directionAtStop(p,fixture.route,fixture.stops,'14792447'),null);
});
test('retorno curto de 5250 não herda o destino Betânia',()=>{
  const p={headsign:'Estação Pampulha (Direta/Retorno Cefet I)',stops:['P','C','Q']};
  assert.equal(label(p,{code:'5250',name:'Estação Pampulha / Betania'},stops),'Circular · Estação Pampulha · Direta/Retorno Cefet I');
});
test('sentidos opostos no mesmo ponto não geram falso destino em tempo real',()=>{
  const a={headsign:'Centro',stops:['B','C']},b={headsign:'Bairro',stops:['C','B']};
  assert.equal(api.consensusAtStop([a,b],{name:'Centro/Bairro'},stops,'C'),null);
});

test('ponto com nome de estação não apaga o bairro declarado',()=>{
  const s={...stops,Z:['Estação Ponto São José']};
  assert.equal(label({headsign:'Jardim Alvorada',stops:['B','Z']},{code:'3501A',name:'Jardim Alvorada/São Marcos'},s),'Jardim Alvorada · até São José');
});

const segmentFixture=JSON.parse(readFileSync(new URL('./fixtures/municipal-circular-segments.json',import.meta.url),'utf8'));
test('607 real: ciclo contém duas viagens independentes completas',()=>{
  const r=segmentFixture.routes.find(r=>r.code==='607'),siblings=segmentFixture.patterns.filter(p=>p.route===r.id);
  const p=siblings.find(p=>p.id==='c1bae15e841dcafbfdc6'),s=segmentFixture.stops;
  const segments=api.verifiedSegments(p,r,s,siblings);
  assert.equal(segments.length,2);
  assert.equal(api.directionAtStop(p,r,s,p.stops[1],siblings),'Esplendor');
  assert.equal(api.directionAtStop(p,r,s,p.stops[31],siblings),'Estação Vilarinho');
  assert.equal(api.directionAtStop(p,r,s,p.stops[0],siblings),null);
  const reverse={...siblings.find(p=>p.id==='44fbba5a43a2d9caf1c8'),stops:[...siblings.find(p=>p.id==='44fbba5a43a2d9caf1c8').stops].reverse()};
  assert.equal(api.verifiedSegments(p,r,s,[reverse]).length,0);
});
test('não usa viagem de outra linha nem sequência aproximada',()=>{
  const r={id:'R',code:'T',name:'Estação Pampulha / Bairro'},s={...stops,X:['Rua X'],Y:['Rua Y']};
  const p={id:'loop',route:'R',headsign:'Estação Pampulha',stops:['P','X','Y','C','P']};
  const leg={id:'leg',route:'R',headsign:'Bairro',stops:['P','X','Y']};
  assert.equal(api.directionAtStop(p,r,s,'X',[leg]),'Bairro');
  assert.equal(api.directionAtStop(p,r,s,'X',[{...leg,route:'OTHER'}]),null);
  assert.equal(api.directionAtStop(p,r,s,'X',[{...leg,stops:['P','X','C']}]),null);
  assert.equal(api.directionAtStop(p,r,s,'Y',[leg]),null);
  const conflict={...leg,id:'other',headsign:'Outro'};
  assert.equal(api.directionAtStop(p,r,s,'X',[leg,conflict]),'Bairro');
});

const approachFixture=JSON.parse(readFileSync(new URL('./fixtures/municipal-terminal-approaches.json',import.meta.url),'utf8'));
test('3050 real: somente a aproximação final coincidente recebe destino Diamante',()=>{
  const r=approachFixture.routes.find(r=>r.code==='3050'),siblings=approachFixture.patterns.filter(p=>p.route===r.id),s=approachFixture.stops;
  const p=siblings.find(p=>p.id==='8ac6122bb237595a8b44');
  const seg=api.verifiedSegments(p,r,s,siblings).find(x=>x.evidence==='terminal-approach');
  assert.ok(seg);assert.equal(seg.start,49);assert.equal(seg.end,75);
  assert.equal(api.directionAtStop(p,r,s,p.stops[50],siblings),'Estação Diamante');
  assert.equal(api.directionAtStop(p,r,s,p.stops[0],siblings),null);
});
test('aproximação parcial não aceita parada repetida, ordem invertida ou quatro pontos',()=>{
  const r={id:'R',name:'Estação Pampulha / Bairro'},s={...stops,A:['Rua A'],X:['Rua X'],Y:['Rua Y'],Z:['Rua Z'],W:['Rua W'],V:['Rua V']};
  const p={route:'R',headsign:'Estação Pampulha',stops:['P','A','X','Y','Z','W','P']};
  const leg={route:'R',headsign:'Estação Pampulha',stops:['B','V','X','Y','Z','W','P']};
  assert.equal(api.directionAtStop(p,r,s,'Y',[leg]),'Estação Pampulha');
  assert.equal(api.directionAtStop(p,r,s,'A',[leg]),null);
  assert.equal(api.directionAtStop(p,r,s,'Y',[{...leg,stops:['B','V','Y','X','Z','W','P']}]),null);
  assert.equal(api.directionAtStop({...p,stops:['P','A','Y','X','Y','Z','W','P']},r,s,'Y',[leg]),null);
  assert.equal(api.directionAtStop(p,r,s,'Y',[{...leg,headsign:'Outro bairro'}]),null);
});

test('regra revisada só funciona na sequência exata e aceita correção de dados',()=>{
  const p=fixture.patterns.find(p=>p.id==='1ae14649cb9ebe3ee05c'),r=fixture.route,s=fixture.stops;
  const original=globalThis.HubAcademicCalendar;
  try{
    globalThis.HubAcademicCalendar={municipalDirectionRules:()=>[{patternId:p.id,routeCode:'51',firstStop:p.stops[0],lastStop:p.stops.at(-1),stopSequence:p.stops,segments:[{from:'14791950',through:'14791950',destination:'Centro — teste'}]}]};
    assert.equal(api.directionAtStop(p,r,s,'14791950'),'Centro — teste');
    assert.equal(api.directionAtStop({...p,stops:[...p.stops.slice(0,4),'999',...p.stops.slice(5)]},r,s,'14791950'),null);
    globalThis.HubAcademicCalendar={municipalDirectionRules:()=>[]};
    assert.equal(api.directionAtStop(p,r,s,'14791950'),null);
  }finally{if(original===undefined)delete globalThis.HubAcademicCalendar;else globalThis.HubAcademicCalendar=original;}
});
