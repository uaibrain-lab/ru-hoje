import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
const src=readFileSync(new URL('../public/assets/municipal-catalog.js',import.meta.url),'utf8');
const pointer={commit:'a'.repeat(40),version:'202612131200'};
const manifest={gtfsVersion:pointer.version,feedStartDate:'20261201',feedEndDate:'20261231',routes:1,stops:2,uniqueStopPatterns:1};
const index={schema:1,buckets:256,version:pointer.version,validThrough:manifest.feedEndDate};
const values={'manifest.json':manifest,'routes.json':[{id:'R',code:'1',name:'Teste'}],'stops.json':{'1':['A',-19,-43],'2':['B',-19,-43]},'patterns.json':[{id:'P',route:'R',stops:['1','2']}],'arrivals/index.json':index,'arrivals/calendar.json':{services:{},exceptions:{}},'rt-trips/index.json':{...index,sizes:Object.fromEntries(Array.from({length:256},(_,i)=>[i.toString(16).padStart(2,'0'),1]))}};
function setup(change){const calls=[],ctx={AbortSignal,Response,fetch:async(url)=>{calls.push(url);let path=url.split('/catalog/')[1];return new Response(JSON.stringify(change?.(path,values[path])??values[path]??[]))}};vm.runInNewContext(src,ctx);return {api:ctx.HubMunicipalCatalog,ctx,calls}}
test('pinned remote snapshot keeps all consumers on same commit',async()=>{
  const {api,calls,ctx}=setup();const base=await api.prepare({pointer,today:'20261213',fetchFn:ctx.fetch});
  assert.match(base,new RegExp(pointer.commit));
  assert.equal(calls.length,7);
  assert.equal((await (await api.fetch('/externo/catalog/manifest.json')).json()).gtfsVersion,pointer.version);
  await api.fetch('/externo/catalog/arrivals/00.json.gz?v=old');
  assert.equal(calls.at(-1),base+'arrivals/00.json.gz');
  assert.equal(await api.prepare({pointer:{...pointer,commit:'b'.repeat(40)}}),base);
});
test('mismatched index or unknown stop leaves bundled catalog active',async()=>{
  for(const change of [(p,v)=>p==='arrivals/index.json'?{...v,version:'other'}:v,(p,v)=>p==='patterns.json'?[{id:'P',route:'R',stops:['999']}]:v]){
    const {api,ctx,calls}=setup(change);
    assert.equal(await api.prepare({pointer,today:'20261213',fetchFn:ctx.fetch}),'/externo/catalog/');
    await api.fetch('/externo/catalog/manifest.json');assert.equal(calls.at(-1),'/externo/catalog/manifest.json');
  }
});
