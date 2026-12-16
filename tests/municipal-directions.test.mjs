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

// GTFS 202612131932: opposite 503/504 circuits, short 5104 variants, and 5401 round trips.
const campusReview2=[
  {
    "pattern": {
      "id": "946e4116e079a5c00a76",
      "route": "562138",
      "headsign": "Santa Rosa",
      "stops": [
        "34205097",
        "14788306",
        "34205095",
        "14791438",
        "14792390",
        "14791383",
        "14788051",
        "14788701",
        "14790291",
        "14785162",
        "14788654",
        "14787999",
        "14792787",
        "21043985",
        "21129513",
        "14789991",
        "14788804",
        "14786664",
        "14792738",
        "14791760",
        "14792683",
        "14789652",
        "14790739",
        "14786511",
        "14789365",
        "14789539",
        "14790825",
        "14791146",
        "14789975",
        "14788642",
        "14788691",
        "14784447",
        "14789726",
        "14788726",
        "15140096",
        "14789334",
        "14792460",
        "14793049",
        "14785307",
        "14788672",
        "14787542",
        "14791004",
        "14789607",
        "14785890",
        "14784680",
        "14788732",
        "14790293",
        "14785597",
        "14785073",
        "14791397",
        "14790419",
        "14786999",
        "14793350",
        "14788595",
        "14784996",
        "14784805",
        "14791293",
        "14788177",
        "14791159",
        "14788308",
        "14788307",
        "34205097"
      ]
    },
    "route": {
      "id": "562138",
      "code": "503",
      "name": "Estação São Gabriel / Aparecida / Santa Rosa"
    },
    "first": [
      "Rua Professor José Vieira de Mendonça, 770",
      -19.88353645,
      -43.97765736
    ],
    "last": [
      "Rua Professor José Vieira de Mendonça, 770",
      -19.88353645,
      -43.97765736
    ],
    "expected": [
      {
        "from": "14788306",
        "through": "14785162",
        "destination": "Santa Rosa (via Abrahão Caram)"
      },
      {
        "from": "14788654",
        "through": "14788726",
        "destination": "Estação São Gabriel"
      },
      {
        "from": "15140096",
        "through": "14788595",
        "destination": "Av. Américo Vespúcio (via Bernardo de Vasconcelos)"
      },
      {
        "from": "14784996",
        "through": "14788307",
        "destination": "Av. Carlos Luz / UFMG"
      }
    ],
    "repeated": [
      "34205097"
    ]
  },
  {
    "pattern": {
      "id": "bbaef2d2e7b98463639d",
      "route": "562144",
      "headsign": "Santa Rosa",
      "stops": [
        "34205094",
        "14788307",
        "14788306",
        "34205095",
        "14785660",
        "14791314",
        "14789500",
        "14788048",
        "14784977",
        "14789308",
        "14788593",
        "14788653",
        "14787036",
        "14790448",
        "14791353",
        "14784990",
        "14784458",
        "14786890",
        "14786770",
        "14784681",
        "14785801",
        "14789131",
        "14790429",
        "14787563",
        "14785216",
        "14792862",
        "14792527",
        "14790722",
        "14791781",
        "14789494",
        "15140097",
        "14789517",
        "14792300",
        "14792400",
        "14784830",
        "14784241",
        "14790635",
        "14787690",
        "14790587",
        "14790322",
        "14788958",
        "14789743",
        "14786502",
        "14789063",
        "14792359",
        "14789076",
        "14789725",
        "14785405",
        "14791252",
        "14789966",
        "14788808",
        "14789994",
        "14792639",
        "14792085",
        "14792784",
        "14787928",
        "14788078",
        "14791502",
        "14789062",
        "14790841",
        "14790289",
        "14789129",
        "14788261",
        "14787644",
        "14784383",
        "14790845",
        "14790881",
        "14789754",
        "14791094",
        "14791384",
        "14791041",
        "14792998",
        "14788276",
        "14789472",
        "34205094"
      ]
    },
    "route": {
      "id": "562144",
      "code": "504",
      "name": "Estação São Gabriel / Santa Rosa / Aparecida"
    },
    "first": [
      "Rua Professor José Vieira de Mendonça, 807",
      -19.88423109,
      -43.97776825
    ],
    "last": [
      "Rua Professor José Vieira de Mendonça, 807",
      -19.88423109,
      -43.97776825
    ],
    "expected": [
      {
        "from": "14788307",
        "through": "14784458",
        "destination": "Av. Américo Vespúcio"
      },
      {
        "from": "14786890",
        "through": "14789494",
        "destination": "Estação São Gabriel"
      },
      {
        "from": "15140097",
        "through": "14792784",
        "destination": "Santa Rosa"
      },
      {
        "from": "14787928",
        "through": "14789472",
        "destination": "Av. Abrahão Caram / UFMG"
      }
    ],
    "repeated": [
      "34205094"
    ]
  },
  {
    "pattern": {
      "id": "0d82ef48ad934cdb6546",
      "route": "561892",
      "headsign": "Suzana (Suzana / Retorno Praca Liberdade)",
      "stops": [
        "14785684",
        "14790574",
        "14791934",
        "14785271",
        "14784652",
        "14787301",
        "14787051",
        "14784241",
        "14790635",
        "14787690",
        "14790587",
        "14790529",
        "14785648",
        "14792185",
        "14789672",
        "14786061",
        "14792745",
        "14792232",
        "14792327",
        "14789019",
        "14789613",
        "14790586",
        "14786066",
        "14786818",
        "14784783",
        "14788533",
        "14791734",
        "14785613",
        "14789921",
        "14791822",
        "14791223",
        "14791056",
        "14793403",
        "14788353",
        "14789467",
        "14786338",
        "14787518",
        "14786677",
        "14784799",
        "14790966",
        "14788898",
        "14789890",
        "14785347",
        "36840489",
        "14786682",
        "14788081",
        "14785893",
        "14788354",
        "14792126",
        "14791076",
        "14790563",
        "14790037",
        "14786168",
        "14793058",
        "14786874",
        "14784914",
        "14788109",
        "14786790",
        "14786047",
        "14790153",
        "14790804",
        "14789558",
        "14792365",
        "14787874",
        "14792238",
        "14792802",
        "14786086",
        "14785730",
        "14790535",
        "14791146",
        "14789975",
        "14788642",
        "14788691",
        "14784447",
        "14784128",
        "14787072",
        "14786658",
        "14787302",
        "14785212",
        "14791742",
        "14785684"
      ]
    },
    "route": {
      "id": "561892",
      "code": "5104",
      "name": "Suzana/Cruzeiro-Via Universitario"
    },
    "first": [
      "Rua Expedito Ribeiro Silva 394",
      -19.86376115,
      -43.93553185
    ],
    "last": [
      "Rua Expedito Ribeiro Silva 394",
      -19.86376115,
      -43.93553185
    ],
    "expected": [
      {
        "from": "14790574",
        "through": "14787518",
        "destination": "Praça da Liberdade (via Antônio Carlos)"
      },
      {
        "from": "14788081",
        "through": "14791742",
        "destination": "Suzana"
      }
    ],
    "repeated": [
      "14785684"
    ]
  },
  {
    "pattern": {
      "id": "b59efa0b817fa60ddb12",
      "route": "561892",
      "headsign": "Suzana (Universitario / Ret. Praca Liberdade)",
      "stops": [
        "14785730",
        "14792185",
        "14789672",
        "14786061",
        "14792745",
        "14792232",
        "14792327",
        "14789019",
        "14789613",
        "14790586",
        "14786066",
        "14786818",
        "14784783",
        "14788533",
        "14791734",
        "14785613",
        "14789921",
        "14791822",
        "14791223",
        "14791056",
        "14793403",
        "14788353",
        "14789467",
        "14786338",
        "14787518",
        "14786677",
        "14784799",
        "14790966",
        "14788898",
        "14789890",
        "14785347",
        "36840489",
        "14786682",
        "14788081",
        "14785893",
        "14788354",
        "14792126",
        "14791076",
        "14790563",
        "14790037",
        "14786168",
        "14793058",
        "14786874",
        "14784914",
        "14788109",
        "14786790",
        "14786047",
        "14790153",
        "14790804",
        "14789558",
        "14792365",
        "14787874",
        "14792238",
        "14792802",
        "14786086",
        "14785730"
      ]
    },
    "route": {
      "id": "561892",
      "code": "5104",
      "name": "Suzana/Cruzeiro-Via Universitario"
    },
    "first": [
      "Avenida Bueno Siqueira 143",
      -19.86707956,
      -43.94389811
    ],
    "last": [
      "Avenida Bueno Siqueira 143",
      -19.86707956,
      -43.94389811
    ],
    "expected": [
      {
        "from": "14792185",
        "through": "14787518",
        "destination": "Praça da Liberdade (via Antônio Carlos)"
      },
      {
        "from": "14788081",
        "through": "14786086",
        "destination": "Universitário"
      }
    ],
    "repeated": [
      "14785730"
    ]
  },
  {
    "pattern": {
      "id": "055f1c3f326e4d26c9ab",
      "route": "561974",
      "headsign": "Dom Cabral - Madrugão",
      "stops": [
        "14792926",
        "14787137",
        "14792319",
        "14789893",
        "14786987",
        "14787479",
        "14790944",
        "14792800",
        "14784421",
        "14788988",
        "14788654",
        "14787999",
        "14792787",
        "21043985",
        "14789991",
        "14788804",
        "14786664",
        "14785978",
        "14791033",
        "14792327",
        "14786507",
        "14785077",
        "14790889",
        "14786066",
        "14786818",
        "14789834",
        "14784783",
        "14788533",
        "14791734",
        "14785613",
        "14789921",
        "14791822",
        "14793422",
        "14791767",
        "14784615",
        "14787110",
        "14793370",
        "14788495",
        "14790064",
        "14791273",
        "14792997",
        "14787767",
        "14789735",
        "14791032",
        "14787412",
        "14793008",
        "14785543",
        "14786765",
        "14786197",
        "14793336",
        "14791703",
        "14791904",
        "14785115",
        "14793418",
        "14787080",
        "14785368",
        "14792962",
        "14791971",
        "14790606",
        "14787466",
        "14788603",
        "14785611",
        "14786366",
        "14786097",
        "14791911",
        "14792858",
        "14786668",
        "14792853",
        "14785138",
        "14791196",
        "14793221",
        "14792011",
        "14785375",
        "14786401",
        "14785489",
        "14784488",
        "14791043",
        "14789160",
        "14788352",
        "14787766",
        "14793347",
        "14790847",
        "14788921",
        "14784196",
        "14789967",
        "14787811",
        "14792636",
        "14791290",
        "14790563",
        "14790037",
        "14786168",
        "14793058",
        "14786874",
        "14784914",
        "14788109",
        "14786790",
        "14786047",
        "14790153",
        "14790804",
        "14789558",
        "14792365",
        "14789444",
        "14792215",
        "14786194",
        "14787163",
        "14788808",
        "14789994",
        "14792639",
        "14792085",
        "14792784",
        "14787928",
        "14788078",
        "14791502",
        "14789062",
        "14790841",
        "14791001",
        "14787493",
        "14786056",
        "14789441",
        "14787273",
        "14792926"
      ]
    },
    "route": {
      "id": "561974",
      "code": "5401",
      "name": "São Luiz/Dom Cabral"
    },
    "first": [
      "Avenida Chaffir Ferreira 1980",
      -19.86065798,
      -43.97460531
    ],
    "last": [
      "Avenida Chaffir Ferreira 1980",
      -19.86065798,
      -43.97460531
    ],
    "expected": [
      {
        "from": "14787137",
        "through": "14787466",
        "destination": "Dom Cabral"
      },
      {
        "from": "14785611",
        "through": "14787273",
        "destination": "São Luiz"
      }
    ],
    "repeated": [
      "14792926"
    ]
  },
  {
    "pattern": {
      "id": "bba8e0ae8d1fcff79e1d",
      "route": "561974",
      "headsign": "Dom Cabral (Retorno na Avenida Trinta e Um de Março)",
      "stops": [
        "14788603",
        "14785611",
        "14786366",
        "14786097",
        "14791911",
        "14792858",
        "14786668",
        "14792853",
        "14785138",
        "14791196",
        "14793221",
        "14792011",
        "14785375",
        "14786401",
        "14785708",
        "14784488",
        "14791239",
        "14791043",
        "14788352",
        "14787341",
        "14793347",
        "14791188",
        "14788518",
        "14784196",
        "14789967",
        "14788351",
        "38138619",
        "14791290",
        "14791788",
        "14788966",
        "14786040",
        "14792389",
        "14790094",
        "14784210",
        "14787380",
        "14785445",
        "14790153",
        "14790804",
        "14789558",
        "14792365",
        "14789444",
        "33728689",
        "14792215",
        "14786194",
        "14787163",
        "14788808",
        "14789994",
        "14792639",
        "14792085",
        "14792784",
        "14787928",
        "14788078",
        "14791502",
        "14789062",
        "14790841",
        "14791001",
        "14787493",
        "14786056",
        "14789441",
        "14787273",
        "14792926",
        "14787137",
        "14792319",
        "14789893",
        "14786987",
        "14787479",
        "14790944",
        "14792800",
        "14784421",
        "14788988",
        "14788654",
        "14787999",
        "14792787",
        "21043985",
        "21129513",
        "14789991",
        "14788804",
        "14786664",
        "14785978",
        "14791033",
        "14792327",
        "14786507",
        "14785077",
        "14785457",
        "14787379",
        "14784211",
        "14790095",
        "14792385",
        "14786041",
        "14788967",
        "14791789",
        "14793422",
        "14791767",
        "14784615",
        "14787110",
        "14793370",
        "14788495",
        "14790064",
        "14791273",
        "14792997",
        "14787767",
        "14789735",
        "14791032",
        "14787412",
        "14793008",
        "14785543",
        "14786765",
        "14786197",
        "14793336",
        "14791703",
        "14791904",
        "14785115",
        "14793418",
        "14787080",
        "14785368",
        "14792962",
        "14791971",
        "14787466",
        "14788603"
      ]
    },
    "route": {
      "id": "561974",
      "code": "5401",
      "name": "São Luiz/Dom Cabral"
    },
    "first": [
      "Avenida Trinta E Um De Marco 133",
      -19.92011695,
      -43.99713808
    ],
    "last": [
      "Avenida Trinta E Um De Marco 133",
      -19.92011695,
      -43.99713808
    ],
    "expected": [
      {
        "from": "14785611",
        "through": "14787273",
        "destination": "São Luiz"
      },
      {
        "from": "14787137",
        "through": "14787466",
        "destination": "Dom Cabral"
      }
    ],
    "repeated": [
      "14788603"
    ]
  },
  {
    "pattern": {
      "id": "c690af33149841ec26b8",
      "route": "561974",
      "headsign": "Dom Cabral (Carnaval)",
      "stops": [
        "14792926",
        "14787137",
        "14792319",
        "14789893",
        "14786987",
        "14787479",
        "14790944",
        "14792800",
        "14784421",
        "14788988",
        "14788654",
        "14787999",
        "14792787",
        "14789991",
        "14788804",
        "14786664",
        "14785978",
        "14792234",
        "14791033",
        "14792327",
        "14789019",
        "14786507",
        "14785077",
        "14785457",
        "14787379",
        "14784211",
        "14790095",
        "14792385",
        "14786041",
        "14788967",
        "14791789",
        "14789668",
        "14787449",
        "14793370",
        "14788495",
        "14790064",
        "14791273",
        "14792997",
        "14787767",
        "14789735",
        "14791032",
        "14787412",
        "14793008",
        "14785543",
        "14786765",
        "14786197",
        "14793336",
        "14791703",
        "14791904",
        "14785115",
        "14793418",
        "14787080",
        "14785368",
        "14792962",
        "14791971",
        "14790606",
        "14787466",
        "14788603",
        "14785611",
        "14786366",
        "14786097",
        "14791911",
        "14792858",
        "14786668",
        "14792853",
        "14785138",
        "14791196",
        "14793221",
        "14792011",
        "14785375",
        "14786401",
        "14785489",
        "14785708",
        "14784488",
        "14791277",
        "14791043",
        "14789160",
        "14788352",
        "14787341",
        "14786713",
        "14792407",
        "14791188",
        "14788921",
        "14785841",
        "14784196",
        "14789967",
        "14787811",
        "14788379",
        "14784365",
        "14787449",
        "14791789",
        "14788967",
        "14786041",
        "14792385",
        "14790095",
        "14784211",
        "14790153",
        "14790804",
        "14789558",
        "14792365",
        "14789444",
        "14792215",
        "14786194",
        "14787163",
        "14788808",
        "14789994",
        "14792639",
        "14792085",
        "14792784",
        "14787928",
        "14788078",
        "14789062",
        "14790841",
        "14791001",
        "14787493",
        "14786056",
        "14789441",
        "14787273",
        "14792926"
      ]
    },
    "route": {
      "id": "561974",
      "code": "5401",
      "name": "São Luiz/Dom Cabral"
    },
    "first": [
      "Avenida Chaffir Ferreira 1980",
      -19.86065798,
      -43.97460531
    ],
    "last": [
      "Avenida Chaffir Ferreira 1980",
      -19.86065798,
      -43.97460531
    ],
    "expected": [
      {
        "from": "14787137",
        "through": "14787466",
        "destination": "Dom Cabral"
      },
      {
        "from": "14785611",
        "through": "14787273",
        "destination": "São Luiz"
      }
    ],
    "repeated": [
      "14787449",
      "14791789",
      "14788967",
      "14786041",
      "14792385",
      "14790095",
      "14784211",
      "14792926"
    ]
  },
  {
    "pattern": {
      "id": "67f5fb6b9615412b85dd",
      "route": "561974",
      "headsign": "São Luiz - Madrugão",
      "stops": [
        "14788603",
        "14785611",
        "14786366",
        "14786097",
        "14791911",
        "14792858",
        "14786668",
        "14792853",
        "14785138",
        "14791196",
        "14793221",
        "14792011",
        "14785375",
        "14786401",
        "14785708",
        "14784488",
        "14791239",
        "14791043",
        "14788352",
        "14787341",
        "14793347",
        "14791188",
        "14788518",
        "14784196",
        "14789967",
        "14788351",
        "38138619",
        "14791290",
        "14790563",
        "14790037",
        "14786168",
        "14793058",
        "14786874",
        "14784914",
        "14788109",
        "14786790",
        "14786047",
        "14790153",
        "14790804",
        "14789558",
        "14792365",
        "14789444",
        "33728689",
        "14792215",
        "14786194",
        "14787163",
        "14788808",
        "14789994",
        "14792639",
        "14792085",
        "14792784",
        "14787928",
        "14788078",
        "14791502",
        "14789062",
        "14790841",
        "14791001",
        "14787493",
        "14786056",
        "14789441",
        "14787273",
        "14792926",
        "14787137",
        "14792319",
        "14789893",
        "14786987",
        "14787479",
        "14790944",
        "14792800",
        "14784421",
        "14788988",
        "14788654",
        "14787999",
        "14792787",
        "21043985",
        "21129513",
        "14789991",
        "14788804",
        "14786664",
        "14785978",
        "14792234",
        "14791033",
        "14792327",
        "14789019",
        "14786507",
        "14785077",
        "14790889",
        "14786066",
        "14786818",
        "14789834",
        "14784783",
        "14788533",
        "14791734",
        "14785613",
        "14789921",
        "14791822",
        "14793422",
        "14792159",
        "14784615",
        "14787110",
        "14793370",
        "14788495",
        "14790064",
        "14791273",
        "14792997",
        "14787767",
        "14789735",
        "14791032",
        "14787412",
        "14793008",
        "14785543",
        "14786765",
        "14786197",
        "14793336",
        "14791703",
        "14791904",
        "14785115",
        "14793418",
        "14787080",
        "14785368",
        "14792962",
        "14791971",
        "14790606",
        "14787466",
        "14793732"
      ]
    },
    "route": {
      "id": "561974",
      "code": "5401",
      "name": "São Luiz/Dom Cabral"
    },
    "first": [
      "Avenida Trinta E Um De Marco 133",
      -19.92011695,
      -43.99713808
    ],
    "last": [
      "Avenida Trinta E Um De Marco 229",
      -19.92013611,
      -43.99705981
    ],
    "expected": [
      {
        "from": "14785611",
        "through": "14787273",
        "destination": "São Luiz"
      },
      {
        "from": "14787137",
        "through": "14787466",
        "destination": "Dom Cabral"
      }
    ],
    "repeated": []
  }
];
test('503, 504, 5104 and 5401: reviewed directions follow actual ordered stops',()=>{
  const operational=JSON.parse(readFileSync(new URL('../public/data/operacao.json',import.meta.url),'utf8'));
  const original=globalThis.HubAcademicCalendar;
  try{
    globalThis.HubAcademicCalendar={municipalDirectionRules:()=>operational.municipalDirectionRules};
    for(const {pattern:p,route:r,first,last,expected,repeated} of campusReview2){
      const s={[p.stops[0]]:first,[p.stops.at(-1)]:last};
      const rule=operational.municipalDirectionRules.find(x=>x.patternId===p.id);
      assert.deepEqual(rule.stopSequence,p.stops,p.id);
      assert.deepEqual(rule.segments,expected,p.id);
      for(const segment of expected){
        for(const id of p.stops.slice(p.stops.indexOf(segment.from),p.stops.indexOf(segment.through)+1)){
          if(p.stops.filter(x=>x===id).length===1)
            assert.equal(api.directionAtStop(p,r,s,id),segment.destination,p.id+' '+id);
        }
      }
      for(const id of repeated)assert.equal(api.directionAtStop(p,r,s,id),null,p.id+' repeated '+id);
      const altered={...p,stops:[...p.stops.slice(0,1),'999999999',...p.stops.slice(2)]};
      assert.equal(api.directionAtStop(altered,r,s,expected[0].through),null,p.id+' changed sequence');
    }
    const {pattern:p,route:r,first,last,expected}=campusReview2.find(x=>x.pattern.id==='67f5fb6b9615412b85dd');
    const s={[p.stops[0]]:first,[p.stops.at(-1)]:last};
    assert.equal(api.describe(p,r,s).multiLeg,true);
    assert.equal(api.directionAtStop(p,r,s,expected[0].from),'São Luiz');
    assert.equal(api.directionAtStop(p,r,s,expected[1].from),'Dom Cabral');
    assert.equal(api.directionAtStop(p,r,s,p.stops[0]),null);
    assert.match(api.label(p,r,s,p.stops[0]),/ida e volta/);
    assert.match(api.label(p,r,s),/ida e volta/);
  }finally{if(original===undefined)delete globalThis.HubAcademicCalendar;else globalThis.HubAcademicCalendar=original;}
});

// GTFS 202612131932: Centro/Hospitais branches, short turns and Del Rey/Anel circuits.
const campusReview3=[
  {
    "pattern": {
      "id": "404ddb203bf20c6e7d41",
      "route": "562220",
      "headsign": "Santa Terezinha",
      "stops": [
        "14792521",
        "14792052",
        "14791454",
        "14786091",
        "14784254",
        "14785839",
        "14784812",
        "14791019",
        "14789847",
        "14790949",
        "14789381",
        "14785790",
        "14787735",
        "14788361",
        "14793175",
        "14792690",
        "14786567",
        "14792318",
        "14786249",
        "14787168",
        "14791041",
        "14792998",
        "14788276",
        "14789472",
        "14791052",
        "14786870",
        "14793264",
        "14789638",
        "14788082",
        "14786907",
        "14791294",
        "14789734",
        "14792891",
        "14784696",
        "14788266",
        "14792092",
        "14785643",
        "14787795",
        "14792619",
        "14785912",
        "14790346",
        "14792624",
        "14787971",
        "14790737",
        "14793398",
        "14785605",
        "14785530",
        "14793331",
        "14784426",
        "14790499",
        "14790009",
        "14787468",
        "14785621",
        "14787486",
        "14788017",
        "14785591",
        "14792603",
        "14785074",
        "14793268",
        "14790997",
        "14788414",
        "14789355",
        "14784996",
        "14784805",
        "14791293",
        "14788177",
        "14791159",
        "14788308",
        "14788307",
        "14788306",
        "14791438",
        "14786690",
        "14786233",
        "14792900",
        "14787520",
        "14788400",
        "14787736",
        "14786456",
        "14789360",
        "14787582",
        "14785287",
        "14784808",
        "14788327",
        "14788295",
        "14791135",
        "14784738",
        "14792521"
      ]
    },
    "route": {
      "id": "562220",
      "code": "3301A",
      "name": "Santa Terezinha / Hospitais"
    },
    "first": [
      "Rua Monsenhor Nogueira Duarte 379",
      -19.86975241,
      -44.01008525
    ],
    "last": [
      "Rua Monsenhor Nogueira Duarte 379",
      -19.86975241,
      -44.01008525
    ],
    "expected": [
      {
        "from": "14792052",
        "through": "14790499",
        "destination": "Centro / Hospitais"
      },
      {
        "from": "14785591",
        "through": "14784738",
        "destination": "Santa Terezinha"
      }
    ],
    "repeated": [
      "14792521"
    ]
  },
  {
    "pattern": {
      "id": "ccd6c58dabc2a6261cdb",
      "route": "561891",
      "headsign": "Nova Pampulha (Via Hospitais)",
      "stops": [
        "14788599",
        "14791596",
        "14792836",
        "14789556",
        "14790789",
        "14784245",
        "14791598",
        "14791409",
        "14792072",
        "14789803",
        "14787588",
        "14786693",
        "14790083",
        "14789005",
        "14786336",
        "14786858",
        "14791361",
        "14791854",
        "14787025",
        "14788899",
        "14790127",
        "14792560",
        "14792462",
        "14784721",
        "14789686",
        "14786249",
        "14785577",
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
        "14791890",
        "14786239",
        "14785530",
        "14793331",
        "14784426",
        "14790499",
        "14784140",
        "14785430",
        "14784622",
        "14791988",
        "14786039",
        "14793379",
        "14790416",
        "14787327",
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
        "14785599",
        "14791232",
        "14792859",
        "14792440",
        "14790142",
        "14787181",
        "14788880",
        "14787286",
        "14791852",
        "14791359",
        "14787423",
        "14789008",
        "14787018",
        "14789831",
        "14788601",
        "14788568",
        "14787297",
        "14784204",
        "14788840",
        "14792331",
        "14792906",
        "14791623",
        "14788599"
      ]
    },
    "route": {
      "id": "561891",
      "code": "3302A",
      "name": "Nova Pampulha/Centro - Via Zoológico"
    },
    "first": [
      "Rua Carbonita 825",
      -19.82988325,
      -44.02371291
    ],
    "last": [
      "Rua Carbonita 825",
      -19.82988325,
      -44.02371291
    ],
    "expected": [
      {
        "from": "14791596",
        "through": "14790499",
        "destination": "Centro / Hospitais"
      },
      {
        "from": "14786039",
        "through": "14791623",
        "destination": "Nova Pampulha"
      }
    ],
    "repeated": [
      "14788599"
    ]
  },
  {
    "pattern": {
      "id": "a20a5af20ddf9cd81b78",
      "route": "561891",
      "headsign": "Nova Pampulha (Partidas Da Rua Petropolis)",
      "stops": [
        "14790194",
        "14790809",
        "14789773",
        "14784604",
        "14789081",
        "14790352",
        "14789267",
        "14786762",
        "14788567",
        "14789204",
        "14785537",
        "14793129",
        "14786565",
        "14791722",
        "14784226",
        "14789005",
        "14784917",
        "14785941",
        "14787248",
        "14791854",
        "14787025",
        "14788899",
        "14790127",
        "14792560",
        "14792462",
        "14784721",
        "14789686",
        "14786249",
        "14785577",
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
        "14791890",
        "14786239",
        "14785530",
        "14793331",
        "14784426",
        "14790499",
        "14784140",
        "14785430",
        "14784622",
        "14791988",
        "14786039",
        "14793379",
        "14790416",
        "14787327",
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
        "14785599",
        "14791232",
        "14792859",
        "14792440",
        "14790142",
        "14787181",
        "14788880",
        "14787286",
        "14791852",
        "14791359",
        "14787423",
        "14789008",
        "14787018",
        "14789831",
        "14788601",
        "14788568",
        "14787297",
        "14784204",
        "14788840",
        "14792331",
        "14792906",
        "14791623",
        "14788599"
      ]
    },
    "route": {
      "id": "561891",
      "code": "3302A",
      "name": "Nova Pampulha/Centro - Via Zoológico"
    },
    "first": [
      "Rua Petropolis 271",
      -19.82636527,
      -44.01273412
    ],
    "last": [
      "Rua Carbonita 825",
      -19.82988325,
      -44.02371291
    ],
    "expected": [
      {
        "from": "14790194",
        "through": "14790499",
        "destination": "Centro / Hospitais"
      },
      {
        "from": "14786039",
        "through": "14791623",
        "destination": "Nova Pampulha"
      }
    ],
    "repeated": []
  },
  {
    "pattern": {
      "id": "8efba41198760c7187e2",
      "route": "561891",
      "headsign": "Nova Pampulha",
      "stops": [
        "14788599",
        "14791596",
        "14792836",
        "14789556",
        "14790789",
        "14784245",
        "14791598",
        "14791409",
        "14792072",
        "14789803",
        "14787588",
        "14786693",
        "14790083",
        "14789005",
        "14784917",
        "14785941",
        "14787248",
        "14791854",
        "14787025",
        "14788899",
        "14790127",
        "14792560",
        "14792462",
        "14784721",
        "14789686",
        "14786249",
        "14785577",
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
        "14791890",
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
        "14785599",
        "14791232",
        "14792859",
        "14792440",
        "14790142",
        "14787181",
        "14788880",
        "14787286",
        "14791852",
        "14787265",
        "14789008",
        "14787018",
        "14789831",
        "14788601",
        "14788568",
        "14787297",
        "14784204",
        "14788840",
        "14792331",
        "14792906",
        "14791623",
        "14788599"
      ]
    },
    "route": {
      "id": "561891",
      "code": "3302A",
      "name": "Nova Pampulha/Centro - Via Zoológico"
    },
    "first": [
      "Rua Carbonita 825",
      -19.82988325,
      -44.02371291
    ],
    "last": [
      "Rua Carbonita 825",
      -19.82988325,
      -44.02371291
    ],
    "expected": [
      {
        "from": "14791596",
        "through": "14793398",
        "destination": "Centro"
      },
      {
        "from": "14793268",
        "through": "14791623",
        "destination": "Nova Pampulha"
      }
    ],
    "repeated": [
      "14788599"
    ]
  },
  {
    "pattern": {
      "id": "bf6a9fddbd08ccdcd74b",
      "route": "561891",
      "headsign": "Nova Pampulha (Retorno Na Newton Paiva)",
      "stops": [
        "14788599",
        "14791596",
        "14792836",
        "14789556",
        "14790789",
        "14784245",
        "14791598",
        "14791409",
        "14792072",
        "14789803",
        "14787588",
        "14786693",
        "14790083",
        "14789005",
        "14784917",
        "14785941",
        "14787248",
        "14791854",
        "14787025",
        "14788899",
        "14790127",
        "14792560",
        "14792462",
        "14784721",
        "14789686",
        "14786249",
        "14785577",
        "14791041",
        "14792998",
        "14785660",
        "14791314",
        "14789500",
        "14788048",
        "14784977",
        "14789308",
        "14793202",
        "14784996",
        "14784805",
        "14791293",
        "14788177",
        "14789501",
        "14791438",
        "14785599",
        "14791232",
        "14792859",
        "14792440",
        "14790142",
        "14787181",
        "14788880",
        "14787286",
        "14791852",
        "14787265",
        "14789008",
        "14787018",
        "14789831",
        "14788601",
        "14788568",
        "14787297",
        "14784204",
        "14788840",
        "14792331",
        "14792906",
        "14791623",
        "14788599"
      ]
    },
    "route": {
      "id": "561891",
      "code": "3302A",
      "name": "Nova Pampulha/Centro - Via Zoológico"
    },
    "first": [
      "Rua Carbonita 825",
      -19.82988325,
      -44.02371291
    ],
    "last": [
      "Rua Carbonita 825",
      -19.82988325,
      -44.02371291
    ],
    "expected": [
      {
        "from": "14791596",
        "through": "14789308",
        "destination": "Newton Paiva (via Carlos Luz)"
      },
      {
        "from": "14784996",
        "through": "14791623",
        "destination": "Nova Pampulha"
      }
    ],
    "repeated": [
      "14788599"
    ]
  },
  {
    "pattern": {
      "id": "57621937daeb69112548",
      "route": "561891",
      "headsign": "Nova Pampulha (Carnaval)",
      "stops": [
        "14788599",
        "14791596",
        "14792836",
        "14789556",
        "14790789",
        "14784245",
        "14791598",
        "14791409",
        "14792072",
        "14789803",
        "14787588",
        "14786693",
        "14790083",
        "14789005",
        "14784917",
        "14785941",
        "14787248",
        "14791854",
        "14787025",
        "14788899",
        "14790127",
        "14792560",
        "14792462",
        "14784721",
        "14789686",
        "14786249",
        "14785577",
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
        "17611480",
        "14791890",
        "14784502",
        "14785763",
        "14788909",
        "14793416",
        "14786267",
        "14790499",
        "14784140",
        "14785430",
        "14787004",
        "14784539",
        "14787486",
        "14787567",
        "14790008",
        "14788011",
        "14787392",
        "14785591",
        "14785515",
        "14784425",
        "14792603",
        "14786993",
        "14792719",
        "17611478",
        "17611479",
        "14786039",
        "14793379",
        "14790416",
        "14787327",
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
        "14785599",
        "14791232",
        "14792859",
        "14792440",
        "14790142",
        "14787181",
        "14788880",
        "14787286",
        "14791852",
        "14787265",
        "14789008",
        "14787018",
        "14789831",
        "14788601",
        "14788568",
        "14787297",
        "14784204",
        "14788840",
        "14792331",
        "14792906",
        "14791623",
        "14788599"
      ]
    },
    "route": {
      "id": "561891",
      "code": "3302A",
      "name": "Nova Pampulha/Centro - Via Zoológico"
    },
    "first": [
      "Rua Carbonita 825",
      -19.82988325,
      -44.02371291
    ],
    "last": [
      "Rua Carbonita 825",
      -19.82988325,
      -44.02371291
    ],
    "expected": [
      {
        "from": "14791596",
        "through": "14790499",
        "destination": "Centro / Hospitais"
      },
      {
        "from": "14786039",
        "through": "14791623",
        "destination": "Nova Pampulha"
      }
    ],
    "repeated": [
      "14788599"
    ]
  },
  {
    "pattern": {
      "id": "65019460024b0b827c5e",
      "route": "562030",
      "headsign": "Trevo (Hospitais)",
      "stops": [
        "14792453",
        "14788939",
        "14789548",
        "14791011",
        "14788871",
        "14791596",
        "14792836",
        "14789556",
        "14790789",
        "14784204",
        "14786623",
        "14792544",
        "14789982",
        "14790352",
        "14789267",
        "14786762",
        "14788567",
        "14789204",
        "14785537",
        "14793129",
        "14791722",
        "14784226",
        "14787806",
        "14789005",
        "14786336",
        "14786858",
        "14791361",
        "14791854",
        "14787025",
        "14788899",
        "14790127",
        "14792560",
        "14792462",
        "14784721",
        "14791108",
        "14786271",
        "14784284",
        "14788257",
        "14790006",
        "14785577",
        "14786752",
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
        "14792295",
        "14791767",
        "14793351",
        "14790182",
        "14787567",
        "14784140",
        "14785430",
        "14784622",
        "14791988",
        "14786039",
        "14793379",
        "14790416",
        "14787327",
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
        "14786747",
        "14785599",
        "14786903",
        "14788195",
        "14786123",
        "14791232",
        "14792859",
        "14792440",
        "14790142",
        "14787181",
        "14788880",
        "14787286",
        "14791852",
        "14791359",
        "14787423",
        "14789008",
        "14787808",
        "14788033",
        "14784178",
        "14791732",
        "14793139",
        "14785512",
        "14789256",
        "14788124",
        "14787225",
        "14785589",
        "14784611",
        "14784186",
        "14789956",
        "14792543",
        "14788840",
        "14792331",
        "14792906",
        "14791623",
        "14788860",
        "14791071",
        "14789528",
        "14788965",
        "14792453"
      ]
    },
    "route": {
      "id": "562030",
      "code": "3302B",
      "name": "Trevo / Centro - Via Braunas"
    },
    "first": [
      "Rua Sete 44",
      -19.82499563,
      -44.01857126
    ],
    "last": [
      "Rua Sete 44",
      -19.82499563,
      -44.01857126
    ],
    "expected": [
      {
        "from": "14788939",
        "through": "14790182",
        "destination": "Centro / Hospitais"
      },
      {
        "from": "14786039",
        "through": "14788965",
        "destination": "Trevo"
      }
    ],
    "repeated": [
      "14792453"
    ]
  },
  {
    "pattern": {
      "id": "041a93f6010a15e15a79",
      "route": "562030",
      "headsign": "Trevo",
      "stops": [
        "14792432",
        "14788939",
        "14789548",
        "14791011",
        "14788871",
        "14791596",
        "14792836",
        "14789556",
        "14790789",
        "14784204",
        "14786623",
        "14792544",
        "14789982",
        "14790352",
        "14789267",
        "14786762",
        "14788567",
        "14789204",
        "14785537",
        "14793129",
        "14791722",
        "14784226",
        "14787806",
        "14789005",
        "14786336",
        "14786858",
        "14791361",
        "14791854",
        "14787025",
        "14788899",
        "14790127",
        "14792560",
        "14792462",
        "14784721",
        "14791108",
        "14786271",
        "14784284",
        "14788257",
        "14790006",
        "14785577",
        "14786752",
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
        "14791890",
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
        "14786747",
        "14785599",
        "14786903",
        "14788195",
        "14786123",
        "14791232",
        "14792859",
        "14792440",
        "14790142",
        "14787181",
        "14788880",
        "14787286",
        "14791852",
        "14791359",
        "14787423",
        "14789008",
        "14787808",
        "14788033",
        "14784178",
        "14791732",
        "14793139",
        "14785512",
        "14789256",
        "14788124",
        "14787225",
        "14785589",
        "14784611",
        "14789956",
        "14792543",
        "14788840",
        "14792331",
        "14792906",
        "14791623",
        "14788860",
        "14791071",
        "14789528",
        "14788965",
        "14792432"
      ]
    },
    "route": {
      "id": "562030",
      "code": "3302B",
      "name": "Trevo / Centro - Via Braunas"
    },
    "first": [
      "Rua Sete 57",
      -19.8247651,
      -44.01840195
    ],
    "last": [
      "Rua Sete 57",
      -19.8247651,
      -44.01840195
    ],
    "expected": [
      {
        "from": "14788939",
        "through": "14793398",
        "destination": "Centro"
      },
      {
        "from": "14793268",
        "through": "14788965",
        "destination": "Trevo"
      }
    ],
    "repeated": [
      "14792432"
    ]
  },
  {
    "pattern": {
      "id": "550d6d6d1c7121630100",
      "route": "562030",
      "headsign": "Trevo (Hospitais Carnaval)",
      "stops": [
        "14792453",
        "14788939",
        "14789548",
        "14791011",
        "14788871",
        "14791596",
        "14792836",
        "14789556",
        "14790789",
        "14784204",
        "14786623",
        "14792544",
        "14789982",
        "14790352",
        "14789267",
        "14786762",
        "14788567",
        "14789204",
        "14785537",
        "14793129",
        "14791722",
        "14784226",
        "14787806",
        "14789005",
        "14786336",
        "14786858",
        "14791361",
        "14791854",
        "14787025",
        "14788899",
        "14790127",
        "14792560",
        "14792462",
        "14784721",
        "14791108",
        "14786271",
        "14784284",
        "14788257",
        "14790006",
        "14785577",
        "14786752",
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
        "14791890",
        "14784429",
        "14785763",
        "14788909",
        "14793416",
        "14786267",
        "14790499",
        "14790438",
        "14784140",
        "14785430",
        "14787004",
        "14784578",
        "14787486",
        "14790008",
        "14788017",
        "14785591",
        "14792603",
        "14786993",
        "14792736",
        "17611478",
        "17611479",
        "14786039",
        "14793379",
        "14790416",
        "14787327",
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
        "14786747",
        "14785599",
        "14786903",
        "14788195",
        "14786123",
        "14791232",
        "14792859",
        "14792440",
        "14790142",
        "14787181",
        "14788880",
        "14787286",
        "14791852",
        "14791359",
        "14787423",
        "14789008",
        "14787808",
        "14788033",
        "14784178",
        "14791732",
        "14793139",
        "14785512",
        "14789256",
        "14788124",
        "14787225",
        "14785589",
        "14784611",
        "14784186",
        "14789956",
        "14792543",
        "14788840",
        "14792331",
        "14792906",
        "14791623",
        "14788860",
        "14791071",
        "14789528",
        "14788965",
        "14792453"
      ]
    },
    "route": {
      "id": "562030",
      "code": "3302B",
      "name": "Trevo / Centro - Via Braunas"
    },
    "first": [
      "Rua Sete 44",
      -19.82499563,
      -44.01857126
    ],
    "last": [
      "Rua Sete 44",
      -19.82499563,
      -44.01857126
    ],
    "expected": [
      {
        "from": "14788939",
        "through": "14790438",
        "destination": "Centro / Hospitais"
      },
      {
        "from": "14786039",
        "through": "14788965",
        "destination": "Trevo"
      }
    ],
    "repeated": [
      "14792453"
    ]
  },
  {
    "pattern": {
      "id": "52d680b543c0af32527b",
      "route": "561805",
      "headsign": "Braunas",
      "stops": [
        "14792082",
        "14793177",
        "14792036",
        "14785634",
        "14791268",
        "14790297",
        "14786949",
        "14791017",
        "14790456",
        "14791461",
        "14785581",
        "14784612",
        "14788727",
        "14790809",
        "14789773",
        "14784604",
        "14789081",
        "14790352",
        "14789267",
        "14786762",
        "14788567",
        "14789204",
        "14785537",
        "14793129",
        "14791722",
        "14784226",
        "14787806",
        "14789005",
        "14786336",
        "14786858",
        "14791361",
        "14791854",
        "14787025",
        "14788899",
        "14790127",
        "14792560",
        "14792462",
        "14784721",
        "14789686",
        "14786903",
        "14787516",
        "14787974",
        "14789010",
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
        "14791890",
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
        "14786747",
        "14785599",
        "14791232",
        "14792859",
        "14792440",
        "14790142",
        "14787181",
        "14788880",
        "14787286",
        "14791852",
        "14791359",
        "14787423",
        "14789008",
        "14787808",
        "14788033",
        "14784178",
        "14791732",
        "14793139",
        "14785512",
        "14789256",
        "14788124",
        "14787225",
        "14785589",
        "14784611",
        "14789331",
        "14784709",
        "14791386",
        "14790808",
        "14785806",
        "14787548",
        "14785619",
        "14791390",
        "14785170",
        "14787268",
        "14790565",
        "14791049",
        "14789804",
        "14792742",
        "14791576",
        "14785681",
        "14791974",
        "14792082"
      ]
    },
    "route": {
      "id": "561805",
      "code": "3302D",
      "name": "Braúnas / Centro"
    },
    "first": [
      "Rua Marciano Jose De Souza 72",
      -19.81532207,
      -44.01593871
    ],
    "last": [
      "Rua Marciano Jose De Souza 72",
      -19.81532207,
      -44.01593871
    ],
    "expected": [
      {
        "from": "14793177",
        "through": "14793398",
        "destination": "Centro"
      },
      {
        "from": "14793268",
        "through": "14791974",
        "destination": "Braúnas"
      }
    ],
    "repeated": [
      "14792082"
    ]
  },
  {
    "pattern": {
      "id": "84afafe3b0697daa44c3",
      "route": "562008",
      "headsign": "Estação São Gabriel",
      "stops": [
        "14789772",
        "14785219",
        "14791008",
        "14790165",
        "14792777",
        "14789031",
        "14784540",
        "14791221",
        "14790916",
        "14789022",
        "14789924",
        "14784177",
        "14788621",
        "14786830",
        "14787662",
        "14784747",
        "14787153",
        "14790334",
        "14792379",
        "14785876",
        "14789330",
        "14792367",
        "14788746",
        "14789614",
        "14790781",
        "14785774",
        "14786898",
        "14789184",
        "14793313",
        "14791010",
        "14785144",
        "14791625",
        "14784521",
        "14789986",
        "14789179",
        "14786001",
        "14784765",
        "14790152",
        "14789675",
        "14787764",
        "14787670",
        "14790722",
        "14791781",
        "14789494",
        "15140039",
        "14789549",
        "14786704",
        "14789914",
        "14792677",
        "14789476",
        "14792585",
        "14791213",
        "14786798",
        "14785101",
        "14791159",
        "14793264",
        "14789638",
        "14788082",
        "14786907",
        "14791294",
        "14789734",
        "14787573",
        "14784755",
        "14791498",
        "14787233",
        "14784294",
        "14792490",
        "14785380",
        "14784408",
        "14784802",
        "14788955",
        "14790501",
        "14790096",
        "14786138",
        "14787934",
        "14787689",
        "14793172",
        "14788589",
        "14786803",
        "14788560",
        "14786875",
        "14785635",
        "14791766",
        "14788649",
        "14787099",
        "14790557",
        "14785201",
        "14792399",
        "14790548",
        "14789772"
      ]
    },
    "route": {
      "id": "562008",
      "code": "8151",
      "name": "Estação São Gabriel/BH Shopping Via Anel Rodoviario"
    },
    "first": [
      "Rua Maria Luiza Santiago, 550",
      -19.97340787,
      -43.94794087
    ],
    "last": [
      "Rua Maria Luiza Santiago, 550",
      -19.97340787,
      -43.94794087
    ],
    "expected": [
      {
        "from": "14785219",
        "through": "14789494",
        "destination": "Estação São Gabriel"
      },
      {
        "from": "15140039",
        "through": "14790548",
        "destination": "BH Shopping"
      }
    ],
    "repeated": [
      "14789772"
    ]
  },
  {
    "pattern": {
      "id": "d10ad55954c7032d984b",
      "route": "562423",
      "headsign": "Shopping Del Rey (Principal)",
      "stops": [
        "16888003",
        "14792009",
        "14787886",
        "14792654",
        "14790148",
        "14784714",
        "14791866",
        "14791481",
        "14786854",
        "14786605",
        "14791848",
        "14790300",
        "14784690",
        "14792925",
        "14792341",
        "14786008",
        "14787059",
        "14788254",
        "14792903",
        "14790828",
        "14789375",
        "14788038",
        "14784832",
        "14792634",
        "14787990",
        "14792309",
        "14793235",
        "14785143",
        "14786260",
        "14787325",
        "14786014",
        "14789477",
        "14788322",
        "14792706",
        "14790801",
        "14790889",
        "14786066",
        "14792134",
        "14784303",
        "14787513",
        "14785499",
        "14789537",
        "14791397",
        "14790419",
        "14786999",
        "14793350",
        "14788595",
        "14792971",
        "14791729",
        "14790226",
        "14785821",
        "14792241",
        "14789806",
        "14788048",
        "14784977",
        "14789308",
        "14788593",
        "14788653",
        "14787036",
        "14790448",
        "14789282",
        "14793741",
        "14787513",
        "14784521",
        "14786047",
        "14790315",
        "14789608",
        "14787118",
        "14785162",
        "14788303",
        "14788866",
        "14786021",
        "14788838",
        "14793650",
        "14784430",
        "14792783",
        "14793081",
        "14784813",
        "14788669",
        "14789079",
        "14789163",
        "14788323",
        "14785370",
        "14784295",
        "14787892",
        "14789288",
        "14791952",
        "14790076",
        "14793572",
        "14789872",
        "14793589",
        "14793501",
        "14784311",
        "14785207",
        "14786891",
        "14785744",
        "14786352",
        "14788995",
        "14792623",
        "14791938",
        "14785017",
        "14790149",
        "14792768",
        "14789634",
        "16888003"
      ]
    },
    "route": {
      "id": "562423",
      "code": "S70",
      "name": "Conjunto Felicidade / Shopping Del Rey"
    },
    "first": [
      "Avenida Fazenda Velha, 512",
      -19.82925353,
      -43.92636385
    ],
    "last": [
      "Avenida Fazenda Velha, 512",
      -19.82925353,
      -43.92636385
    ],
    "expected": [
      {
        "from": "14792009",
        "through": "14792241",
        "destination": "Shopping Del Rey"
      },
      {
        "from": "14788593",
        "through": "14789634",
        "destination": "Conjunto Felicidade"
      }
    ],
    "repeated": [
      "14787513",
      "16888003"
    ]
  },
  {
    "pattern": {
      "id": "cd8f911b0e6858aa9e70",
      "route": "637901",
      "headsign": "São Gabriel",
      "stops": [
        "14793610",
        "14784437",
        "14785754",
        "14786337",
        "14786142",
        "14784988",
        "14793427",
        "14791563",
        "14791541",
        "14793648",
        "14785164",
        "14791941",
        "14789333",
        "14789334",
        "14786607",
        "14788492",
        "14789676",
        "14790176",
        "14793511",
        "14785940",
        "14793605",
        "14792808",
        "14793720",
        "14793669",
        "14793690",
        "14793562",
        "14784789",
        "14785542",
        "14792727",
        "14791144",
        "14793558",
        "14792896",
        "14788908",
        "14793566",
        "14793581",
        "14792394",
        "14793460",
        "14787805",
        "14793738",
        "14786218",
        "14793477",
        "14791726",
        "14790655",
        "14789564",
        "14788071",
        "14785199",
        "14788524",
        "14788970",
        "14784466",
        "14789538",
        "14792987",
        "14789602",
        "14793733",
        "14785904",
        "14790374",
        "14788318",
        "14784705",
        "14788127",
        "14789547",
        "14790672",
        "14791610",
        "14789426",
        "14785158",
        "14793577",
        "14793547",
        "14793497",
        "14793730",
        "14788759",
        "14786853",
        "14793491",
        "14793457",
        "14790988",
        "14788950",
        "14792292",
        "15203468",
        "14793583",
        "14793624",
        "14793713",
        "14793619",
        "14793579",
        "14793594",
        "14793553",
        "14793606",
        "14786001",
        "14784765",
        "14790152",
        "14789675",
        "14787764",
        "14787670",
        "14793590",
        "14785438",
        "14791702",
        "14786380",
        "14784636",
        "14785136",
        "14793726",
        "14793750",
        "14792252",
        "14793428",
        "14784946",
        "14784551",
        "14785740",
        "14788488",
        "14787320",
        "14793641",
        "14793610"
      ]
    },
    "route": {
      "id": "637901",
      "code": "S84",
      "name": "São Gabriel / Floresta - Via Hospital Belo Horizonte"
    },
    "first": [
      "Rua Circular 35",
      -19.85490327,
      -43.91251079
    ],
    "last": [
      "Rua Circular 35",
      -19.85490327,
      -43.91251079
    ],
    "expected": [
      {
        "from": "14784437",
        "through": "14784466",
        "destination": "Floresta"
      },
      {
        "from": "14790374",
        "through": "14793641",
        "destination": "São Gabriel"
      }
    ],
    "repeated": [
      "14793610"
    ]
  }
];
test('seven municipal lines: directions follow reviewed GTFS stop sequences, not generic headsigns',()=>{
  const operational=JSON.parse(readFileSync(new URL('../public/data/operacao.json',import.meta.url),'utf8'));
  const original=globalThis.HubAcademicCalendar;
  try{
    globalThis.HubAcademicCalendar={municipalDirectionRules:()=>operational.municipalDirectionRules};
    for(const {pattern:p,route:r,first,last,expected,repeated} of campusReview3){
      const s={[p.stops[0]]:first,[p.stops.at(-1)]:last};
      const rule=operational.municipalDirectionRules.find(x=>x.patternId===p.id);
      assert.deepEqual(rule.stopSequence,p.stops,p.id);
      assert.deepEqual(rule.segments,expected,p.id);
      for(const seg of expected)for(const id of p.stops.slice(p.stops.indexOf(seg.from),p.stops.indexOf(seg.through)+1)){
        if(p.stops.filter(x=>x===id).length===1)assert.equal(api.directionAtStop(p,r,s,id),seg.destination,p.id+' '+id);
      }
      for(const id of repeated)assert.equal(api.directionAtStop(p,r,s,id),null,p.id+' repeated '+id);
      const altered={...p,stops:[...p.stops.slice(0,1),'999999999',...p.stops.slice(2)]};
      assert.equal(api.directionAtStop(altered,r,s,expected[0].through),null,p.id+' changed sequence');
    }
  }finally{if(original===undefined)delete globalThis.HubAcademicCalendar;else globalThis.HubAcademicCalendar=original;}
});

// GTFS 202612131932: remaining campus-area loops, short turns and asymmetric service.
const campusReview4=[
  {
    "pattern": {
      "id": "5837655227bd600b15f3",
      "route": "561809",
      "headsign": "Santa Cruz (Santa Cruz/Centro)",
      "stops": [
        "14789146",
        "14786767",
        "14788528",
        "14784789",
        "14788237",
        "14793355",
        "14790293",
        "14790093",
        "14792388",
        "14786043",
        "14788964",
        "14791785",
        "14784797",
        "14785530",
        "14788909",
        "14790051",
        "14787348",
        "14791290",
        "14791076",
        "14791783",
        "14788960",
        "14786042",
        "14792387",
        "14790090",
        "14792393",
        "14786770",
        "14784681",
        "14784680",
        "14788732",
        "14792269",
        "14786909",
        "14787334",
        "14788472",
        "14784777",
        "14786078",
        "14785852",
        "14784809",
        "14790838",
        "14789146"
      ]
    },
    "route": {
      "id": "561809",
      "code": "8101",
      "name": "Santa Cruz/Alto Santa Lúcia"
    },
    "first": [
      "Rua Jose Mauricio Veiga 405",
      -19.87753446,
      -43.94394304
    ],
    "last": [
      "Rua Jose Mauricio Veiga 405",
      -19.87753446,
      -43.94394304
    ],
    "expected": [
      {
        "from": "14786767",
        "through": "14791785",
        "destination": "Centro (via Antônio Carlos)"
      },
      {
        "from": "14791783",
        "through": "14790838",
        "destination": "Santa Cruz"
      }
    ],
    "repeated": [
      "14789146"
    ]
  },
  {
    "pattern": {
      "id": "ee25c184a9e467fb15e6",
      "route": "562239",
      "headsign": "Estação Vilarinho (Retorno Avenida Tancredo Neves/Pedro II)",
      "stops": [
        "15328632",
        "14788316",
        "14787093",
        "14784249",
        "14789367",
        "14786148",
        "14790421",
        "15252269",
        "14787630",
        "14784645",
        "14791959",
        "14785243",
        "14792175",
        "14787378",
        "14792384",
        "14791786",
        "14791055",
        "14786798",
        "14785101",
        "14791159",
        "14793264",
        "14789638",
        "14786907",
        "14791294",
        "14789734",
        "14792891",
        "14784651",
        "14789614",
        "14790781",
        "14785774",
        "14786898",
        "14789184",
        "14793313",
        "14791010",
        "14785144",
        "14791625",
        "14784521",
        "14792176",
        "14785242",
        "14791957",
        "14784599",
        "14787625",
        "15252281",
        "14790420",
        "14786150",
        "14789369",
        "14784250",
        "14787094",
        "14788317",
        "15328632"
      ]
    },
    "route": {
      "id": "562239",
      "code": "6350",
      "name": "Estação Vilarinho/Estação Barreiro Via Anel Rodoviario"
    },
    "first": [
      "Estação Vilarinho - Plataforma C8",
      -19.82166322,
      -43.94777923
    ],
    "last": [
      "Estação Vilarinho - Plataforma C8",
      -19.82166322,
      -43.94777923
    ],
    "expected": [
      {
        "from": "14788316",
        "through": "14790421",
        "destination": "Estação Pampulha"
      },
      {
        "from": "15252269",
        "through": "14789734",
        "destination": "Av. Dom Pedro II (via Anel Rodoviário)"
      },
      {
        "from": "14789614",
        "through": "14787625",
        "destination": "Estação Pampulha"
      },
      {
        "from": "15252281",
        "through": "14788317",
        "destination": "Estação Vilarinho"
      }
    ],
    "repeated": [
      "15328632"
    ]
  },
  {
    "pattern": {
      "id": "cce702fe8e46cc386eea",
      "route": "562437",
      "headsign": "Bh Shopping",
      "stops": [
        "14793532",
        "14787378",
        "14792384",
        "14791786",
        "14791055",
        "14786798",
        "14785101",
        "14791159",
        "14793264",
        "14789638",
        "14788082",
        "14786907",
        "14791294",
        "14789734",
        "14787573",
        "14784755",
        "14791498",
        "14787233",
        "14784294",
        "14792490",
        "14793588",
        "14785380",
        "14784408",
        "14784802",
        "14788955",
        "14790501",
        "14790096",
        "14793172",
        "14788589",
        "14786803",
        "14788560",
        "14786875",
        "14785635",
        "14793426",
        "14791766",
        "14788649",
        "14792642",
        "14787099",
        "14790557",
        "14785201",
        "14792399",
        "14792392",
        "14785219",
        "14791008",
        "14790165",
        "14792777",
        "14789031",
        "14784540",
        "14791221",
        "14790916",
        "14789022",
        "14788430",
        "14789924",
        "14784177",
        "14788621",
        "14787662",
        "14784747",
        "14787153",
        "14790334",
        "14792379",
        "14785876",
        "14789330",
        "14792367",
        "14788746",
        "14793053",
        "14789614",
        "14790781",
        "14785774",
        "14786898",
        "14789184",
        "14793313",
        "14791010",
        "14785144",
        "14791625",
        "14784521",
        "14784312",
        "14790586",
        "14793532"
      ]
    },
    "route": {
      "id": "562437",
      "code": "S10",
      "name": "BH Shopping / São Francisco"
    },
    "first": [
      "Rua Padre Joao Pio 35",
      -19.87505228,
      -43.95425146
    ],
    "last": [
      "Rua Padre Joao Pio 35",
      -19.87505228,
      -43.95425146
    ],
    "expected": [
      {
        "from": "14787378",
        "through": "14788649",
        "destination": "BH Shopping (via Anel Rodoviário)"
      },
      {
        "from": "14790165",
        "through": "14790586",
        "destination": "São Francisco"
      }
    ],
    "repeated": [
      "14793532"
    ]
  },
  {
    "pattern": {
      "id": "33008ceb9f4cb6bb201b",
      "route": "561879",
      "headsign": "Santa Cruz (Retorno Extresso Carnaval)",
      "stops": [
        "14789772",
        "14792732",
        "14793003",
        "14789377",
        "14784906",
        "14791216",
        "14792303",
        "14786811",
        "14787979",
        "14784191",
        "14785363",
        "14786286",
        "14788682",
        "14787087",
        "14785160",
        "14786503",
        "14791993",
        "14788134",
        "14789034",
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
        "17611476",
        "14787552",
        "14786993",
        "14792736",
        "14785074",
        "17611494",
        "17617986",
        "14789538",
        "14789602",
        "14793733",
        "14785904",
        "14793380",
        "14791161",
        "14791051",
        "14784519",
        "14784704",
        "14791609",
        "14786618",
        "14785921",
        "14784565",
        "14789051",
        "14790722",
        "14789334",
        "14786607",
        "14788492",
        "14789676",
        "14790176",
        "14792001",
        "14787250",
        "14786154",
        "14788385",
        "14787360",
        "14790938",
        "14789644",
        "14789772"
      ]
    },
    "route": {
      "id": "561879",
      "code": "8106",
      "name": "Santa Cruz/BH Shopping Via Belvedere"
    },
    "first": [
      "Rua Maria Luiza Santiago, 550",
      -19.97340787,
      -43.94794087
    ],
    "last": [
      "Rua Maria Luiza Santiago, 550",
      -19.97340787,
      -43.94794087
    ],
    "expected": [
      {
        "from": "14792732",
        "through": "14790938",
        "destination": "Santa Cruz"
      }
    ],
    "repeated": [
      "14789772"
    ]
  },
  {
    "pattern": {
      "id": "4beff29ff5f3a4060d66",
      "route": "561879",
      "headsign": "BH Shopping (Retorno Expresso Carnaval)",
      "stops": [
        "14789644",
        "14787418",
        "14792382",
        "14790704",
        "14788268",
        "14785484",
        "14792597",
        "14790152",
        "14789675",
        "14787764",
        "14787670",
        "14792048",
        "14793332",
        "14785217",
        "14785826",
        "14787669",
        "14790175",
        "14785933",
        "14785661",
        "14787406",
        "14789344",
        "14788618",
        "14792827",
        "14785131",
        "14786376",
        "14792987",
        "14785748",
        "17611475",
        "14787443",
        "14790272",
        "14789758",
        "14791890",
        "14786239",
        "14784502",
        "14785530",
        "14785763",
        "14788909",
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
        "14787075",
        "14785304",
        "14786153",
        "14790510",
        "14787056",
        "14787887",
        "14792133",
        "14786519",
        "14784895",
        "14787603",
        "14788682",
        "14786286",
        "14785362",
        "14784282",
        "14788040",
        "14792328",
        "14791201",
        "14784800",
        "14788259",
        "14790863",
        "14784842",
        "14790548",
        "14789772",
        "14789644"
      ]
    },
    "route": {
      "id": "561879",
      "code": "8106",
      "name": "Santa Cruz/BH Shopping Via Belvedere"
    },
    "first": [
      "Rua Padre Agostinho 250",
      -19.88134599,
      -43.93837063
    ],
    "last": [
      "Rua Padre Agostinho 250",
      -19.88134599,
      -43.93837063
    ],
    "expected": [
      {
        "from": "14787418",
        "through": "14790548",
        "destination": "BH Shopping (via Belvedere)"
      }
    ],
    "repeated": [
      "14789644"
    ]
  },
  {
    "pattern": {
      "id": "e66aa31e415d326bbaed",
      "route": "562424",
      "headsign": "Shopping Del Rey Via Castelo",
      "stops": [
        "14793731",
        "14792264",
        "14785813",
        "14792229",
        "14789058",
        "14792958",
        "14791907",
        "14788260",
        "14787162",
        "14786395",
        "14785313",
        "14784088",
        "14786706",
        "14793041",
        "14792449",
        "14791246",
        "14792909",
        "14784410",
        "14787665",
        "14793515",
        "14793328",
        "14784672",
        "14785646",
        "14787699",
        "14786556",
        "14793070",
        "14791972",
        "14791824",
        "14788123",
        "14792984",
        "14784229",
        "14789754",
        "14791094",
        "14791041",
        "14785660",
        "14789500",
        "14785506",
        "14792376",
        "14789609",
        "14788569",
        "14791127",
        "14785391",
        "14790319",
        "14787958",
        "14787357",
        "14785284",
        "14785886",
        "14786863",
        "14790043",
        "14789035",
        "14793205",
        "14791656",
        "14788398",
        "14788793",
        "14787071",
        "14792571",
        "14791555",
        "14790026",
        "14789044",
        "14787756",
        "14784546",
        "14792618",
        "14786926",
        "14787991",
        "14787865",
        "14793735",
        "14785259",
        "14788985",
        "14792211",
        "14784455",
        "14788172",
        "14788486",
        "14787366",
        "14789952",
        "14789562",
        "14790287",
        "14791299",
        "14792456",
        "14793495",
        "14793731"
      ]
    },
    "route": {
      "id": "562424",
      "code": "S54",
      "name": "Dom Bosco / Shopping Del Rey"
    },
    "first": [
      "Avenida Brigadeiro Eduardo Gomes, 309",
      -19.91310805,
      -44.00296306
    ],
    "last": [
      "Avenida Brigadeiro Eduardo Gomes, 309",
      -19.91310805,
      -44.00296306
    ],
    "expected": [
      {
        "from": "14792264",
        "through": "14789500",
        "destination": "Shopping Del Rey (via Castelo)"
      },
      {
        "from": "14787357",
        "through": "14793495",
        "destination": "Dom Bosco (via Padre Eustáquio)"
      }
    ],
    "repeated": [
      "14793731"
    ]
  },
  {
    "pattern": {
      "id": "b93523439d594607a0e9",
      "route": "562424",
      "headsign": "Shopping Del Rey Via Padre Eustáquio (Principal Via Padre Eustáquio)",
      "stops": [
        "14793731",
        "14789058",
        "14792958",
        "14791907",
        "14788260",
        "14786826",
        "14784456",
        "14785935",
        "14789016",
        "14786882",
        "14786237",
        "14786813",
        "14787973",
        "14786706",
        "14793041",
        "14785100",
        "14788255",
        "14789049",
        "14790321",
        "14791672",
        "14786065",
        "14787288",
        "14788218",
        "14789250",
        "14788425",
        "14792773",
        "14793369",
        "14784110",
        "14788392",
        "14789202",
        "14793083",
        "14791880",
        "14785399",
        "14785495",
        "14792921",
        "14790997",
        "14788414",
        "14789355",
        "14792971",
        "14791729",
        "14785821",
        "14792241",
        "14791649",
        "14785506",
        "14788177",
        "14789501",
        "14791438",
        "14793569",
        "14792996",
        "14789823",
        "14793633",
        "14784721",
        "14787520",
        "14793676",
        "14786038",
        "14792972",
        "14784114",
        "14786943",
        "14784927",
        "14787530",
        "14785174",
        "14792875",
        "14791725",
        "14788191",
        "14788687",
        "14788945",
        "14787122",
        "14785059",
        "14790253",
        "14792618",
        "14786926",
        "14789117",
        "14789156",
        "14787098",
        "14787804",
        "14788780",
        "14792451",
        "14793495",
        "14793731"
      ]
    },
    "route": {
      "id": "562424",
      "code": "S54",
      "name": "Dom Bosco / Shopping Del Rey"
    },
    "first": [
      "Avenida Brigadeiro Eduardo Gomes, 309",
      -19.91310805,
      -44.00296306
    ],
    "last": [
      "Avenida Brigadeiro Eduardo Gomes, 309",
      -19.91310805,
      -44.00296306
    ],
    "expected": [
      {
        "from": "14789058",
        "through": "14791649",
        "destination": "Shopping Del Rey (via Padre Eustáquio)"
      },
      {
        "from": "14788177",
        "through": "14793495",
        "destination": "Dom Bosco (via Castelo)"
      }
    ],
    "repeated": [
      "14793731"
    ]
  }
];
test('remaining campus-area loops preserve actual destinations and do not infer missing return legs',()=>{
  const operational=JSON.parse(readFileSync(new URL('../public/data/operacao.json',import.meta.url),'utf8'));
  const original=globalThis.HubAcademicCalendar;
  try{
    globalThis.HubAcademicCalendar={municipalDirectionRules:()=>operational.municipalDirectionRules};
    for(const {pattern:p,route:r,first,last,expected,repeated} of campusReview4){
      const s={[p.stops[0]]:first,[p.stops.at(-1)]:last};
      const rule=operational.municipalDirectionRules.find(x=>x.patternId===p.id);
      assert.deepEqual(rule.stopSequence,p.stops,p.id);
      assert.deepEqual(rule.segments,expected,p.id);
      for(const seg of expected)for(const id of p.stops.slice(p.stops.indexOf(seg.from),p.stops.indexOf(seg.through)+1)){
        if(p.stops.filter(x=>x===id).length===1)assert.equal(api.directionAtStop(p,r,s,id),seg.destination,p.id+' '+id);
      }
      for(const id of repeated)assert.equal(api.directionAtStop(p,r,s,id),null,p.id+' repeated '+id);
      const altered={...p,stops:[...p.stops.slice(0,1),'999999999',...p.stops.slice(2)]};
      assert.equal(api.directionAtStop(altered,r,s,expected[0].through),null,p.id+' changed sequence');
      if(r.code==='8106')assert.equal(api.directionAtStop(p,r,s,p.stops.at(-2)),null,p.id+' no inferred return');
    }
  }finally{if(original===undefined)delete globalThis.HubAcademicCalendar;else globalThis.HubAcademicCalendar=original;}
});

// Exact station-to-station legs, GTFS 202612131932; do not label ambiguous repeated stops.
const stationReview=[{"pattern":{"id":"3eb96a40743bc35767b6","route":"561806","headsign":"Estação Barreiro","stops":["15140080","14784438","14793310","14790044","14792047","14791458","14788477","14792653","14793007","14789329","14790206","14785350","14786163","14786138","14788563","14786013","14784829","14784235","14792989","14791420","14786193","14785604","14786674","14790010","14792433","14784902","14785441","14787303","14788827","14788215","14789915","14791540","14793240","14792343","14784959","14784132","14787742","14789125","14792291","14792352","14788938","14786339","14785647","14785173","14785286","14790411","14787121","15246205","14791276","14789670","14784964","14789887","14793296","14791450","14784357","14787794","14785072","14785720","14785630","14789039","14789107","14792811","14785414","14784336","14792330","14792923","14791408","14789916","14788250","14788827","14787298","14785960","14790355","14789457","14787732","14789215","14789879","14784384","14787339","14784441","14787734","14791935","14793120","14785283","14786313","14788473","14785689","14784915","14786600","14790207","14789274","14792595","14789002","14786840","14788026","14791641","14792018","14791951","14791958","14784108","15140080"]},"route":{"id":"561806","code":"341","name":"Estação Barreiro / Estação Diamante Via Saude"},"first":["Estação Barreiro - Plataforma A4",-19.97419304,-44.02125691],"last":["Estação Barreiro - Plataforma A4",-19.97419304,-44.02125691],"expected":[{"from":"14784438","through":"14787121","destination":"Estação Diamante"},{"from":"14791276","through":"14784108","destination":"Estação Barreiro"}],"repeated":["14788827","15140080"]},{"pattern":{"id":"fee41ab0c7f1480f0a9b","route":"562000","headsign":"Estação Diamante","stops":["15246198","14790081","14791098","14791595","14792652","14788302","14786440","14788673","14786088","14792611","14789177","14792944","14785433","14787005","14787277","14793176","14793346","14790544","14790183","14786957","14785139","14785384","14788535","14793310","14791958","14784108","15140067","14784438","14793310","14790044","14793433","14785139","14785003","14786971","14788557","14788128","14789324","14792774","14791778","14787182","14790999","14789178","14792609","14786300","14788696","14791787","14793176","14788076","14787428","14791712","14785398","14789218","14788223","14788820","14791455","14792583","14786469","14786397","15246198"]},"route":{"id":"562000","code":"314","name":"Estação Diamante/Estação Barreiro Via Santa Helena"},"first":["Estação Diamante - Plataforma A2",-19.99406068,-44.02390878],"last":["Estação Diamante - Plataforma A2",-19.99406068,-44.02390878],"expected":[{"from":"14790081","through":"14784108","destination":"Estação Barreiro"},{"from":"14784438","through":"14786397","destination":"Estação Diamante"}],"repeated":["14793310","14785139","14793176","15246198"]},{"pattern":{"id":"df15465d9642c0f0ad6e","route":"562000","headsign":"Estação Diamante (Atendimento C.S. Diamante/Teixeira Dias)","stops":["15246198","14788302","14786440","14788673","14786088","14792611","14789177","14792944","14785433","14787005","14787277","14793176","14793346","14790544","14790183","14786957","14785139","14785384","14788535","14793310","14791958","14784108","15140067","14784438","14793310","14790044","14793433","14785139","14785003","14786971","14788557","14788128","14789324","14792774","14791778","14787182","14791787","14793176","14788076","14787428","14791712","14785398","14789218","14788223","31270495","31270496","29683139","29683140","14786397","15246198"]},"route":{"id":"562000","code":"314","name":"Estação Diamante/Estação Barreiro Via Santa Helena"},"first":["Estação Diamante - Plataforma A2",-19.99406068,-44.02390878],"last":["Estação Diamante - Plataforma A2",-19.99406068,-44.02390878],"expected":[{"from":"14788302","through":"14784108","destination":"Estação Barreiro"},{"from":"14784438","through":"14786397","destination":"Estação Diamante"}],"repeated":["14793310","14785139","14793176","15246198"]},{"pattern":{"id":"830534ae3e9df800c959","route":"561950","headsign":"Estação Barreiro","stops":["15140085","14784438","14792613","14790044","14793433","14790380","14784614","14786557","14790312","14788900","14788847","14793262","14791455","14792583","14786469","14786397","15246202","14784356","14785808","14784439","14785024","14793029","14790049","14790411","14787121","14787855","14786490","14785176","14790824","14793200","14792047","14792888","14784108","15140085"]},"route":{"id":"561950","code":"3350","name":"Estação Barreiro / Estação Diamante - Via Hospital Metropolitano"},"first":["Estação Barreiro - Plataforma B3",-19.97400397,-44.02110135],"last":["Estação Barreiro - Plataforma B3",-19.97400397,-44.02110135],"expected":[{"from":"14784438","through":"14786397","destination":"Estação Diamante"},{"from":"14784356","through":"14784108","destination":"Estação Barreiro"}],"repeated":["15140085"]},{"pattern":{"id":"903941c016a9afae9357","route":"562217","headsign":"Retorno Estação Pampulha","stops":["15140040","14787452","14792418","14788734","14787394","14790828","14791918","14789288","14787892","14784295","14785370","14792634","14789145","14787990","14784246","14792309","14793235","14785143","14786260","14787325","14789367","14786148","14790421","15252280","14790420","14786150","14789369","14785769","14784430","14792783","14793081","14784813","14788669","14789079","14789163","14788323","14784832","14788038","14789375","14791952","14790076","14788058","14789244","14792417","14784174","15140040"]},"route":{"id":"562217","code":"8550","name":"Estação São Gabriel / Zoológico via Estação Pampulha"},"first":["Estação São Gabriel",-19.86380872,-43.92665724],"last":["Estação São Gabriel",-19.86380872,-43.92665724],"expected":[{"from":"14787452","through":"14790421","destination":"Estação Pampulha"},{"from":"14790420","through":"14784174","destination":"Estação São Gabriel"}],"repeated":["15140040"]},{"pattern":{"id":"ec78c23b7a0309330850","route":"1005031","headsign":"Zoológico via Estação Barreiro","stops":["15246212","14786472","14793296","14791450","14784357","14790049","14787855","14786490","14785176","14790824","14793200","14792047","14792888","14784108","15140121","14784438","14793310","14790044","14791458","14788477","14786629","14789567","14792820","14787600","14789848","14793543","14788621","14786830","14787662","14784747","14787153","14790334","14792379","14785876","14788793","14787071","14792571","14791555","14790026","14789044","14787756","14784546","14792618","14786926","14790053","14790020","14792449","14791246","14788286","14791149","14791843","14788807","14787666","14791566","14791852","14791359","14787423","14789008","14789005","14786336","14786858","14791361","14791854","14786392","14786325","14785195","14792914","14785175","14790531","14788110","14786079","14791300","14792950","14790478","14786706","14793041","14785100","14788255","14789049","14790321","14791672","14786065","14787288","14788218","14789250","14784755","14791498","14787233","14784294","14792490","14793588","14785380","14784408","14784802","14788955","14789849","14787597","14789751","14789395","14786840","14788026","14791641","14792018","14791951","14791370","14784108","15140121","14784438","14793310","14790044","14793433","14790380","14784614","14786557","14792078","14788847","14791455","14792583","14786469","14786397","15246212"]},"route":{"id":"1005031","code":"5350","name":"Estação Diamante/Zoológico via Estação Barreiro"},"first":["Estação Diamante - Plataforma E6",-19.99474173,-44.02405225],"last":["Estação Diamante - Plataforma E6",-19.99474173,-44.02405225],"expected":[{"from":"14786472","through":"14792888","destination":"Estação Barreiro"},{"from":"14793433","through":"14786397","destination":"Estação Diamante"}],"repeated":["14784108","15140121","14784438","14793310","14790044","15246212"]},{"pattern":{"id":"7aaf3f67feb4187ff4cb","route":"1004842","headsign":"Estação Venda Nova / Parque Mangabeiras (Carnaval)","stops":["15328783","14787078","14792414","14790981","14788989","14784558","14790377","14791678","32313825","14786804","14787401","14788753","14789281","14789919","14790436","14786889","14788058","14789244","14792417","14784174","15140043","14790072","14786922","14787673","14792666","14784629","14786405","14790912","14793300","14785297","14789032","14790741","14792122","14786828","14789113","14792372","14790754","14788087","14785820","14786479","14787650","14793196","14784966","14784826","14787212","14784117","14787309","14788404","14791954","14792918","14787704","14786868","14786151","14788415","14789098","14785460","14787738","14787315","14790435","14791396","14791186","14785657","14787739","14788816","14791519","14788834","14785343","14784782","14787264","14793042","14786498","14787127","14791028","14792517","14789705","20700618","14785904","14793380","14791161","14785296","14793299","14790920","14786406","14784631","14792667","14787674","14786920","15140042","14787452","14792418","14788734","14787394","14786030","14785406","14790434","14789955","14788814","14786133","14792131","14788990","14790980","14792416","14787074","15328781"]},"route":{"id":"1004842","code":"6150","name":"Estação Venda Nova/Parque Mangabeiras via Estação São Gabriel"},"first":["Estação Venda Nova - Plataforma F1",-19.80930686,-43.9702718],"last":["Estação Venda Nova - Plataforma E1",-19.80924882,-43.9701806],"expected":[{"from":"14787078","through":"14784174","destination":"Estação São Gabriel"},{"from":"14787452","through":"14787074","destination":"Estação Venda Nova"}],"repeated":[]},{"pattern":{"id":"27771349845db07dbcb1","route":"1004842","headsign":"Estação Venda Nova/Parque Mangabeiras","stops":["15328781","14787078","14792414","14790981","14788989","14784558","15328630","14790377","14791678","32313825","14786804","14787401","14788753","14789281","14789919","14790436","14786889","14788058","14789244","14792417","14784174","15140043","14790072","14786922","14787673","14792666","14784629","14786405","14790912","14793300","14785297","14789032","14790741","14792122","14786828","14789113","14792372","14790754","14788087","14785820","14786479","14787650","14793196","14784966","14784826","14787212","14784117","14787309","14788404","14791954","14792918","14787704","14786868","14788415","14789098","14785460","14787738","14787315","14790435","14791396","14789376","14791186","14785657","14787739","14788816","14791519","14788834","14785343","14784782","14787264","14793042","14786498","14787127","14791028","14792517","14789705","14793733","14785904","14793380","14791161","14785296","14793299","14790920","14786406","14784631","14792667","14787674","14786920","14789570","15140120","14787452","14792418","14788734","14787394","14786030","14785406","14790434","14789955","14788814","14786133","14792131","15328630","14788990","14790980","14792416","14787074","15328781"]},"route":{"id":"1004842","code":"6150","name":"Estação Venda Nova/Parque Mangabeiras via Estação São Gabriel"},"first":["Estação Venda Nova - Plataforma E1",-19.80924882,-43.9701806],"last":["Estação Venda Nova - Plataforma E1",-19.80924882,-43.9701806],"expected":[{"from":"14787078","through":"14784558","destination":"Estação Vilarinho"},{"from":"14790377","through":"14784174","destination":"Estação São Gabriel"},{"from":"14787452","through":"14792131","destination":"Estação Vilarinho"},{"from":"14788990","through":"14787074","destination":"Estação Venda Nova"}],"repeated":["15328630","15328781"]},{"pattern":{"id":"bdbace79e498c107740c","route":"561886","headsign":"ESTACAO BARREIRO / SOLAR VIA ESTACAO DIAMANTE - MADRUGAO VIA BRASIL INDUSTRIAL","stops":["15140079","14788235","14791980","14785237","14791915","14790196","14792524","14789597","14790405","14785321","14793375","14785376","14786033","14785427","14792015","14790984","14790233","15246202","21235748","14786137","14784720","14785546","14789670","14784964","14785808","14784439","14785024","14792410","14789014","14787038","14793039","14791782","14784772","14789870","14790608","14787768","14788904","14790455","14791653","14791986","14790733","14788943","14793425","14785421","14790979","14791350","14784759","14785205","14786568","14785235","14791352","14790977","14786478","14790716","14785324","14784650","14785521","14790650","14792470","14790850","14789104","14788859","14791143","14789048","14790743","14791929","14791654","14790450","14788905","14787006","14789837","14784954","14790204","14791721","14793046","14787034","14793437","14792397","14784373","14784461","14785848","14784956","14789598","14792006","14784713","14786161","14788046","15246202","21235748","14790213","14792016","14784742","14786036","14786149","14793378","14785381","14789833","14791558","14790581","14784243","14790826","14789733","14784438","14792613","14791958","14784108","15140079"]},"route":{"id":"561886","code":"342","name":"Estação Barreiro / Solar Via Estação Diamante"},"first":["Estação Barreiro - Plataforma A5",-19.97426362,-44.02153587],"last":["Estação Barreiro - Plataforma A5",-19.97426362,-44.02153587],"expected":[{"from":"14788235","through":"14790233","destination":"Estação Diamante"},{"from":"14790213","through":"14784108","destination":"Estação Barreiro"}],"repeated":["15246202","21235748","15140079"]},{"pattern":{"id":"f16fa59eb70426e1deff","route":"561886","headsign":"Estação Barreiro (Atendimento Ao Bairro Solar)","stops":["15140079","14788235","14791980","14785237","14791915","14790196","14789040","14792524","14789597","14790405","14785321","14793375","14785376","14786033","14785427","14792015","14790984","14790233","15246199","14791276","14789659","14790888","14788162","14784686","14787768","14788904","14790455","14791653","14791986","14790733","14788943","14793425","14790979","14791350","14784759","14785205","14786568","14785235","14791352","14790977","14786478","14790716","14785324","14784650","14785521","14790650","14792470","14790850","14789104","14786289","14787097","14788771","14788830","14790248","14788365","14788859","14791143","14789048","14790743","14791929","14791654","14790450","14788905","14785147","14790836","14792347","14792967","14791230","15246199","14792016","14784742","14786036","14786149","14793378","14785381","14789833","14791558","14790581","14784243","14790826","14789733","14784438","14792613","14791958","14784108","15140079"]},"route":{"id":"561886","code":"342","name":"Estação Barreiro / Solar Via Estação Diamante"},"first":["Estação Barreiro - Plataforma A5",-19.97426362,-44.02153587],"last":["Estação Barreiro - Plataforma A5",-19.97426362,-44.02153587],"expected":[{"from":"14788235","through":"14790233","destination":"Estação Diamante"},{"from":"14792016","through":"14784108","destination":"Estação Barreiro"}],"repeated":["15246199","15140079"]},{"pattern":{"id":"ec084f68556274bce71b","route":"561886","headsign":"Estação Barreiro","stops":["15140079","14788235","14791980","14785237","14791915","14790196","14792524","14789597","14790405","14785321","14793375","14785376","14786033","14785427","14792015","14790984","14790233","15246202","14791276","14789659","14790888","14788162","14784686","14787768","14788904","14790455","14791653","14791986","14790733","14788943","14793425","14785421","14790979","14791350","14784759","14785205","14786568","14785235","14791352","14790977","14786478","14790716","14785324","14784650","14785521","14790650","14792470","14790850","14789104","14788859","14791143","14789048","14790743","14791929","14791654","14790450","14788905","14785147","14790836","14792347","14792967","14791230","15246202","14790213","14792016","14784742","14786036","14786149","14793378","14785381","14789833","14791558","14790581","14784243","14790826","14789733","14784438","14792613","14791958","14784108","15140079"]},"route":{"id":"561886","code":"342","name":"Estação Barreiro / Solar Via Estação Diamante"},"first":["Estação Barreiro - Plataforma A5",-19.97426362,-44.02153587],"last":["Estação Barreiro - Plataforma A5",-19.97426362,-44.02153587],"expected":[{"from":"14788235","through":"14790233","destination":"Estação Diamante"},{"from":"14790213","through":"14784108","destination":"Estação Barreiro"}],"repeated":["15246202","15140079"]}];
test('verified integration station legs retain their sequence-specific directions',()=>{
  const operational=JSON.parse(readFileSync(new URL('../public/data/operacao.json',import.meta.url),'utf8'));
  const original=globalThis.HubAcademicCalendar;
  try{
    globalThis.HubAcademicCalendar={municipalDirectionRules:()=>operational.municipalDirectionRules};
    for(const {pattern:p,route:r,first,last,expected,repeated} of stationReview){
      const s={[p.stops[0]]:first,[p.stops.at(-1)]:last};
      const rule=operational.municipalDirectionRules.find(x=>x.patternId===p.id);
      assert.deepEqual(rule.stopSequence,p.stops,p.id);
      assert.deepEqual(rule.segments,expected,p.id);
      for(const seg of expected)for(const id of p.stops.slice(p.stops.indexOf(seg.from),p.stops.indexOf(seg.through)+1)){
        if(p.stops.filter(x=>x===id).length===1)assert.equal(api.directionAtStop(p,r,s,id),seg.destination,p.id+' '+id);
      }
      for(const id of repeated)assert.equal(api.directionAtStop(p,r,s,id),null,p.id+' repeated '+id);
      const altered={...p,stops:[...p.stops.slice(0,1),'999999999',...p.stops.slice(2)]};
      assert.equal(api.directionAtStop(altered,r,s,expected[0].through),null,p.id+' changed sequence');
    }
  }finally{if(original===undefined)delete globalThis.HubAcademicCalendar;else globalThis.HubAcademicCalendar=original;}
});

// GTFS 202612131932: routes with intermediate stations and special service variants.
const specialServiceReview=[{"pattern":{"id":"966062f5edc3f849e853","route":"561801","headsign":"Venda Nova","stops":["15328814","14784874","14785586","14791419","14793095","14786606","14784831","14792026","15276989","14789798","14789095","14787442","14788764","14791483","14793065","14790109","14786572","14785667","14785626","14792519","14790670","14784163","14787781","14790088","14784433","14793098","14788420","14791523","14785240","14784743","14787068","14787613","14788429","14788925","14790575","14791925","14792890","14789231","14787361","14792931","14789038","14787192","14785725","14784547","14791670","14791704","14786539","14785853","14790958","14791461","14785581","14784612","14788727","14790194","14790809","14789773","14784604","14792835","14788840","14792331","14792906","14791623","14788599","14791596","14792836","14789556","14790789","14784204","14786625","14786623","14784709","14791386","14790808","14785806","14787548","14785619","14791390","14786852","14786266","14787565","14786317","14791761","14792937","14784474","14785758","14792561","14790941","14786361","14789258","14790459","14790787","14787797","14788339","14788766","14787243","14786584","14788021","14785679","14791557","14788823","14793628","14784556","14791701","14788435","14784144","14788745","14786477","14790576","14793068","14791484","14785668","14787437","14790989","15276989","14784172","14784833","14787881","14786644","14791877","14784852","15328814"]},"route":{"id":"561801","code":"608","name":"Estação Venda Nova / Nova Pampulha"},"first":["Estação Venda Nova - Plataforma C1",-19.80914501,-43.96996689],"last":["Estação Venda Nova - Plataforma C1",-19.80914501,-43.96996689],"expected":[{"from":"14784874","through":"14792026","destination":"Estação Vilarinho"},{"from":"14784709","through":"14790989","destination":"Estação Vilarinho"},{"from":"14784172","through":"14784852","destination":"Estação Venda Nova"}],"repeated":["15276989","15328814"]},{"pattern":{"id":"802b005ebee578e91169","route":"562084","headsign":"Serra Verde","stops":["14791837","14786187","14788892","14789015","14787252","14786698","14788350","14787507","14787053","14785986","14790369","14789461","14788636","14785224","14788080","14790740","14790540","14789767","14792570","14786688","14785410","14786861","14786635","14790052","14792378","14784121","14788007","14786146","14792093","14786579","14787815","14784938","14786212","14789910","14789112","14791777","14790197","14786831","14788125","14785353","14793352","14792555","14793107","14789699","14792487","14789880","14792074","14793421","14789431","14784418","15276965","14786099","14791546","14785010","14784339","14788476","14787244","14793312","14790109","14786572","14785667","14791744","14791624","14792747","14787515","14784794","14785341","14790443","14789894","14786230","14785538","14788241","14786995","14791375","14786195","14787982","14784100","14790089","14786606","14784831","14792026","14789003","14790311","14787551","14784671","14785431","14786616","14792569","14789780","14790340","14784263","14788042","14785227","14788622","14789257","14790403","14785910","14786985","14788798","14789263","14787772","14789045","14788154","14790761","14790758","14791837"]},"route":{"id":"562084","code":"609","name":"Serra Verde/Santa Monica"},"first":["Rua Vera Goncalves Terra 545",-19.79796086,-43.95331268],"last":["Rua Vera Goncalves Terra 545",-19.79796086,-43.95331268],"expected":[{"from":"14786187","through":"14784418","destination":"Estação Pampulha"},{"from":"14786099","through":"14790758","destination":"Serra Verde"}],"repeated":["14791837"]},{"pattern":{"id":"76f6d44aede511504616","route":"561896","headsign":"ESTACAO VENDA NOVA / SAVASSI VIA HOSPITAIS - MADRUGAO","stops":["15328781","14784644","14790169","14791887","14788192","14787543","14789596","14784558","15328630","14790377","14791678","14786804","14787401","14788753","14789281","14789919","14790436","14786889","14788058","14789244","14792417","14784174","14788726","15140119","14790072","14787598","14790759","14793332","14785217","14785826","14787669","14792897","14784129","14791590","14789032","14790741","14792122","14786828","14789113","14792372","14790754","14788087","14785820","14786479","14787650","14793196","14784966","14784826","14792423","14787212","14784894","14787264","14787392","14784425","14784365","14787449","14792447","14790318","14784519","14784704","14791609","14786618","14785921","14784565","14789051","14790645","14791781","14789570","15140119","14789517","14792300","14787452","14792418","14788734","14787394","14786030","14785406","14790434","14789955","14788814","14786133","14792131","15328630","14789003","14790311","14787551","14784671","14791805","14789814","14791003","14785955","14792450","15328781"]},"route":{"id":"561896","code":"62","name":"Estação Venda Nova/Savassi Via Hospitais"},"first":["Estação Venda Nova - Plataforma E1",-19.80924882,-43.9701806],"last":["Estação Venda Nova - Plataforma E1",-19.80924882,-43.9701806],"expected":[{"from":"14784644","through":"14784558","destination":"Estação Vilarinho"},{"from":"14790377","through":"14788726","destination":"Estação São Gabriel"},{"from":"14790072","through":"14787212","destination":"Savassi (via Hospitais)"},{"from":"14787392","through":"14787449","destination":"Estação Rio de Janeiro"},{"from":"14790318","through":"14789570","destination":"Estação São Gabriel"},{"from":"14789517","through":"14792131","destination":"Estação Vilarinho"},{"from":"14789003","through":"14792450","destination":"Estação Venda Nova"}],"repeated":["15140119","15328630","15328781"]},{"pattern":{"id":"f94de62ea4fa00005633","route":"561896","headsign":"ESTACAO VENDA NOVA / SAVASSI VIA HOSPITAIS - MADRUGAO-CARNAVAL","stops":["15328781","14784644","14790169","14791887","14788192","14787543","14789596","14784558","15328630","14790377","14791678","14786804","14787401","14788753","14789281","14789919","14790436","14786889","14788058","14789244","14792417","14784174","14788726","15140119","14787598","14790759","14793332","14785217","14785826","14787669","14792897","14784129","14791590","14789032","14790741","14792122","14786828","14789113","14792372","14790754","14788087","14793194","14789060","14788836","14784529","14784669","14785621","14787564","14787392","14786241","14784365","14787449","14792447","14790318","14784519","14784704","14791609","14786618","14785921","14784565","14789051","14790645","14791781","14789570","15140119","14789517","14792300","14787452","14792418","14788734","14787394","14786030","14785406","14790434","14789955","14788814","14786133","14792131","15328630","14789003","14790311","14787551","14784671","14791805","14789814","14791003","14785955","14792450","15328781"]},"route":{"id":"561896","code":"62","name":"Estação Venda Nova/Savassi Via Hospitais"},"first":["Estação Venda Nova - Plataforma E1",-19.80924882,-43.9701806],"last":["Estação Venda Nova - Plataforma E1",-19.80924882,-43.9701806],"expected":[{"from":"14784644","through":"14784558","destination":"Estação Vilarinho"},{"from":"14790377","through":"14788726","destination":"Estação São Gabriel"},{"from":"14787598","through":"14785621","destination":"Área Hospitalar"},{"from":"14787392","through":"14787449","destination":"Estação Rio de Janeiro"},{"from":"14790318","through":"14789570","destination":"Estação São Gabriel"},{"from":"14789517","through":"14792131","destination":"Estação Vilarinho"},{"from":"14789003","through":"14792450","destination":"Estação Venda Nova"}],"repeated":["15140119","15328630","15328781"]},{"pattern":{"id":"e9b288d39d3712ed417d","route":"561896","headsign":"Estação Venda Nova (Via Estacao Vilarinho)","stops":["15328781","14787078","14792414","14790981","14788989","14784558","15328630","14790377","14791678","14786804","14787401","14788753","14789281","14789919","14790436","14786889","14788058","14789244","14792417","14784174","14790072","14786922","14787673","14792666","14784629","14786405","14790912","14793300","14785297","14789032","14790741","14792122","14786828","14789113","14792372","14790754","14788087","14785820","14786479","14787650","14793196","14784966","14784826","14787212","14784894","14787264","14793042","14786498","14787127","14791028","14792517","14789705","14793733","14785904","14793380","14791161","14785296","14793299","14790920","14786406","14784631","14792667","14787674","14786920","14789570","14789517","14792300","14787452","14792418","14788734","14787394","14786030","14785406","14790434","14789955","14788814","14786133","14792131","15328630","14788990","14790980","14792416","14787074","15328781"]},"route":{"id":"561896","code":"62","name":"Estação Venda Nova/Savassi Via Hospitais"},"first":["Estação Venda Nova - Plataforma E1",-19.80924882,-43.9701806],"last":["Estação Venda Nova - Plataforma E1",-19.80924882,-43.9701806],"expected":[{"from":"14787078","through":"14784558","destination":"Estação Vilarinho"},{"from":"14790377","through":"14787212","destination":"Savassi (via Hospitais)"},{"from":"14793042","through":"14792131","destination":"Estação Vilarinho"},{"from":"14788990","through":"14787074","destination":"Estação Venda Nova"}],"repeated":["15328630","15328781"]},{"pattern":{"id":"d35cafe4d5010a52d068","route":"561896","headsign":"Estação Venda Nova (Via Venda Nova Carnaval)","stops":["15328781","14787078","14792414","14790981","14788989","14784558","15328630","14790377","14791678","14786804","14787401","14788753","14789281","14789919","14790436","14786889","14788058","14789244","14792417","14784174","14786922","14787673","14792666","14784629","14786405","14790912","14793300","14785297","14789032","14790741","14792122","14786828","14789113","14792372","14790754","14788087","14793194","14789060","14788836","14784529","14784669","14787564","14784140","14785430","14787004","14786474","14784531","14788247","14787102","14792517","14789705","14793733","14785904","14793380","14791161","14785296","14793299","14790920","14786406","14784631","14792667","14787674","14786920","14789494","14789517","14792300","14787452","14792418","14788734","14787394","14786030","14785406","14790434","14789955","14788814","14786133","14792131","15328630","14788990","14790980","14792416","14787074","15328781"]},"route":{"id":"561896","code":"62","name":"Estação Venda Nova/Savassi Via Hospitais"},"first":["Estação Venda Nova - Plataforma E1",-19.80924882,-43.9701806],"last":["Estação Venda Nova - Plataforma E1",-19.80924882,-43.9701806],"expected":[{"from":"14787078","through":"14784558","destination":"Estação Vilarinho"},{"from":"14790377","through":"14787564","destination":"Área Hospitalar"},{"from":"14787004","through":"14792131","destination":"Estação Vilarinho"},{"from":"14788990","through":"14787074","destination":"Estação Venda Nova"}],"repeated":["15328630","15328781"]},{"pattern":{"id":"771f2771e67cf6650f88","route":"603413","headsign":"Estação Vilarinho / Zoológico Via Estação Venda Nova","stops":["15328633","14788575","14784172","14784833","14787881","14786644","14791877","14784852","15328781","14785483","14792426","14787763","14787774","14787777","14789917","14792871","14792686","14785907","14786866","14788015","14792739","14789050","14785828","14784198","14785593","14787192","14792561","14793286","14792693","14790795","14792924","14788915","14788570","14792157","14787407","14789351","14787806","14789005","14786336","14786858","14787423","14789008","14787808","14788571","14790628","14789493","14789592","14792931","14789038","14786482","14789963","14792810","14792263","14791711","14785795","14791150","14792257","14792697","14792876","14789496","14787776","14787760","14792279","14789532","14784874","14785586","14791419","14793095","14786606","14793559","14784831","14792026","14784558","15328632"]},"route":{"id":"603413","code":"646","name":"Estação Vilarinho/Zoológico Via Estação Venda Nova"},"first":["Estação Vilarinho - Plataforma C10",-19.82155472,-43.94810109],"last":["Estação Vilarinho - Plataforma C8",-19.82166322,-43.94777923],"expected":[{"from":"14788575","through":"14784852","destination":"Estação Venda Nova"},{"from":"14785483","through":"14786858","destination":"Zoológico"},{"from":"14789008","through":"14784558","destination":"Estação Vilarinho"}],"repeated":[]},{"pattern":{"id":"c4469e30f508113482d3","route":"561821","headsign":"Estação São Gabriel (Via Estacao Jose Candido)","stops":["14790299","14792105","14792528","14787850","14793047","20911563","14788625","14789824","14787249","14789591","14789929","14792513","14788862","14787090","14787698","14792333","20911560","14786916","14788639","14791821","14792648","14790749","14788715","20911559","14792129","14792288","14793145","14791520","14786356","14790794","14790330","14789067","14788968","14784113","14786543","14792466","14789897","14788882","14789563","14792682","14784613","14785323","14785327","14785498","14784574","14785056","14793044","14789041","14789830","14792492","14792947","14784773","14787069","14788930","14789478","14790331","14791045","14784949","14786396","14791921","14793404","14791524","14793131","14791431","14790812","14789588","14790108","20911562","14790748","14785857","14791727","14785977","14787575","20911561","14785394","14792338","14787697","14787091","14788881","14789619","14790811","14790243","14787834","14792529","14792106","14790299"]},"route":{"id":"561821","code":"823","name":"Estação São Gabriel / Bairro Vitoria"},"first":["Rua Pallas Athena 495",-19.86037408,-43.87218617],"last":["Rua Pallas Athena 495",-19.86037408,-43.87218617],"expected":[{"from":"14792105","through":"14785323","destination":"Estação José Cândido da Silveira"},{"from":"14785498","through":"14792106","destination":"Bairro Vitória"}],"repeated":["14790299"]},{"pattern":{"id":"df64041013b8624dfaa1","route":"562079","headsign":"Estação Diamante","stops":["15246210","14786472","14793296","14791450","14784357","14787794","14791385","14786347","14784492","14787726","14784384","14789229","14792170","14785428","14784361","14787903","14786730","14792363","14786111","14793164","14784493","14786155","14786769","14787911","14791120","14792227","14791151","14792936","14792725","14786535","14791513","14793149","14792939","14792707","14793341","14792050","14785773","14789459","14793103","14791717","14790849","14792709","14787602","14790138","14790031","14786170","14785140","14791597","14792526","14793288","14791473","14785714","14788977","14792758","14792986","14791153","14791992","14791092","14788001","14786929","14786215","14784484","14792622","14785569","14792991","14787353","14787935","14784332","14785415","14792188","14787339","14784441","14786294","14789368","14784491","14786344","14792004","14791381","14788847","14793262","14791455","14792583","14786469","14786397","15246210"]},"route":{"id":"562079","code":"3052","name":"Estação Diamante/Bh Shopping-Via Havai"},"first":["Estação Diamante - Plataforma D6",-19.99464717,-44.02408119],"last":["Estação Diamante - Plataforma D6",-19.99464717,-44.02408119],"expected":[{"from":"14786472","through":"14790849","destination":"BH Shopping (via Havaí)"},{"from":"14790138","through":"14786397","destination":"Estação Diamante"}],"repeated":["15246210"]}];
test('verified intermediate stations and special service routes retain exact directions',()=>{
  const operational=JSON.parse(readFileSync(new URL('../public/data/operacao.json',import.meta.url),'utf8'));
  const original=globalThis.HubAcademicCalendar;
  try{
    globalThis.HubAcademicCalendar={municipalDirectionRules:()=>operational.municipalDirectionRules};
    for(const {pattern:p,route:r,first,last,expected,repeated} of specialServiceReview){
      const s={[p.stops[0]]:first,[p.stops.at(-1)]:last};
      const rule=operational.municipalDirectionRules.find(x=>x.patternId===p.id);
      assert.deepEqual(rule.stopSequence,p.stops,p.id);
      assert.deepEqual(rule.segments,expected,p.id);
      for(const seg of expected)for(const id of p.stops.slice(p.stops.indexOf(seg.from),p.stops.indexOf(seg.through)+1)){
        if(p.stops.filter(x=>x===id).length===1)assert.equal(api.directionAtStop(p,r,s,id),seg.destination,p.id+' '+id);
      }
      for(const id of repeated)assert.equal(api.directionAtStop(p,r,s,id),null,p.id+' repeated '+id);
      const altered={...p,stops:[...p.stops.slice(0,1),'999999999',...p.stops.slice(2)]};
      assert.equal(api.directionAtStop(altered,r,s,expected[0].through),null,p.id+' changed sequence');
    }
  }finally{if(original===undefined)delete globalThis.HubAcademicCalendar;else globalThis.HubAcademicCalendar=original;}
});

test('audited 65, 4102 and 4106 circuits identify only verified legs',()=>{
  const data=JSON.parse(readFileSync(new URL('../public/data/operacao.json',import.meta.url),'utf8'));
  const verified=[{"pattern":{"id":"09668406e7eb8220a8ab","headsign":"Estacão Vilarinho","stops":["15328634","14788316","14787093","14784249","14789367","14786148","14790421","14788733","14793405","14790420","14786150","14789369","14784250","14787094","14788317","15328634"]},"route":{"code":"65","name":"Estação Vilarinho/Centro Via Antônio Carlos-Direta"},"stops":{"15328634":["Estação Vilarinho - Plataforma C12",-19.82147397,-43.94835858]},"ranges":[[1,7,"Centro"],[9,14,"Estação Vilarinho"]]},{"pattern":{"id":"1b4b7fc98cca7d133089","headsign":"Aparecida (Aparecida/Centro Desvio Feira Avenida Afonso Pena)","stops":["14785911","14785467","14792340","14788648","14787245","14788543","14789714","14789788","14790448","14791353","14784990","14784458","14784783","14788533","14791734","14785613","14789921","14791822","14791579","14791076","14790563","14790037","14786168","14793058","14786874","14784914","14790293","14785597","14785073","14791397","14790419","14791267","14789715","14788562","14789677","14788131","14788741","14791886","14785468","14785911"]},"route":{"code":"4102","name":"Aparecida/Serra"},"stops":{"14785911":["Rua Major Delfino De Paula 3126",-19.88513899,-43.96340174]},"ranges":[[1,18,"Centro"],[20,38,"Aparecida"]]},{"pattern":{"id":"be375f2e7e278cfd5aad","headsign":"São Cristovao","stops":["14788821","14792415","14792957","14786143","14786823","14785613","14789921","14791822","14791223","14791056","14793403","14788353","14786338","14787518","14786677","14789565","14787350","14785864","14792789","14784346","14786189","14790504","14793170","14791343","14790732","14790902","14785883","14784768","14793263","14791770","14790580","14788920","14785805","14788572","14786682","14788081","14785893","14788354","14793209","14791076","14790563","14792563","14790927","14790617","14788305","14784757","14788821"]},"route":{"code":"4106","name":"São Cristovao / Santo Antônio - Via Savassi"},"stops":{"14788821":["Rua Paranaiba 340",-19.89439184,-43.95170209]},"ranges":[[1,22,"Santo Antônio (via Savassi)"],[27,45,"São Cristóvão"]]},{"pattern":{"id":"23461a4eb3ab6a2236bb","headsign":"São Cristóvão (Carnaval)","stops":["14788821","14792415","14792957","14786143","14786823","14785613","14789921","14791822","14791223","14791890","14784429","14785763","14788909","14785674","14788248","14792660","14791500","14790684","14784346","14786189","14790504","14793170","14791343","14790732","14790902","14785883","14784768","14793263","14791770","14790580","14786621","14789150","14784155","14784579","14787552","14786993","14785074","17611494","14790563","14792563","14790927","14790617","14788305","14784757","14788821"]},"route":{"code":"4106","name":"São Cristovao / Santo Antônio - Via Savassi"},"stops":{"14788821":["Rua Paranaiba 340",-19.89439184,-43.95170209]},"ranges":[[1,21,"Santo Antônio"],[26,43,"São Cristóvão"]]}];
  const original=globalThis.HubAcademicCalendar;
  try{
    globalThis.HubAcademicCalendar={municipalDirectionRules:()=>data.municipalDirectionRules};
    for(const {pattern,route,stops,ranges} of verified){
      const rule=data.municipalDirectionRules.find(x=>x.patternId===pattern.id);
      assert.deepEqual(rule.stopSequence,pattern.stops);
      for(const [i,id] of pattern.stops.entries()){
        const expected=ranges.find(([a,b])=>i>=a&&i<=b)?.[2]??null;
        assert.equal(api.directionAtStop(pattern,route,stops,id),expected,pattern.id+' '+id);
      }
      const altered={...pattern,stops:pattern.stops.map((id,i)=>i===2?'999999999':id)};
      assert.equal(api.directionAtStop(altered,route,stops,pattern.stops[ranges[0][0]]),null);
    }
  }finally{if(original===undefined)delete globalThis.HubAcademicCalendar;else globalThis.HubAcademicCalendar=original;}
});

// GTFS 202612131932: campus-terminating variants; the neighborhood headsign is misleading.
const campusTerminatingPatterns=[{"pattern":{"id":"aae8c6b33a077633d0db","route":"561843","shape":"68","direction":"0","headsign":"São Francisco (Atendimento A UFMG)","stops":["14792592","14789508","14789029","14785705","14786391","14787475","14788025","14792179","14793197","14791927","14792956","14785846","14792208","14784922","14787927","14784459","14792454","14791440","14790633","14787396","14792480","14792483","14785466","14792916","14791078","14787545","14785939","14785606","14787480","14788087","14785745","14785817","14791967","14787374","14790384","14790563","14790037","14786168","14786874","14788109","14786790","14784312","14792384","14791786","14791055","14786175","14788580","14785999","14791646","14789559","14787402","14784309","14793254","14784473","14792171","14785861","14791407","14785549","14787314"],"tripCount":87},"route":{"id":"561843","code":"9502","name":"São Geraldo/São Francisco Via Esplanada"},"stops":{"14792592":["Avenida Itaite 1023",-19.89674432,-43.89452717],"14787314":["Rua Professor Mario Werneck 100",-19.87321079,-43.96649981]}},{"pattern":{"id":"acc6ca3b5bac11e2a47b","route":"561853","shape":"542","direction":"0","headsign":"São Francisco (Atendimento A UFMG)","stops":["14787204","14785961","14784514","14792640","14793306","14787319","14788558","14792302","14789612","14788774","14788954","14790481","14785004","14786457","14787304","14787672","14788785","14787344","14786235","14784561","14784431","14785048","14785775","14786911","14788779","14784677","14792366","14785592","14787945","14787197","14786179","14784353","14793036","14785596","14791413","14787645","14788612","14788176","14784419","14789315","14790320","14793106","14786275","14792445","14784975","14787050","14788239","14785327","14785498","14787108","14791479","14784576","14789647","14790763","14793368","14791609","14786618","14785921","14784565","14789051","14790722","14789334","14792460","14793049","14785307","14788672","14787542","14791004","14789607","14785890","14784680","14788732","14788109","14786790","14789476","14790516","14792384","14791786","14791055","14786175","14788580","14785999","14791646","14789559","14787402","14784309","14793254","14789925","14785650","14786355"],"tripCount":65},"route":{"id":"561853","code":"9550","name":"Casa Branca/São Francisco Via Estação José Cândido"},"stops":{"14787204":["Avenida Santa Albertina 759",-19.89296474,-43.88720584],"14786355":["Avenida Reitor Mendes Pimentel 175",-19.86391674,-43.95942676]}}];
test('9502 and 9550 point directions target UFMG only on the verified campus trips',()=>{
  const data=JSON.parse(readFileSync(new URL('../public/data/operacao.json',import.meta.url),'utf8'));
  const original=globalThis.HubAcademicCalendar;
  try{
    globalThis.HubAcademicCalendar={municipalDirectionRules:()=>data.municipalDirectionRules};
    for(const {pattern,route,stops} of campusTerminatingPatterns){
      const rule=data.municipalDirectionRules.find(x=>x.patternId===pattern.id);
      assert.deepEqual(rule.stopSequence,pattern.stops);
      for(const id of pattern.stops)assert.equal(api.directionAtStop(pattern,route,stops,id),'UFMG',id);
      const changed={...pattern,stops:pattern.stops.map((id,i)=>i===2?'unknown':id)};
      assert.equal(api.directionAtStop(changed,route,stops,pattern.stops[0]),'São Francisco');
      assert.equal(api.directionAtStop({...pattern,id:'unreviewed'},route,stops,pattern.stops[0]),'São Francisco');
    }
  }finally{if(original===undefined)delete globalThis.HubAcademicCalendar;else globalThis.HubAcademicCalendar=original;}
});

// GTFS 202612131932, round 10: 5107, 66, 62, 33 and 4031 checked against BHTRANS itineraries; turns and repeated stops stay unassigned.
const hospitalCorridorReview=[{"pattern":{"id":"1ee2a521a42663a0b153","route":"561834","headsign":"Estação Pampulha","stops":["15252278","14787630","14784645","14785707","14787518","14786677","14789565","14787350","14786331","14784097","14791356","14784428","14788861","14787682","14786785","14789497","14786682","14788081","14785893","14784599","14787625","15252278"]},"route":{"id":"561834","code":"5107","name":"Estação Pampulha/Savassi"},"first":["Estação Pampulha - Plataforma F5",-19.8438203,-43.96663998],"last":["Estação Pampulha - Plataforma F5",-19.8438203,-43.96663998],"expected":[{"from":"14787630","through":"14787350","destination":"Savassi (via Antônio Carlos)"},{"from":"14784428","through":"14787625","destination":"Estação Pampulha"}],"repeated":["15252278"],"turns":["14786331","14784097","14791356"]},{"pattern":{"id":"82f6f7ce2543ee7f51bf","route":"562052","headsign":"Estação Vilarinho","stops":["15328630","14790377","14791678","14786804","14787401","14788753","14789281","14789919","14790436","14786889","14788058","14789244","14792417","14784174","14790072","14786922","14787673","14792666","14784629","14786405","14790912","14793300","14785297","14790982","14793406","14788728","14793331","14786267","14790499","14793042","14792007","14787564","14787392","14784365","14788736","14793405","14790994","14785296","14793299","14790920","14786406","14784631","14792667","14787674","14786920","14787452","14792418","14788734","14787394","14786030","14785406","14790434","14789955","14788814","14786133","14792131","14790387","15328630"]},"route":{"id":"562052","code":"66","name":"Estação Vilarinho/Centro/Hospitais Via Cristiano Machado"},"first":["Estação Vilarinho - Plataforma C4",-19.82189536,-43.94710063],"last":["Estação Vilarinho - Plataforma C4",-19.82189536,-43.94710063],"expected":[{"from":"14790377","through":"14792007","destination":"Centro / Hospitais"},{"from":"14787392","through":"14790387","destination":"Estação Vilarinho"}],"repeated":["15328630"],"turns":["14787564"]},{"pattern":{"id":"ff443dff3e582734717e","route":"562052","headsign":"Estação Vilarinho","stops":["15328630","14790377","14791678","14786804","14787401","14788753","14789281","14789919","14790436","14786889","14788058","14789244","14792417","14784174","14790072","14786922","14787673","14792666","14784629","14786405","14790912","14793300","14785297","14790982","14793406","14788728","14793331","14786267","14790499","14793042","14792007","15328630"]},"route":{"id":"562052","code":"66","name":"Estação Vilarinho/Centro/Hospitais Via Cristiano Machado"},"first":["Estação Vilarinho - Plataforma C4",-19.82189536,-43.94710063],"last":["Estação Vilarinho - Plataforma C4",-19.82189536,-43.94710063],"expected":[{"from":"14790377","through":"14793042","destination":"Centro / Hospitais"}],"repeated":["15328630"],"turns":["14792007"]},{"pattern":{"id":"b033b8d2afdae7943d0e","route":"561896","headsign":"Estação Venda Nova","stops":["15328781","14787078","14792414","14790981","14788989","14784558","14790653","14790377","14791678","14786804","14787401","14789281","14789919","14790436","14786889","14788058","14789244","14792417","14784174","14790072","14786922","14787673","14792666","14784629","14786405","14790912","14793300","14785297","14789032","14790741","14792122","14786828","14789113","14792372","14790754","14788087","14785820","14786479","14787650","14793196","14784966","14784826","14787212","14784894","14787264","14793042","14786498","14787127","14791028","14792517","14789705","14793733","14785904","14793380","14791161","14785296","14793299","14790920","14786406","14784631","14792667","14787674","14786920","14789570","14789517","14792300","14787452","14792418","14788734","14787394","14786030","14785406","14790434","14789955","14788814","14786133","14792131","17068697","14788990","14790980","14792416","14787074","15328781"]},"route":{"id":"561896","code":"62","name":"Estação Venda Nova/Savassi Via Hospitais"},"first":["Estação Venda Nova - Plataforma E1",-19.80924882,-43.9701806],"last":["Estação Venda Nova - Plataforma E1",-19.80924882,-43.9701806],"expected":[{"from":"14787078","through":"14787212","destination":"Savassi (via Hospitais)"},{"from":"14793042","through":"14787074","destination":"Estação Venda Nova"}],"repeated":["15328781"],"turns":["14784894","14787264"]},{"pattern":{"id":"701a4e7444cab5b7e1c5","route":"561808","headsign":"Estação Barreiro","stops":["15140124","14791878","14791360","14787241","14791458","14788477","14786629","14789567","14792820","14787600","14789848","14792042","14790017","14793270","14789965","14786594","14784260","14792661","14787782","14785489","14793193","14791239","14788998","14787341","14786713","14790651","14785841","14792411","14793331","14784537","14790499","14789771","14786067","14787486","14789534","14788017","14784299","14784732","14789589","14787318","14785168","14791275","14792997","14787989","14789735","14791617","14787412","14788947","14784486","22333865","14791476","14784362","14786665","14790349","14792437","14789361","14791323","14789849","14787597","14789751","14789395","14786840","14788026","14791641","14787292","14791399","14791960","15140124"]},"route":{"id":"561808","code":"33","name":"Estação Barreiro/Centro-Hospitais"},"first":["Estação Barreiro - Plataforma E3",-19.97367878,-44.02116303],"last":["Estação Barreiro - Plataforma E3",-19.97367878,-44.02116303],"expected":[{"from":"14791878","through":"14789771","destination":"Centro / Hospitais"},{"from":"14789534","through":"14791960","destination":"Estação Barreiro"}],"repeated":["15140124"],"turns":["14786067","14787486"]},{"pattern":{"id":"32a0810d3478cf4df5d5","route":"562023","headsign":"Santa Maria","stops":["14791683","14787255","14784145","14792516","14792565","14793146","14785953","14785600","14784099","14787773","14787133","14787057","14793392","14790946","14790184","14787333","14788863","14792805","14784393","14790996","14787787","14787902","14791699","14791747","14784389","14789412","14789937","14792975","14784958","14791527","14785165","14784475","14784408","14784802","14788955","14790501","14784177","14788621","14793401","14789487","14791072","14784616","14793207","14787227","14789965","14784260","14792661","14787782","14785489","14793193","14791239","14791043","14788998","14787766","14793347","14790847","14788518","14784196","14786448","14784657","14791764","14786425","14784578","14787567","14790008","14785504","14791834","14784542","14791707","14784840","14792736","14792941","14788495","14790064","14791275","14792997","14787767","14788981","14791032","14787412","14788947","14786112","14791476","14792703","14786665","14790349","14792437","14787226","14792311","14791119","14790678","14789881","14792312","14786830","14787662","14792490","14785380","14784408","14788856","14784463","14785047","14791801","14789448","14785018","14793016","14791073","14784392","14791748","14791751","14789784","14790513","14784354","14792757","14788520","14787336","14790776","14793445","14791020","14786608","14787758","14784218","14785944","14784232","14784143","14792498","14792566","14792511","14791169","14791683"]},"route":{"id":"562023","code":"4031","name":"Santa Maria / Hospitais"},"first":["Rua Padre Lopes Cancado 95",-19.94512365,-44.01047916],"last":["Rua Padre Lopes Cancado 95",-19.94512365,-44.01047916],"expected":[{"from":"14787255","through":"14784578","destination":"Centro / Hospitais"},{"from":"14790008","through":"14791169","destination":"Santa Maria"}],"repeated":["14791683","14784408"],"turns":["14787567"]}];
test('round 10 Pampulha and Hospitais variants keep only verified legs',()=>{
  const operational=JSON.parse(readFileSync(new URL('../public/data/operacao.json',import.meta.url),'utf8'));
  const original=globalThis.HubAcademicCalendar;
  try{
    globalThis.HubAcademicCalendar={municipalDirectionRules:()=>operational.municipalDirectionRules};
    for(const {pattern:p,route:r,first,last,expected,repeated,turns} of hospitalCorridorReview){
      const s={[p.stops[0]]:first,[p.stops.at(-1)]:last};
      const rule=operational.municipalDirectionRules.find(x=>x.patternId===p.id);
      assert.equal(rule.routeCode,r.code,p.id);
      assert.deepEqual(rule.stopSequence,p.stops,p.id);
      assert.deepEqual(rule.segments,expected,p.id);
      for(const seg of expected)for(const id of p.stops.slice(p.stops.indexOf(seg.from),p.stops.indexOf(seg.through)+1)){
        if(p.stops.filter(x=>x===id).length===1)assert.equal(api.directionAtStop(p,r,s,id),seg.destination,p.id+' '+id);
      }
      for(const id of repeated)assert.equal(api.directionAtStop(p,r,s,id),null,p.id+' repeated '+id);
      for(const id of turns)assert.equal(api.directionAtStop(p,r,s,id),null,p.id+' turn '+id);
      const altered={...p,stops:[...p.stops.slice(0,1),'999999999',...p.stops.slice(2)]};
      assert.equal(api.directionAtStop(altered,r,s,expected[0].through),null,p.id+' changed sequence');
      assert.equal(api.directionAtStop({...p,id:'unreviewed'},r,s,expected[0].through),null,p.id+' unreviewed pattern');
    }
  }finally{if(original===undefined)delete globalThis.HubAcademicCalendar;else globalThis.HubAcademicCalendar=original;}
});
