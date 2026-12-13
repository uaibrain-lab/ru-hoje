// Validate real GitHub delivery, matching the approved package byte-for-byte.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import path from 'node:path';
const root=process.argv[2];
assert.ok(root,'Usage: node scripts/verify-remote-municipal-snapshot.mjs EXTERNO_DIR');
const pointer=JSON.parse(await readFile(path.join(root,'municipal-catalog-pointer.json'),'utf8'));
assert.match(pointer.commit,/^[a-f0-9]{40}$/);
const m=JSON.parse(await readFile(path.join(root,'catalog/manifest.json'),'utf8'));
assert.equal(pointer.version,m.gtfsVersion);
const base='https://raw.githubusercontent.com/uaibrain-lab/onibusexternobh/'+pointer.commit+'/catalog/';
const hash=x=>createHash('sha256').update(x).digest('hex');
for(const file of ['manifest.json','routes.json','stops.json','patterns.json','shapes.json','arrivals/index.json','arrivals/calendar.json','rt-trips/index.json','arrivals/00.json.gz','arrivals/ff.json.gz','rt-trips/00.json.gz','rt-trips/ff.json.gz']){
  let r;
  for(let attempt=0;attempt<3;attempt++){
    r=await fetch(base+file,{headers:{Origin:'https://hubufmg.web.app'},signal:AbortSignal.timeout(20000)});
    if(r.ok)break;
    await new Promise(resolve=>setTimeout(resolve,3000));
  }
  assert.ok(r.ok,'Remote '+file+' HTTP '+r.status);
  assert.ok(['*','https://hubufmg.web.app'].includes(r.headers.get('access-control-allow-origin')),'CORS '+file);
  const bytes=Buffer.from(await r.arrayBuffer()),local=await readFile(path.join(root,'catalog',file));
  assert.equal(hash(bytes),hash(local),'Remote snapshot mismatch '+file);
}
console.log('REMOTE_MUNICIPAL_SNAPSHOT_OK',pointer.commit,pointer.version);
