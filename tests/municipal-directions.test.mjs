import test from 'node:test';
import assert from 'node:assert/strict';
import '../public/assets/municipal-directions.js';
const {label,labels}=globalThis.HubMunicipalDirections;
const stops={P:['Estação Pampulha - Plataforma G1'],Q:['Estação Pampulha - Plataforma F4'],C:['Avenida Bernardo Monteiro 640'],S:['Estação São Gabriel - Plataforma A1'],B:['Rua Souza Gomes 972']};
const route={name:'Estação Pampulha / Centro / Hospitais'};
test('linha 51: circuito completo não é um sentido de ida à estação',()=>{
  const patterns=['Estação Pampulha','Estação Pampulha (Direta Manha)','Estação Pampulha (Direta Tarde)','ESTACAO PAMPULHA / CENTRO / HOSPITAIS - MADRUGAO'].map(headsign=>({headsign,stops:['P','C','P']}));
  assert.deepEqual(labels(patterns,route,stops),['Centro / Hospitais · circular','Centro / Hospitais · circular · Direta manhã','Centro / Hospitais · circular · Direta Tarde','Centro / Hospitais · circular · Madrugão']);
});
test('plataformas distintas na mesma estação não criam sentido falso',()=>{
  assert.equal(label({headsign:'Estação Pampulha',stops:['P','C','Q']},route,stops),'Centro / Hospitais · circular');
});
test('última estação prevalece sobre headsign inconsistente',()=>{
  assert.equal(label({headsign:'São Bernardo (São Bernardo/Estação Pampulha)',stops:['B','P']},{name:'Estação Pampulha / São Bernardo'},stops),'Estação Pampulha');
  assert.equal(label({headsign:'Estação Pampulha / São Bernardo',stops:['P','B']},{name:'Estação Pampulha / São Bernardo'},stops),'São Bernardo');
  assert.equal(label({headsign:'Centro',stops:['P','S']},route,stops),'Estação São Gabriel');
});
test('sentido bairro confiável e nomes idênticos de variantes',()=>{
  const p={headsign:'São Bernardo (São Bernardo/Estação Pampulha)',stops:['P','B']};
  assert.equal(label(p,{name:'Estação Pampulha / São Bernardo'},stops),'São Bernardo');
  assert.deepEqual(labels([p,p],{name:'Estação Pampulha / São Bernardo'},stops),['São Bernardo · opção 1','São Bernardo · opção 2']);
});
test('não inventa bairro nem direção se faltam informações',()=>{
  assert.equal(label({headsign:'Centro',stops:['B','C']},{name:'Linha teste'},stops),'Centro');
  assert.equal(label({headsign:'',stops:['B','B']},{name:'Linha teste'},stops),'Circular');
});
