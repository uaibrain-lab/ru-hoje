import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import '../public/assets/municipal-directions.js';
const api=globalThis.HubMunicipalDirections;
const operational=JSON.parse(readFileSync(new URL('../public/data/operacao.json',import.meta.url),'utf8'));

// Rounds 11+ (GTFS 202612131932): out-and-back circuits checked against the official BHTRANS sub-line.
// Each fixture keeps the exact stop sequence, the two verified legs, the inversion stops and repeated stops.
const rounds=[11,12,13,14,15,16,17,18,19,20,21,22];
for(const round of rounds){
  const review=JSON.parse(readFileSync(new URL(`./fixtures/municipal-round${round}.json`,import.meta.url),'utf8'));
  test(`round ${round} circuits label only the verified legs`,()=>{
    const original=globalThis.HubAcademicCalendar;
    try{
      globalThis.HubAcademicCalendar={municipalDirectionRules:()=>operational.municipalDirectionRules};
      for(const {pattern:p,route:r,first,last,expected,repeated,turns} of review){
        const s={[p.stops[0]]:first,[p.stops.at(-1)]:last};
        const rule=operational.municipalDirectionRules.find(x=>x.patternId===p.id);
        assert.ok(rule,p.id);
        assert.equal(rule.routeCode,r.code,p.id);
        assert.deepEqual(rule.stopSequence,p.stops,p.id);
        assert.deepEqual(rule.segments,expected,p.id);
        assert.equal(operational.municipalDirectionRules.filter(x=>x.patternId===p.id).length,1,p.id+' single rule');
        for(const seg of expected)for(const id of p.stops.slice(p.stops.indexOf(seg.from),p.stops.indexOf(seg.through)+1)){
          if(p.stops.filter(x=>x===id).length===1)assert.equal(api.directionAtStop(p,r,s,id),seg.destination,p.id+' '+id);
        }
        for(const id of repeated)assert.equal(api.directionAtStop(p,r,s,id),null,p.id+' repeated '+id);
        for(const id of turns)assert.equal(api.directionAtStop(p,r,s,id),null,p.id+' turn '+id);
        assert.equal(api.directionAtStop(p,r,s,p.stops[0]),null,p.id+' terminal');
        const altered={...p,stops:[...p.stops.slice(0,1),'999999999',...p.stops.slice(2)]};
        assert.equal(api.directionAtStop(altered,r,s,expected[0].through),null,p.id+' changed sequence');
        assert.equal(api.directionAtStop({...p,id:'unreviewed'},r,s,expected[0].through),null,p.id+' unreviewed pattern');
      }
    }finally{if(original===undefined)delete globalThis.HubAcademicCalendar;else globalThis.HubAcademicCalendar=original;}
  });
}
