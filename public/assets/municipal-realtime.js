/**
 * ETA derived from PBH/SUMOB official GTFS-RT delay + EXACT static GTFS trip.
 * Never derive ETA from straight-line GPS distance or an unrelated line timetable.
 * A 256-way, per-stop compressed index is downloaded only on point selection.
 */
import {shardForStop,serviceActive} from './municipal-schedules.js';

const ROOT='/externo/catalog/';
const catalogFetch=(url,options)=>globalThis.HubMunicipalCatalog?.fetch(url,options)??fetch(url,options);
// Static GTFS shards never change within a catalog version. Cache only the
// rows for selected stops (not entire 256 buckets) to save mobile memory.
const stopRowsCache=new Map();
const MAX_CACHED_STOPS=12;
const serviceDay=date=>String(date).slice(0,4)+'-'+String(date).slice(4,6)+'-'+String(date).slice(6,8);
const dateOK=value=>{
  const text=String(value);
  if(!/^\d{8}$/.test(text))return false;
  const date=new Date(text.slice(0,4)+'-'+text.slice(4,6)+'-'+text.slice(6)+'T12:00:00Z');
  return !Number.isNaN(date.valueOf())&&date.toISOString().slice(0,10).replaceAll('-','')===text;
};
const startTimeSeconds=text=>{
  const m=String(text||'').match(/^(\d{1,3}):([0-5]\d):([0-5]\d)$/);
  if(!m)return null;
  const s=Number(m[1])*3600+Number(m[2])*60+Number(m[3]);
  return s<48*3600?s:null;
};
/**
 * SUMOB route_id is the public route short name, while the official
 * GTFS stop timetable uses numeric route_id. Only a UNIQUE alias can
 * be normalized; duplicates and unrelated municipal routes fail closed.
 */
export function normalizeTripDelayRoutes(updates,catalogRoutes,servingRouteIds){
  if(!Array.isArray(updates)||updates.length>250||
     !Array.isArray(catalogRoutes)||!servingRouteIds)return [];
  const allowed=new Set([...servingRouteIds].map(String));
  const aliases=new Map();
  for(const r of catalogRoutes){
    const id=String(r?.id||''),code=String(r?.code||'').trim();
    if(!allowed.has(id)||!/^[A-Za-z0-9_.:-]{1,70}$/.test(id)||
       !/^[A-Za-z0-9_.:-]{1,70}$/.test(code))continue;
    for(const alias of [id,code]){
      if(aliases.has(alias)&&aliases.get(alias)!==id)aliases.set(alias,null);
      else if(!aliases.has(alias))aliases.set(alias,id);
    }
  }
  return updates.flatMap(update=>{
    const id=aliases.get(String(update?.routeId||''));
    if(!id)return [];
    return [{...update,routeId:id}];
  });
}

export function projectOfficialDelays(relativeUpdates,rows,{stopId,calendar,now=Date.now()}={}){
  if(!Array.isArray(relativeUpdates)||!Array.isArray(rows)||
     !/^[0-9]{1,20}$/.test(String(stopId||''))||!calendar||
     !Number.isFinite(now))return [];
  // A TripUpdate may contain delays for multiple stops, including future
  // stops. Choose the latest stop at or before EACH selected stop, not
  // the latest stop of the trip globally (which can be downstream).
  const byTrip=new Map();
  for(const u of relativeUpdates.slice(0,250)){
    if(!u||!dateOK(u.startDate)||
       !/^[A-Za-z0-9_.:-]{1,90}$/.test(String(u.tripId||''))||
       !/^[A-Za-z0-9_.:-]{1,70}$/.test(String(u.routeId||''))||
       !Number.isSafeInteger(u.observedStopSequence)||u.observedStopSequence<0||
       !/^[0-9]{1,20}$/.test(String(u.observedStopId||'')))
       continue;
    const marker=u.kind==='NO_DATA'||u.kind==='SKIPPED';
    if((u.kind!==undefined&&u.kind!=='DELAY'&&!marker)||
       (!marker&&(!Number.isSafeInteger(u.delaySeconds)||
         Math.abs(u.delaySeconds)>7200)))continue;
    const stamp=Date.parse(String(u.lastFeedUpdateAt||''));
    if(!Number.isFinite(stamp)||stamp<now-120000||stamp>now+60000)continue;
    const start=startTimeSeconds(u.startTime);
    if(start===null)continue;
    const key=u.tripId+'|'+u.routeId+'|'+start;
    if(!byTrip.has(key))byTrip.set(key,[]);
    byTrip.get(key).push(u);
  }
  const found=[],seen=new Set();
  for(const row of rows){
    if(!Array.isArray(row)||row.length!==6)continue;
    const [tid,rid,service,sequence,scheduled,start]=row;
    if(!Number.isSafeInteger(sequence)||sequence<0||
       !Number.isSafeInteger(scheduled)||scheduled<0||scheduled>=48*3600||
       !Number.isSafeInteger(start)||start<0||start>=48*3600)continue;
    const candidates=byTrip.get(String(tid)+'|'+String(rid)+'|'+start);
    if(!candidates)continue;
    // Preserve distinct service days, including 24:xx departures after midnight.
    const bestByDate=new Map(),skippedDates=new Set();
    for(const u of candidates){
      if(sequence<u.observedStopSequence)continue;
      if(u.kind==='SKIPPED'){
        if(sequence===u.observedStopSequence&&
           String(u.observedStopId)===String(stopId))
           skippedDates.add(u.startDate);
        // A skipped stop does NOT block propagation beyond that stop.
        continue;
      }
      if(sequence===u.observedStopSequence&&
         String(u.observedStopId)!==String(stopId))continue;
      const state=bestByDate.get(u.startDate);
      if(!state||u.observedStopSequence>state.u.observedStopSequence)
        bestByDate.set(u.startDate,{u,conflict:false});
      else if(u.observedStopSequence===state.u.observedStopSequence&&
        (u.delaySeconds!==state.u.delaySeconds||u.kind!==state.u.kind||
         u.observedStopId!==state.u.observedStopId))
        state.conflict=true; // contradictory official records: no ETA
    }
    for(const [date,{u,conflict}] of bestByDate){
      // NO_DATA terminates propagation until a subsequent time/delay
      // update; SKIPPED means the selected stop will not be served.
      if(conflict||u.kind==='NO_DATA'||skippedDates.has(date))continue;
      const day=serviceDay(date);
      if(!serviceActive(service,day,calendar))continue;
      const serviceMidnight=Date.parse(day+'T00:00:00-03:00');
      if(!Number.isFinite(serviceMidnight))continue;
      const at=serviceMidnight+(scheduled+u.delaySeconds)*1000;
      if(at<now-30000||at>now+2*3600000)continue;
      const key=u.tripId+'|'+date+'|'+sequence;
      if(seen.has(key))continue;
      seen.add(key);
      found.push({tripId:u.tripId,routeId:String(rid),stopId:String(stopId),
        stopSequence:sequence,at,delaySeconds:u.delaySeconds,
        source:'SUMOB_GTFS_RT_DELAY_JOIN',
        lastFeedUpdateAt:u.lastFeedUpdateAt});
    }
  }
  found.sort((a,b)=>a.at-b.at||a.routeId.localeCompare(b.routeId));
  return found.slice(0,24);
}
async function loadJSON(url,fetchFn){
  const response=await fetchFn(url,{cache:'force-cache'});
  if(!response.ok)throw Error('TRIP_INDEX_HTTP_'+response.status);
  return response.json();
}
async function loadTripRowsForStop(stopId,fetchFn){
  if(!/^[0-9]{1,20}$/.test(String(stopId)))throw Error('TRIP_INDEX_BAD_INPUT');
  const [manifest,index,calendar]=await Promise.all([
    loadJSON(ROOT+'manifest.json',fetchFn),
    loadJSON(ROOT+'rt-trips/index.json',fetchFn),
    loadJSON(ROOT+'arrivals/calendar.json',fetchFn)
  ]);
  if(index.schema!==1||index.buckets!==256||
     index.version!==manifest.gtfsVersion||index.validThrough!==manifest.feedEndDate||
     !calendar.services||!calendar.exceptions)throw Error('TRIP_INDEX_VERSION_MISMATCH');
  const filename=shardForStop(stopId)+'.json.gz';
  const size=index.sizes?.[filename];
  if(!Number.isSafeInteger(size)||size<10||size>4000000)
    throw Error('TRIP_INDEX_BAD_SHARD');
  // Only the default network fetch uses the in-memory cache. Explicit
  // fetchFn injection (QA or a new backend) always revalidates every file.
  const key=index.version+'|'+String(stopId);
  const useCache=fetchFn===catalogFetch;
  let cached=useCache?stopRowsCache.get(key):null;
  if(cached&&cached.size!==size){
    stopRowsCache.delete(key);
    cached=null;
  }
  let rows=cached?.rows;
  if(!rows){
    const response=await fetchFn(ROOT+'rt-trips/'+filename+
      '?v='+encodeURIComponent(index.version),{cache:'force-cache'});
    if(!response.ok)throw Error('TRIP_INDEX_SHARD_HTTP_'+response.status);
    const bytes=new Uint8Array(await response.arrayBuffer());
    if(bytes.byteLength!==size)throw Error('TRIP_INDEX_CORRUPT_SHARD');
    if(bytes[0]!==31||bytes[1]!==139||typeof DecompressionStream==='undefined')
      throw Error('TRIP_INDEX_COMPRESSION_UNSUPPORTED');
    const stream=new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));
    const decoded=JSON.parse(await new Response(stream).text());
    if(!decoded||typeof decoded!=='object'||Array.isArray(decoded))
      throw Error('TRIP_INDEX_BAD_FORMAT');
    rows=decoded[String(stopId)]||[];
    if(!Array.isArray(rows)||rows.length>8000)throw Error('TRIP_INDEX_BAD_ROWS');
    if(useCache){
      // Refresh LRU order and cap memory; no vehicle/GPS data is retained.
      stopRowsCache.delete(key);
      stopRowsCache.set(key,{size,rows});
      while(stopRowsCache.size>MAX_CACHED_STOPS)
        stopRowsCache.delete(stopRowsCache.keys().next().value);
    }
  }else if(useCache){
    stopRowsCache.delete(key);
    stopRowsCache.set(key,cached);
  }
  return {rows,calendar};
}
export async function tripDelaysForStop(stopId,updates,{fetchFn=catalogFetch,now=Date.now()}={}){
  if(!/^[0-9]{1,20}$/.test(String(stopId))||!Array.isArray(updates)||
     updates.length>250)throw Error('TRIP_INDEX_BAD_INPUT');
  if(!updates.length)return [];
  const {rows,calendar}=await loadTripRowsForStop(stopId,fetchFn);
  return projectOfficialDelays(updates,rows,{stopId,calendar,now});
}
// Um veículo da mesma linha pode estar em outro sentido ou já ter passado.
// O ponto só recebe marcadores de viagens que constam no seu índice oficial.
export function filterVehiclesForStop(records,rows,catalogRoutes,calendar){
  if(!Array.isArray(records)||!Array.isArray(rows)||!Array.isArray(catalogRoutes)||!calendar)return [];
  const aliases=new Map();
  for(const r of catalogRoutes){
    const id=String(r?.id||''),code=String(r?.code||'');
    if(!id||!code)continue;
    for(const alias of [id,code]){
      if(aliases.has(alias)&&aliases.get(alias)!==id)aliases.set(alias,null);
      else aliases.set(alias,id);
    }
  }
  const byTrip=new Map();
  for(const row of rows){
    if(!Array.isArray(row)||row.length!==6||!Number.isSafeInteger(row[3]))continue;
    const key=String(row[0])+'|'+String(row[1]);
    if(!byTrip.has(key))byTrip.set(key,[]);
    byTrip.get(key).push(row);
  }
  return records.filter(v=>{
    const routeId=aliases.get(String(v?.routeId||''));
    const tripId=String(v?.tripId||'');
    if(!routeId||!tripId)return false;
    const matches=byTrip.get(tripId+'|'+routeId)||[];
    return matches.some(([, ,service,sequence,,start])=>{
      if(v.currentStopSequence!==undefined&&(!Number.isSafeInteger(v.currentStopSequence)||v.currentStopSequence<0||v.currentStopSequence>sequence))return false;
      if(v.startDate!==undefined&&(!dateOK(v.startDate)||!serviceActive(service,serviceDay(v.startDate),calendar)))return false;
      if(v.startTime!==undefined&&startTimeSeconds(v.startTime)!==start)return false;
      return true;
    });
  });
}
export async function vehiclePositionsForStop(stopId,records,catalogRoutes,{fetchFn=catalogFetch}={}){
  if(!Array.isArray(records)||!records.length)return [];
  const {rows,calendar}=await loadTripRowsForStop(stopId,fetchFn);
  return filterVehiclesForStop(records,rows,catalogRoutes,calendar);
}
