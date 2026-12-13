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
