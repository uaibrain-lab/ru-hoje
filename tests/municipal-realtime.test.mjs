import test from 'node:test';
import assert from 'node:assert/strict';
import {gzipSync} from 'node:zlib';
import {projectOfficialDelays,tripDelaysForStop,normalizeTripDelayRoutes,filterVehiclesForStop,vehiclePositionsForStop} from '../public/assets/municipal-realtime.js';
import {shardForStop} from '../public/assets/municipal-schedules.js';

const stop='14791950';
const now=Date.parse('2026-11-23T18:58:00-03:00');
const minutes=h=>h*60*1000;
const cal={exceptions:{},services:{
  '307679':{start_date:'20240101',end_date:'20261231',
    monday:'1',tuesday:'1',wednesday:'1',thursday:'1',friday:'1',
    saturday:'0',sunday:'0'}
}};
const row=['T-51','562134','307679',16,19*3600+7*60,19*3600];
const upstream=(override={})=>({
  routeId:'562134',tripId:'T-51',startDate:'20261123',startTime:'19:00:00',
  observedStopId:'14780000',observedStopSequence:12,
  delaySeconds:120,lastFeedUpdateAt:new Date(now-8000).toISOString(),
  ...override
});

test('atraso oficial é somado à viagem e ponto exatos, jamais à linha genérica',()=>{
  const out=projectOfficialDelays([upstream()],[row],{stopId:stop,calendar:cal,now});
  assert.equal(out.length,1);
  assert.equal(out[0].at,Date.parse('2026-11-23T19:09:00-03:00'));
  assert.equal(out[0].source,'SUMOB_GTFS_RT_DELAY_JOIN');
  assert.equal(out[0].delaySeconds,120);
  assert.equal(projectOfficialDelays([upstream({delaySeconds:-60})],[row],
    {stopId:stop,calendar:cal,now})[0].at,
    Date.parse('2026-11-23T19:06:00-03:00'));
});
test('percurso errado, serviço inativo, data antiga e trip_id diferente não geram chegada',()=>{
  const scenarios=[
    upstream({routeId:'562165'}),upstream({tripId:'another'}),
    upstream({startTime:'18:00:00'}),upstream({startDate:'20261122'}),
    upstream({observedStopSequence:17}),
    upstream({lastFeedUpdateAt:new Date(now-minutes(4)).toISOString()}),
    upstream({delaySeconds:99999}),upstream({observedStopId:'../../bad'})
  ];
  for(const item of scenarios){
    assert.deepEqual(projectOfficialDelays([item],[row],{stopId:stop,calendar:cal,now}),[]);
  }
  assert.deepEqual(projectOfficialDelays([upstream()],[['T-51','562134','307680',16,68820,68400]],
    {stopId:stop,calendar:cal,now}),[]);
});
test('duas passagens pelo ponto permanecem distintas por stop_sequence',()=>{
  const times=[
    ['T-51','562134','307679',16,19*3600+7*60,19*3600],
    ['T-51','562134','307679',29,19*3600+25*60,19*3600]
  ];
  const result=projectOfficialDelays([upstream()],times,{stopId:stop,calendar:cal,now});
  assert.equal(result.length,2);
  assert.notEqual(result[0].stopSequence,result[1].stopSequence);
  const current=projectOfficialDelays([upstream({observedStopId:stop,observedStopSequence:29})],times,
    {stopId:stop,calendar:cal,now});
  assert.equal(current.length,1);
  assert.equal(current[0].stopSequence,29);
});
test('carrega apenas 1 shard GTFS da parada e rejeita versão inconsistente',async()=>{
  const data=JSON.stringify({[stop]:[row]});
  const packed=gzipSync(Buffer.from(data));
  const manifest={gtfsVersion:'202611221922',feedEndDate:'20261231'};
  const index={schema:1,buckets:256,version:manifest.gtfsVersion,
    validThrough:manifest.feedEndDate,sizes:{[shardForStop(stop)+'.json.gz']:packed.byteLength}};
  const files={
    '/externo/catalog/manifest.json':manifest,
    '/externo/catalog/rt-trips/index.json':index,
    '/externo/catalog/arrivals/calendar.json':cal
  };
  const paths=[];
  const fetchFn=async url=>{
    const path=String(url).split('?')[0];paths.push(path);
    if(path.endsWith('.json.gz'))return new Response(packed,{status:200});
    if(!(path in files))return new Response('missing',{status:404});
    return new Response(JSON.stringify(files[path]),{status:200,
      headers:{'Content-Type':'application/json'}});
  };
  const got=await tripDelaysForStop(stop,[upstream()],{now,fetchFn});
  assert.equal(got.length,1);
  assert.equal(paths.length,4);
  assert.ok(paths[3].endsWith(shardForStop(stop)+'.json.gz'));
  index.version='outdated';
  await assert.rejects(()=>tripDelaysForStop(stop,[upstream()],{now,fetchFn}),
    /VERSION_MISMATCH/);
});

test('código público 51 da SUMOB corresponde somente ao route_id 562134 do GTFS',()=>{
  const catalog=[
    {id:'562134',code:'51',name:'Estação Pampulha / Centro'},
    {id:'562165',code:'52',name:'Outra linha'},
    {id:'562999',code:'51',name:'Código duplicado fora da parada'}
  ];
  const wanted=new Set(['562134']);
  const mapped=normalizeTripDelayRoutes([upstream({routeId:'51'})],catalog,wanted);
  assert.equal(mapped.length,1);
  assert.equal(mapped[0].routeId,'562134');
  assert.equal(projectOfficialDelays(mapped,[row],{stopId:stop,calendar:cal,now}).length,1);
  assert.deepEqual(normalizeTripDelayRoutes([upstream({routeId:'52'})],catalog,wanted),[]);
  assert.deepEqual(normalizeTripDelayRoutes([upstream({routeId:'999'})],catalog,wanted),[]);
  assert.deepEqual(normalizeTripDelayRoutes([upstream({routeId:'51'})],
    catalog,new Set(['562134','562999'])),[],
    'Código público duplicado entre linhas atendendo o ponto não pode virar ETA');
});

test('um atraso em parada futura não substitui o atraso da parada anterior',()=>{
  const stops=[
    ['T-51','562134','307679',16,19*3600+7*60,19*3600],
    ['T-51','562134','307679',29,19*3600+25*60,19*3600]
  ];
  const readings=[
    upstream({observedStopSequence:12,observedStopId:'14780000',delaySeconds:120}),
    upstream({observedStopSequence:25,observedStopId:'14781000',delaySeconds:600})
  ];
  const out=projectOfficialDelays(readings,stops,{stopId:stop,calendar:cal,now});
  assert.equal(out.length,2);
  assert.equal(out.find(x=>x.stopSequence===16).delaySeconds,120,
    'O destino antes da observação 25 precisa usar a observação 12');
  assert.equal(out.find(x=>x.stopSequence===29).delaySeconds,600,
    'O destino depois da observação 25 deve usar o atraso mais próximo');
});
test('atrasos contraditórios na mesma parada não geram previsão inventada',()=>{
  const conflict=[
    upstream({observedStopSequence:12,delaySeconds:120}),
    upstream({observedStopSequence:12,delaySeconds:800})
  ];
  assert.deepEqual(projectOfficialDelays(conflict,[row],{stopId:stop,calendar:cal,now}),[]);
  const extraObservation=upstream({observedStopSequence:14,
    observedStopId:'14783000',delaySeconds:240});
  const result=projectOfficialDelays([...conflict,extraObservation],[row],
    {stopId:stop,calendar:cal,now});
  assert.equal(result.length,1);
  assert.equal(result[0].delaySeconds,240,
    'Uma observação posterior e inequívoca pode recuperar a previsão');
});

test('NO_DATA interrompe ETA até uma observação posterior com atraso confiável',()=>{
  const times=[
    ['T-51','562134','307679',16,19*3600+7*60,19*3600],
    ['T-51','562134','307679',29,19*3600+25*60,19*3600]
  ];
  const events=[
    upstream({observedStopSequence:12,observedStopId:'14780120',delaySeconds:120}),
    upstream({observedStopSequence:14,observedStopId:'14780140',
      kind:'NO_DATA',delaySeconds:undefined}),
    upstream({observedStopSequence:20,observedStopId:'14780200',delaySeconds:360})
  ];
  const projected=projectOfficialDelays(events,times,{stopId:stop,calendar:cal,now});
  assert.deepEqual(projected.map(x=>x.stopSequence),[29]);
  assert.equal(projected[0].delaySeconds,360);
});
test('SKIPPED impede ETA na parada não atendida, mas não interrompe próximo destino',()=>{
  const times=[
    ['T-51','562134','307679',16,19*3600+7*60,19*3600],
    ['T-51','562134','307679',29,19*3600+25*60,19*3600]
  ];
  const events=[
    upstream({observedStopSequence:12,observedStopId:'14780120',delaySeconds:120}),
    upstream({observedStopSequence:16,observedStopId:stop,
      kind:'SKIPPED',delaySeconds:undefined})
  ];
  const projected=projectOfficialDelays(events,times,{stopId:stop,calendar:cal,now});
  assert.deepEqual(projected.map(x=>x.stopSequence),[29]);
  assert.equal(projected[0].delaySeconds,120);
});
test('NO_DATA no próprio ponto e conflito com delay não produzem previsão',()=>{
  const events=[
    upstream({observedStopSequence:12,observedStopId:'14780120',delaySeconds:120}),
    upstream({observedStopSequence:16,observedStopId:stop,
      kind:'NO_DATA',delaySeconds:undefined})
  ];
  assert.deepEqual(projectOfficialDelays(events,[row],{stopId:stop,calendar:cal,now}),[]);
  const conflict=[
    upstream({observedStopSequence:16,observedStopId:stop,delaySeconds:120}),
    events[1]
  ];
  assert.deepEqual(projectOfficialDelays(conflict,[row],{stopId:stop,calendar:cal,now}),[]);
});

test('GPS de um ponto só mostra viagens que atendem a parada e ainda não passaram',()=>{
  const catalog=[{id:'562134',code:'51'},{id:'562165',code:'52'}];
  const v={routeId:'51',tripId:'T-51',vehicleId:'ok',startDate:'20261123',startTime:'19:00:00',currentStopSequence:12};
  const records=[v,{...v,vehicleId:'other-trip',tripId:'wrong'},{...v,vehicleId:'other-line',routeId:'52'},
    {...v,vehicleId:'passed',currentStopSequence:17},{...v,vehicleId:'inactive',startDate:'20261122'},
    {...v,vehicleId:'different-start',startTime:'18:00:00'},{...v,vehicleId:'unknown',tripId:''}];
  assert.deepEqual(filterVehiclesForStop(records,[row],catalog,cal).map(x=>x.vehicleId),['ok']);
  assert.equal(filterVehiclesForStop([{...v,currentStopSequence:16}],[row],catalog,cal).length,1);
  assert.equal(filterVehiclesForStop([v],[row],[...catalog,{id:'562166',code:'51'}],cal).length,0);
});
