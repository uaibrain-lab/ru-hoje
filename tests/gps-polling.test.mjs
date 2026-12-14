import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const html=readFileSync(new URL('../public/interno/index.html',import.meta.url),'utf8');
const code=html.match(/const GPS_GENERAL_INTERVAL_MS=[\s\S]*?function gpsPollDue\(now=Date\.now\(\)\)\{[\s\S]*?\n\}/)?.[0];
assert.ok(code,'GPS scheduling helpers must be present');
function setup(){
  return new Function('let gpsLast=0,gpsBusy=false,line=null,point=null;const activeMunicipalCode=()=>line,municipalPointId=()=>point;'+code+';return {due:gpsPollDue,interval:gpsPollingInterval,set:(last,busy,active,stop,retry)=>{gpsLast=last;gpsBusy=busy;line=active;point=stop;gpsRetryAfter=retry}}')();
}
test('GPS overview polls at 45 s, focused lines and stops at 30 s',()=>{
  const a=setup();
  for(const [line,stop,interval] of [[null,null,45000],['101',null,30000],[null,'123',30000]]){
    a.set(1000,false,line,stop,0);
    assert.equal(a.interval(),interval);
    assert.equal(a.due(1000+interval-1),false);
    assert.equal(a.due(1000+interval),true);
  }
});
test('GPS blocks overlapping requests and respects backoff even after tab reset',()=>{
  const a=setup();
  a.set(0,true,'101',null,0);assert.equal(a.due(50000),false);
  a.set(0,false,'101',null,120000);assert.equal(a.due(119999),false);
  assert.equal(a.due(120000),true);
  a.set(0,false,null,null,0);assert.equal(a.due(50000),true);
});
