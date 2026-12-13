/* GTFS trip_headsign is not necessarily a destination: verify ordered endpoints.
 * Circular patterns remain circular; never invent outbound/return directions.
 */
(function(root){
  'use strict';
  const clean=s=>String(s||'').trim().replace(/\s+/g,' ');
  const norm=s=>clean(s).normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim();
  const station=s=>{const m=clean(s).match(/^Esta[cç][aã]o\s+(.+?)(?:\s*[-–]\s*Plataforma\b.*|\s+Plataforma\b.*|$)/i);return m?'Estação '+m[1].trim():''};
  const split=s=>clean(s).split(/\s*\/\s*/).filter(Boolean);
  const same=(a,b)=>!!norm(a)&&norm(a)===norm(b);
  const qualifier=s=>{
    const m=clean(s).match(/\(([^()]*)\)\s*$/);
    if(m&&!m[1].includes('/'))return m[1].replace(/\bManha\b/i,'manhã');
    if(/\bmadrug[aã]o\b/i.test(s))return 'Madrugão';
    return '';
  };
  const strip=s=>clean(s).replace(/\s*\([^()]*\)\s*$/,'').replace(/\s*[-–]\s*madrug[aã]o$/i,'').trim();
  function label(pattern,route,stops){
    const raw=clean(pattern?.headsign),base=strip(raw),ids=pattern?.stops||[];
    const first=stops?.[ids[0]]?.[0],last=stops?.[ids.at(-1)]?.[0];
    const origin=station(first),destination=station(last),parts=split(route?.name);
    const circular=ids.length>1&&(String(ids[0])===String(ids.at(-1))||(origin&&destination&&same(origin,destination)));
    const q=qualifier(raw);
    const withQualifier=s=>s+(q&&!norm(s).includes(norm(q))?' · '+q:'');
    if(circular){
      const anchor=origin||destination;
      const remaining=anchor&&parts.some(p=>same(p,anchor))?parts.filter(p=>!same(p,anchor)):[];
      if(remaining.length)return withQualifier(remaining.join(' / ')+' · circular');
      // A different headsign can describe an intermediate area, not the final destination.
      return withQualifier((base&&!same(base,anchor)?base+' · ':'')+'Circular'+(anchor?' · '+anchor:''));
    }
    if(destination)return withQualifier(destination);
    if(origin&&parts.some(p=>same(p,origin))){
      const remaining=parts.filter(p=>!same(p,origin));
      if(remaining.length&&(same(base,origin)||split(base).some(p=>same(p,origin))||!base))return withQualifier(remaining.join(' / '));
    }
    // Do not infer a neighborhood from a street name alone.
    return withQualifier(base||clean(last)||'Percurso');
  }
  function labels(patterns,route,stops){
    const base=patterns.map(p=>label(p,route,stops)),counts=new Map(),seen=new Map();
    for(const s of base)counts.set(norm(s),(counts.get(norm(s))||0)+1);
    return base.map(s=>{const k=norm(s),i=(seen.get(k)||0)+1;seen.set(k,i);return counts.get(k)>1?s+' · opção '+i:s});
  }
  root.HubMunicipalDirections=Object.freeze({label,labels});
})(globalThis);
