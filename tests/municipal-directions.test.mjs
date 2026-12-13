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

// Exact GTFS 202612131932 sequences from PBH/SUMOB, independently pinned here.
const pampulhaReviewed = [
  {
    "pattern": {
      "id": "6c972816255189fbef6e",
      "route": "561852",
      "headsign": "Estação Ponto São Jose (Via Ouro Preto)",
      "stops": [
        "14784715",
        "14790303",
        "14792408",
        "14790344",
        "14786247",
        "14793387",
        "14784621",
        "14784141",
        "14785833",
        "14786927",
        "14789143",
        "14787947",
        "14791291",
        "14785797",
        "14788944",
        "14784630",
        "14786774",
        "14787569",
        "14784247",
        "14791639",
        "14792242",
        "14793278",
        "14789285",
        "14790813",
        "14786773",
        "14787516",
        "14789593",
        "14787974",
        "14786763",
        "14787584",
        "14787400",
        "14792850",
        "14786987",
        "14787479",
        "14790944",
        "14792800",
        "14792868",
        "14791977",
        "14790841",
        "14790289",
        "14789129",
        "14788261",
        "14787644",
        "14784383",
        "14790845",
        "14789754",
        "14791094",
        "14791384",
        "14786690",
        "14786233",
        "14785682",
        "14793134",
        "14788105",
        "14792199",
        "14791494",
        "14788587",
        "14787375",
        "14790906",
        "14784592",
        "14789147",
        "14789718",
        "14791287",
        "14787947",
        "14789103",
        "14786959",
        "14785738",
        "14784124",
        "14784624",
        "14792306",
        "14786360",
        "14790359",
        "14789337",
        "14784206",
        "14784715"
      ]
    },
    "route": {
      "id": "561852",
      "code": "506",
      "name": "Estação Ponto São Jose / Avenida Antonio Carlos"
    },
    "first": [
      "Estação Ponto São José",
      -19.90118634,
      -43.99107657
    ],
    "last": [
      "Estação Ponto São José",
      -19.90118634,
      -43.99107657
    ],
    "expected": [
      {
        "from": "14790303",
        "through": "14792868",
        "destination": "Av. Abrahão Caram / Mineirão"
      },
      {
        "from": "14791977",
        "through": "14789754",
        "destination": "Av. Carlos Luz"
      },
      {
        "from": "14791094",
        "through": "14784206",
        "destination": "Estação Ponto São José"
      }
    ],
    "repeated": [
      "14787947",
      "14784715"
    ]
  },
  {
    "pattern": {
      "id": "853f9d53857ab6c7d2cf",
      "route": "561852",
      "headsign": "Estação Ponto São Jose (Via Castelo)",
      "stops": [
        "14784715",
        "14784758",
        "14788175",
        "14789993",
        "14793328",
        "14784672",
        "14785646",
        "14785023",
        "14787699",
        "14786556",
        "14793070",
        "14791972",
        "14791824",
        "14786473",
        "14792318",
        "14786903",
        "14787516",
        "14789593",
        "14787974",
        "14786763",
        "14787584",
        "14787400",
        "14792850",
        "14786987",
        "14787479",
        "14790944",
        "14792800",
        "14792868",
        "14791977",
        "14790841",
        "14790289",
        "14789129",
        "14788261",
        "14787644",
        "14784383",
        "14790845",
        "14789754",
        "14791094",
        "14791384",
        "14786690",
        "14786233",
        "14792900",
        "14787520",
        "14786038",
        "14790901",
        "14792972",
        "14784114",
        "14786943",
        "14784927",
        "14787530",
        "14785174",
        "14792875",
        "14791725",
        "14788824",
        "14784723",
        "14786132",
        "14790983",
        "14784715"
      ]
    },
    "route": {
      "id": "561852",
      "code": "506",
      "name": "Estação Ponto São Jose / Avenida Antonio Carlos"
    },
    "first": [
      "Estação Ponto São José",
      -19.90118634,
      -43.99107657
    ],
    "last": [
      "Estação Ponto São José",
      -19.90118634,
      -43.99107657
    ],
    "expected": [
      {
        "from": "14784758",
        "through": "14792868",
        "destination": "Av. Abrahão Caram / Mineirão"
      },
      {
        "from": "14791977",
        "through": "14789754",
        "destination": "Av. Carlos Luz"
      },
      {
        "from": "14791094",
        "through": "14790983",
        "destination": "Estação Ponto São José"
      }
    ],
    "repeated": [
      "14784715"
    ]
  },
  {
    "pattern": {
      "id": "51beaa3ee4bcf08aa570",
      "route": "561852",
      "headsign": "Estação Ponto São Jose",
      "stops": [
        "14784715",
        "14784758",
        "14788175",
        "14789993",
        "14793328",
        "14784672",
        "14785646",
        "14785023",
        "14787699",
        "14786556",
        "14793070",
        "14791972",
        "14787866",
        "14789123",
        "14788023",
        "14786450",
        "14793174",
        "14793248",
        "14792198",
        "14792318",
        "14792900",
        "14786271",
        "14787400",
        "14792850",
        "14786987",
        "14787479",
        "14790944",
        "14792800",
        "14792868",
        "14791977",
        "14790841",
        "14790289",
        "14789129",
        "14788261",
        "14787644",
        "14784383",
        "14790845",
        "14789754",
        "14791094",
        "14791384",
        "14786690",
        "14786233",
        "14785682",
        "14793134",
        "14790185",
        "14790439",
        "14791518",
        "14792671",
        "14788085",
        "14788604",
        "14789124",
        "14786038",
        "14790901",
        "14792972",
        "14784114",
        "14786943",
        "14784927",
        "14787530",
        "14785174",
        "14792875",
        "14791725",
        "14791061",
        "14788824",
        "14784723",
        "14786132",
        "14790983",
        "14784715"
      ]
    },
    "route": {
      "id": "561852",
      "code": "506",
      "name": "Estação Ponto São Jose / Avenida Antonio Carlos"
    },
    "first": [
      "Estação Ponto São José",
      -19.90118634,
      -43.99107657
    ],
    "last": [
      "Estação Ponto São José",
      -19.90118634,
      -43.99107657
    ],
    "expected": [
      {
        "from": "14784758",
        "through": "14792868",
        "destination": "Av. Abrahão Caram / Mineirão"
      },
      {
        "from": "14791977",
        "through": "14789754",
        "destination": "Av. Carlos Luz"
      },
      {
        "from": "14791094",
        "through": "14790983",
        "destination": "Estação Ponto São José"
      }
    ],
    "repeated": [
      "14784715"
    ]
  },
  {
    "pattern": {
      "id": "65b643c06fd0f9ae69e1",
      "route": "562072",
      "headsign": "Castelo (Via Bairro Santana)",
      "stops": [
        "14791492",
        "14786630",
        "14787983",
        "14790615",
        "14788963",
        "14785355",
        "14788101",
        "14785697",
        "14790530",
        "14792515",
        "14790770",
        "14789783",
        "14790302",
        "14784283",
        "14784870",
        "14793070",
        "14791972",
        "14792350",
        "14785796",
        "14785554",
        "14787866",
        "14786473",
        "14785249",
        "14786903",
        "14787516",
        "14789593",
        "14787974",
        "14791559",
        "14791384",
        "14791041",
        "14792998",
        "14785660",
        "14791314",
        "14789500",
        "14788048",
        "14784977",
        "14789308",
        "14790319",
        "14787958",
        "14790346",
        "14792624",
        "14787971",
        "14790737",
        "14793398",
        "14786524",
        "14785564",
        "14793268",
        "14790997",
        "14788414",
        "14789355",
        "14784996",
        "14784805",
        "14791293",
        "14788177",
        "14789501",
        "14791438",
        "14786690",
        "14791182",
        "14789195",
        "14787514",
        "14786902",
        "14792900",
        "14784721",
        "14787520",
        "14786038",
        "14787828",
        "14785556",
        "14788196",
        "14792022",
        "14785735",
        "14792350",
        "14790251",
        "14786851",
        "14784544",
        "14793104",
        "14788366",
        "14784870",
        "14792283",
        "14785778",
        "14787431",
        "14787984",
        "14792285",
        "14793318",
        "14792181",
        "14791492"
      ]
    },
    "route": {
      "id": "562072",
      "code": "3301B",
      "name": "Castelo / Centro - Via Avenida Carlos Luz"
    },
    "first": [
      "Avenida Altamiro Avelino Soares 1215",
      -19.87900977,
      -44.00469498
    ],
    "last": [
      "Avenida Altamiro Avelino Soares 1215",
      -19.87900977,
      -44.00469498
    ],
    "expected": [
      {
        "from": "14786630",
        "through": "14793398",
        "destination": "Centro (via Carlos Luz)"
      },
      {
        "from": "14793268",
        "through": "14792181",
        "destination": "Castelo"
      }
    ],
    "repeated": [
      "14792350",
      "14784870",
      "14791492"
    ]
  },
  {
    "pattern": {
      "id": "4f08935372a1813d3875",
      "route": "562072",
      "headsign": "Castelo",
      "stops": [
        "14791492",
        "14786630",
        "14787983",
        "14790615",
        "14788963",
        "14785355",
        "14788101",
        "14785697",
        "14790530",
        "14792515",
        "14790770",
        "14789783",
        "14790302",
        "14784283",
        "14784870",
        "14793070",
        "14791972",
        "14792350",
        "14785554",
        "14787866",
        "14786473",
        "14785249",
        "14786903",
        "14787516",
        "14789593",
        "14787974",
        "14791559",
        "14791384",
        "14791041",
        "14792998",
        "14785660",
        "14791314",
        "14789500",
        "14788048",
        "14784977",
        "14789308",
        "14790319",
        "14787958",
        "14790346",
        "14792624",
        "14787971",
        "14790737",
        "14793398",
        "14786468",
        "14785564",
        "14793268",
        "14790997",
        "14788414",
        "14789355",
        "14784996",
        "14784805",
        "14791293",
        "14788177",
        "14789501",
        "14791438",
        "14786690",
        "14791182",
        "14789195",
        "14787514",
        "14786902",
        "14792900",
        "14784721",
        "14787520",
        "14786038",
        "14787828",
        "14785556",
        "14792022",
        "14785735",
        "14792350",
        "14790251",
        "14786851",
        "14784544",
        "14793104",
        "14788366",
        "14784870",
        "14792283",
        "14785778",
        "14787431",
        "14787984",
        "14792285",
        "14793318",
        "14792181",
        "14791492"
      ]
    },
    "route": {
      "id": "562072",
      "code": "3301B",
      "name": "Castelo / Centro - Via Avenida Carlos Luz"
    },
    "first": [
      "Avenida Altamiro Avelino Soares 1215",
      -19.87900977,
      -44.00469498
    ],
    "last": [
      "Avenida Altamiro Avelino Soares 1215",
      -19.87900977,
      -44.00469498
    ],
    "expected": [
      {
        "from": "14786630",
        "through": "14793398",
        "destination": "Centro (via Carlos Luz)"
      },
      {
        "from": "14793268",
        "through": "14792181",
        "destination": "Castelo"
      }
    ],
    "repeated": [
      "14792350",
      "14784870",
      "14791492"
    ]
  },
  {
    "pattern": {
      "id": "eb77e61ce1b4cdcff143",
      "route": "561834",
      "headsign": "Estação Pampulha (Carnaval)",
      "stops": [
        "15252278",
        "14787630",
        "14784645",
        "14791948",
        "14785245",
        "14792176",
        "14787381",
        "14789161",
        "14784211",
        "14790095",
        "14792385",
        "14786041",
        "14788967",
        "14791785",
        "14793405",
        "14788736",
        "14790051",
        "14791488",
        "14785674",
        "14788248",
        "14792660",
        "14791500",
        "14790684",
        "14788920",
        "14792976",
        "14791773",
        "14786331",
        "14784097",
        "14791356",
        "14784428",
        "14788861",
        "14787682",
        "17611482",
        "14791758",
        "14792789",
        "14786621",
        "14789150",
        "14784155",
        "14784579",
        "14789521",
        "14787811",
        "14788379",
        "14784365",
        "14788736",
        "14793405",
        "14791783",
        "14788966",
        "14786040",
        "14792389",
        "14790094",
        "14784210",
        "14789162",
        "14787381",
        "14792176",
        "14785247",
        "14784599",
        "14787625",
        "15252278"
      ]
    },
    "route": {
      "id": "561834",
      "code": "5107",
      "name": "Estação Pampulha/Savassi"
    },
    "first": [
      "Estação Pampulha - Plataforma F5",
      -19.8438203,
      -43.96663998
    ],
    "last": [
      "Estação Pampulha - Plataforma F5",
      -19.8438203,
      -43.96663998
    ],
    "expected": [
      {
        "from": "14787630",
        "through": "14791785",
        "destination": "Savassi (via Antônio Carlos)"
      },
      {
        "from": "14791783",
        "through": "14787625",
        "destination": "Estação Pampulha"
      }
    ],
    "repeated": [
      "14788736",
      "14793405",
      "14787381",
      "14792176",
      "15252278"
    ]
  },
  {
    "pattern": {
      "id": "0757e347a8012b28ff89",
      "route": "562217",
      "headsign": "Estação São Gabriel",
      "stops": [
        "15140040",
        "14787452",
        "14792418",
        "14788734",
        "14787394",
        "14790828",
        "14791918",
        "14789288",
        "14787892",
        "14784295",
        "14785370",
        "14792634",
        "14789145",
        "14787990",
        "14784246",
        "14792309",
        "14793235",
        "14785143",
        "14786260",
        "14787325",
        "14789367",
        "14786148",
        "14790421",
        "15252270",
        "14791604",
        "14792996",
        "14789823",
        "14785930",
        "14790245",
        "14787001",
        "14793055",
        "14785408",
        "14787286",
        "14791852",
        "14787265",
        "14789008",
        "14789005",
        "14784917",
        "14785941",
        "14787248",
        "14791854",
        "14787025",
        "14793109",
        "14787000",
        "14788123",
        "14792984",
        "14787137",
        "14789540",
        "14788303",
        "15252280",
        "14790420",
        "14786150",
        "14789369",
        "14785769",
        "14784430",
        "14792783",
        "14793081",
        "14784813",
        "14788669",
        "14789079",
        "14789163",
        "14788323",
        "14784832",
        "14788038",
        "14789375",
        "14791952",
        "14790076",
        "14788058",
        "14789244",
        "14792417",
        "14784174",
        "15140040"
      ]
    },
    "route": {
      "id": "562217",
      "code": "8550",
      "name": "Estação São Gabriel / Zoológico via Estação Pampulha"
    },
    "first": [
      "Estação São Gabriel",
      -19.86380872,
      -43.92665724
    ],
    "last": [
      "Estação São Gabriel",
      -19.86380872,
      -43.92665724
    ],
    "expected": [
      {
        "from": "14787452",
        "through": "14790421",
        "destination": "Estação Pampulha"
      },
      {
        "from": "15252270",
        "through": "14787286",
        "destination": "Zoológico"
      },
      {
        "from": "14784917",
        "through": "14788303",
        "destination": "Estação Pampulha"
      },
      {
        "from": "15252280",
        "through": "14784174",
        "destination": "Estação São Gabriel"
      }
    ],
    "repeated": [
      "15140040"
    ]
  }
];
test('506, 3301B, 5107 and 8550: reviewed routes retain their exact GTFS directions',()=>{
  const operational=JSON.parse(readFileSync(new URL('../public/data/operacao.json',import.meta.url),'utf8'));
  const original=globalThis.HubAcademicCalendar;
  try {
    globalThis.HubAcademicCalendar={municipalDirectionRules:()=>operational.municipalDirectionRules};
    for(const {pattern:p,route:r,first,last,expected,repeated} of pampulhaReviewed){
      const s={[p.stops[0]]:first,[p.stops.at(-1)]:last};
      const actual=operational.municipalDirectionRules.find(x=>x.patternId===p.id);
      assert.deepEqual(actual.stopSequence,p.stops,p.id);
      assert.deepEqual(actual.segments,expected,p.id);
      for(const segment of expected){
        const a=p.stops.indexOf(segment.from),b=p.stops.indexOf(segment.through);
        for(const id of p.stops.slice(a,b+1)){
          if(p.stops.filter(x=>x===id).length===1)
            assert.equal(api.directionAtStop(p,r,s,id),segment.destination,p.id+' '+id);
        }
      }
      for(const id of repeated)assert.equal(api.directionAtStop(p,r,s,id),null,p.id+' repeated '+id);
      const altered={...p,stops:[...p.stops.slice(0,1),'999999999',...p.stops.slice(2)]};
      assert.equal(api.directionAtStop(altered,r,s,expected[0].through),null,p.id+' changed sequence');
    }
  } finally {if(original===undefined)delete globalThis.HubAcademicCalendar;else globalThis.HubAcademicCalendar=original;}
});
