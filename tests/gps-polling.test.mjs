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

test('duplicate GPS samples select newest valid fix, independent of order',()=>{
  const source=html.slice(html.indexOf('function newestGpsSamples'),html.indexOf('function refreshGpsAges'));
  const {newestGpsSamples,gpsFixRegresses}=new Function(source+';return {newestGpsSamples,gpsFixRegresses}')();
  const older={key:'101|a',fix:100,lat:-19.8};
  const newer={key:'101|a',fix:200,lat:-19.9};
  const other={key:'101|b',fix:150,lat:-19.7};
  for(const input of [[older,newer,other],[newer,older,other],[null,newer,other,older]]){
    const result=newestGpsSamples(input,x=>x);
    assert.equal(result.size,2);
    assert.equal(result.get('101|a'),newer);
    assert.equal(result.get('101|b'),other);
  }
  assert.equal(gpsFixRegresses(newer,older),true);
  assert.equal(gpsFixRegresses(newer,newer),true);
  assert.equal(gpsFixRegresses(older,newer),false);
  assert.equal(gpsFixRegresses(null,newer),false);
});
