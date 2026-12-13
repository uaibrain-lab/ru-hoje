/* One immutable GTFS snapshot per page. Never mix local and remote shards. */
(function(root){
  'use strict';
  const LOCAL='/externo/catalog/';
  const REQUIRED=['manifest.json','routes.json','stops.json','patterns.json','arrivals/index.json','arrivals/calendar.json','rt-trips/index.json'];
  const validPointer=p=>p&&typeof p.commit==='string'&&/^[a-f0-9]{40}$/.test(p.commit)&&typeof p.version==='string'&&/^[0-9]{8,20}$/.test(p.version);
  const day=()=>root.HubAcademicCalendar.localDate().iso.replaceAll('-','');
  function validate(p,values,today){
    const [m,r,s,patterns,a,calendar,t]=values;
    if(!m||m.gtfsVersion!==p.version||!/^\d{8}$/.test(m.feedStartDate)||!/^\d{8}$/.test(m.feedEndDate)||today<m.feedStartDate||today>m.feedEndDate)return false;
    if(!Array.isArray(r)||r.length!==m.routes||!r.length||!s||Array.isArray(s)||Object.keys(s).length!==m.stops||!Array.isArray(patterns)||patterns.length!==m.uniqueStopPatterns)return false;
    const routeIds=new Set(r.map(x=>String(x?.id)));
    if(routeIds.size!==r.length||!r.every(x=>x&&typeof x.code==='string'&&typeof x.name==='string'))return false;
    if(!Object.values(s).every(v=>Array.isArray(v)&&typeof v[0]==='string'&&Number.isFinite(v[1])&&Math.abs(v[1])<=90&&Number.isFinite(v[2])&&Math.abs(v[2])<=180))return false;
    if(!patterns.every(v=>v&&routeIds.has(String(v.route))&&typeof v.id==='string'&&Array.isArray(v.stops)&&v.stops.length&&v.stops.every(id=>Object.hasOwn(s,String(id)))))return false;
    return [a,t].every(i=>i&&i.schema===1&&i.buckets===256&&i.version===p.version&&i.validThrough===m.feedEndDate)&&calendar&&calendar.services&&calendar.exceptions&&t.sizes&&Object.keys(t.sizes).length===256;
  }
  let base=LOCAL,pending=null,prepared=false,core=new Map();
  const CACHE='hub-gtfs-immutable-v1';
  async function immutableFetch(url,options,fetchFn){
    let cache;try{cache=await root.caches?.open(CACHE);const hit=await cache?.match(url);if(hit)return hit}catch{}
    const response=await fetchFn(url,options);
    if(response.ok&&cache)try{await cache.put(url,response.clone())}catch{}
    return response;
  }
  async function prepare({fetchFn=root.fetch?.bind(root),pointer,today}={}){
    if(prepared)return base;
    if(pending)return pending;
    pending=(async()=>{
      try{
        if(pointer===undefined){
          if(root.location?.protocol==='https:')await root.HubAcademicCalendar.refresh();
          pointer=root.HubAcademicCalendar?.snapshot().municipalCatalog;
        }
        if(!validPointer(pointer)||!fetchFn)return base;
        const candidate='https://raw.githubusercontent.com/uaibrain-lab/onibusexternobh/'+pointer.commit+'/catalog/';
        const raw=await Promise.all(REQUIRED.map(async path=>{
          const response=await immutableFetch(candidate+path,{cache:'force-cache',credentials:'omit',redirect:'error',signal:AbortSignal.timeout(12000)},fetchFn);
          if(!response.ok)throw Error('GTFS_REMOTE_HTTP');const body=await response.text();
          if(body.length>20*1024*1024)throw Error('GTFS_REMOTE_SIZE');return body;
        }));
        if(!validate(pointer,raw.map(JSON.parse),today??day()))return base;
        core=new Map(REQUIRED.map((path,i)=>[path,raw[i]]));base=candidate;
      }catch{}finally{prepared=true;}
      return base;
    })();
    try{return await pending}finally{pending=null}
  }
  async function catalogFetch(url,options={}){
    const value=String(url);
    if(!value.startsWith(LOCAL))return root.fetch(url,options);
    await prepare();
    const path=value.slice(LOCAL.length);
    if(base===LOCAL)return root.fetch(url,options);
    const name=path.split('?')[0];
    if(core.has(name))return new Response(core.get(name),{headers:{'Content-Type':'application/json'}});
    if(!/^(?:shapes\.json|(?:arrivals|rt-trips)\/[a-f0-9]{2}\.json\.gz)$/.test(name))throw Error('GTFS_REMOTE_PATH');
    return immutableFetch(base+name,{...options,cache:'force-cache',credentials:'omit',redirect:'error'},root.fetch.bind(root));
  }
  root.HubMunicipalCatalog=Object.freeze({prepare,fetch:catalogFetch,validate,source:()=>base});
})(globalThis);
