import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const html=readFileSync(new URL('../public/interno/index.html',import.meta.url),'utf8');
const section=(a,b)=>html.slice(html.indexOf(a),html.indexOf(b,html.indexOf(a)));
const carnival=section('function carnivalPeriod','let municipalPatternIndexSource');
const {carnivalPeriod,compareMunicipalPatterns,preferredMunicipalPattern}=new Function(carnival+';return {carnivalPeriod,compareMunicipalPatterns,preferredMunicipalPattern}')();
test('Carnival variations are last even if they have more scheduled trips',()=>{
  const usual={id:'regular',headsign:'Centro',tripCount:1};
  const carnival={id:'carnival',headsign:'Centro (Carnaval)',tripCount:9000};
  const patterns=[carnival,usual].sort(compareMunicipalPatterns);
  assert.deepEqual(patterns,[usual,carnival]);
  assert.equal(preferredMunicipalPattern(patterns,undefined,'20261213'),usual);
  assert.equal(preferredMunicipalPattern(patterns,undefined,'20270209'),carnival);
  assert.equal(preferredMunicipalPattern(patterns,'carnival','20261213'),carnival);
  assert.equal(preferredMunicipalPattern([carnival],undefined,'20261213'),undefined);
  assert.equal(preferredMunicipalPattern([usual],undefined,'20270209'),usual);
});
test('Carnival automatic selection is bounded to Saturday through Ash Wednesday',()=>{
  for(const [day,expected] of [['20260213',false],['20260214',true],['20260217',true],['20260218',true],['20260219',false],['20270205',false],['20270206',true],['20270209',true],['20270210',true],['20270211',false],['20261213',false]]){
    assert.equal(carnivalPeriod(day),expected,day);
  }
});
const listCode=section('function combinedLineRows(){','function linesList(){');
const stopsCode=section('function stopsList(){','function nearbyMunicipalLines(){');
const searchFixture=new Function('let lineQuery="5106",q="Campus",lineFilter="internal",cat="diasUteis",externalState="ready",externalMapInflight=null,externalRoutes=[{id:"1",code:"5106",name:"Centro"},{id:"2",code:"999",name:"Outra"}],externalStops={"1":["Campus principal",-19,-43],"2":["Outra",-19,-43]},D={paradas:[]},showAllInternalStops=false,userCoords=null,externalFav=[],fav=[],lineFav=[],collapsedSearchFamilies=new Set(),expandedInternalFamilies=new Set();const norm=s=>s.toLowerCase(),now=()=>0,isLive=()=>false,lines=()=>[],catBar=()=>"<select>Férias</select>",banner=()=>"<p>aviso</p>",esc=s=>String(s),starRow=row=>row,nearbyReference=()=>[-19,-43],hav=()=>0,fmD=()=>"0 m",nearbyMunicipalLines=()=>{throw Error("search should not depend on proximity")};'+listCode+stopsCode+';return {lines:combinedLineRows,stops:stopsList,setLine:q=>lineQuery=q,setPoint:term=>q=term}')();
test('line search returns matching rows only, even with a different browse filter',()=>{
  const result=searchFixture.lines();
  assert.match(result,/data-externo-code="5106"/);
  assert.doesNotMatch(result,/999|Internos|Municipais|Férias|aviso|nearby-hint|bus-line-group|internal-day/);
  searchFixture.setLine('no-such-line');
  assert.match(searchFixture.lines(),/Nenhuma linha encontrada/);
});
test('point search returns matching rows without section titles or holiday notices',()=>{
  const result=searchFixture.stops();
  assert.match(result,/Campus principal/);
  assert.doesNotMatch(result,/Outra|Internos|Municipais|Férias|aviso|nearby-hint|bus-line-group|internal-day/);
  searchFixture.setPoint('no-such-point');
  assert.match(searchFixture.stops(),/Nenhum ponto encontrado/);
});
