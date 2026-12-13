/* Labels derived from ordered GTFS stops, with conservative point-specific directions. */
(function directions(root){
  'use strict';
  const clean=s=>String(s||'').trim().replace(/\s+/g,' ');
  const norm=s=>clean(s).normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim();
  const same=(a,b)=>!!norm(a)&&norm(a)===norm(b);
  const station=s=>{const m=clean(s).match(/^Esta[cç][aã]o\s+(.+?)(?:\s*[-–]\s*Plataforma\b.*|\s+Plataforma\b.*|$)/i);return m?'Estação '+m[1].trim():''};
  const split=s=>clean(s).split(/\s*\/\s*/).filter(Boolean);
  const strip=s=>clean(s).replace(/\s*\([^()]*\)\s*$/,'').replace(/\s*[-–]\s*madrug[aã]o$/i,'').trim();
  function qualifier(raw,route){
    const m=clean(raw).match(/\(([^()]*)\)\s*$/);
    if(m){
      const q=m[1].trim(),parts=split(q),routeParts=split(route?.name);
      // Parentheses may repeat the line endpoints; keep actual special-service instructions.
      if(parts.length>1&&parts.every(p=>routeParts.some(r=>same(p,r))))return '';
      if(/^(?:estacao|estação)\/bairro\/(?:estacao|estação)$/i.test(q))return '';
      return q.replace(/\bManha\b/i,'manhã').replace(/\bTarde\b/i,'tarde');
    }
    return /\bmadrug[aã]o\b/i.test(raw)?'Madrugão':'';
  }
  const terminalDisplay=s=>/^Estação Ponto /i.test(s)?s.replace(/^Estação Ponto /i,'') : s;
  function describe(pattern,route,stops){
    const raw=clean(pattern?.headsign),base=strip(raw),ids=pattern?.stops||[];
    const first=stops?.[ids[0]]?.[0],last=stops?.[ids.at(-1)]?.[0];
    const origin=station(first),terminal=station(last);
    const circular=ids.length>1&&(String(ids[0])===String(ids.at(-1))||(origin&&terminal&&same(origin,terminal)));
    const q=qualifier(raw,route),parts=split(route?.name);
    let destination='',via='';
    if(circular){
      // Only remove the known anchor, not arbitrary slashes within a destination.
      const anchor=origin||terminal;
      const rawParts=split(base);
      const other=anchor?rawParts.filter(p=>!same(p,anchor)):[];
      const routeOther=anchor&&parts.some(p=>same(p,anchor))?parts.filter(p=>!same(p,anchor)):[];
      // A short-turn variant can differ from the full line; never assign the full line's destination to it.
      const shortTurn=/retorno|partida|expresso|direta/i.test(q+' '+base);
      if(other.length&&(!same(base,anchor)))via=other.map(part=>routeOther.find(r=>same(r,part))||part).join(' / ');
      else if(routeOther.length&&(!shortTurn||String(route?.code)==='51'))via=routeOther.join(' / ');
      else if(!anchor&&base)via=base;
      return {circular:true,destination:terminalDisplay(anchor||clean(last)),via,qualifier:q,raw};
    }
    if(terminal&&/^Estação Ponto /i.test(terminal)&&base&&!same(base,terminalDisplay(terminal)))destination=base+' · até '+terminalDisplay(terminal);
    else if(terminal)destination=terminalDisplay(terminal);
    else if(origin&&parts.some(p=>same(p,origin))&&(!base||same(base,origin)||split(base).some(p=>same(p,origin)))){
      const other=parts.filter(p=>!same(p,origin));
      destination=other.length?other.join(' / '):clean(last);
    }else destination=base||clean(last)||'';
    return {circular:false,destination,via:'',qualifier:q,raw};
  }
  // Audited 51 corridor boundaries: the shared downtown stop must never be assigned
  // to either direction by stop ID alone. Match both pattern ID and actual anchors.
  const boundaries={
    '1ae14649cb9ebe3ee05c':['14791785','14791783'],
    '7a33815830de10c80f83':['14791223','14790563']
  };
  // A circuit can contain a complete independent, non-circular journey of the
  // same route. Require exact stop IDs in the same order, anchored at one end
  // of the circuit, and a unique occurrence. Never infer by distance or midpoint.
  const segmentCache=new WeakMap();
  // Accept a shared final approach to a named integration terminal only if
  // the stop order is identical, the terminal is actually reached, and no
  // other visit to that terminal can make the occurrence ambiguous.
  function terminalApproach(ids,seq,stops,candidate,d){
    const endId=String(seq.at(-1)),terminal=station(stops?.[endId]?.[0]);
    if(!terminal||/^Estação Ponto /i.test(terminal)||!same(d.destination,terminal)||!same(strip(candidate.headsign),terminal))return null;
    const visits=ids.map((id,i)=>String(id)===endId?i:-1).filter(i=>i>=0);
    const closes=visits.length===2&&visits[0]===0&&visits[1]===ids.length-1;
    if(visits.length!==1&&!closes)return null;
    const end=visits.at(-1);let length=0;
    while(end-length>=0&&seq.length-1-length>=0&&String(ids[end-length])===String(seq[seq.length-1-length]))length++;
    if(length<5||length===seq.length)return null;
    const start=end-length+1;
    // The matching suffix must be unique within the circuit and the source.
    const suffix=seq.slice(-length).map(String);
    const occurrences=xs=>xs.reduce((n,_,i)=>n+(i+suffix.length<=xs.length&&suffix.every((id,j)=>id===String(xs[i+j]))?1:0),0);
    if(occurrences(ids)!==1||occurrences(seq)!==1)return null;
    return {start,end,destination:terminal,sourcePattern:String(candidate.id),evidence:'terminal-approach'};
  }
  function verifiedSegments(pattern,route,stops,siblings){
    if(!pattern||!Array.isArray(siblings)||!siblings.length)return [];
    const cached=segmentCache.get(pattern);
    if(cached&&cached.route===route&&cached.stops===stops&&cached.siblings===siblings)return cached.segments;
    const ids=pattern.stops||[],segments=[];
    if(describe(pattern,route,stops).circular){
      for(const candidate of siblings){
        if(candidate===pattern||String(candidate.route)!==String(pattern.route)||String(candidate.route)!==String(route?.id))continue;
        const seq=candidate.stops||[],d=describe(candidate,route,stops);
        if(d.circular||!d.destination||seq.length<3)continue;
        const approach=terminalApproach(ids,seq,stops,candidate,d);
        if(approach)segments.push(approach);
        if(seq.length>=ids.length)continue;
        const hits=[];
        for(let i=0;i<=ids.length-seq.length;i++){
          if(seq.every((id,j)=>String(id)===String(ids[i+j])))hits.push(i);
        }
        if(hits.length!==1)continue;
        const start=hits[0],end=start+seq.length-1;
        if(start!==0&&end!==ids.length-1)continue;
        // A terminal stop is strong evidence. For a neighborhood endpoint,
        // require a non-ambiguous headsign matching the published line name.
        const terminal=station(stops?.[seq.at(-1)]?.[0]);
        const origin=station(stops?.[seq[0]]?.[0]);
        const base=strip(candidate.headsign);
        const canonical=split(route?.name).map(part=>norm(part).replace(/\s+via\s+.*$/,''));
        const destination=norm(d.destination);
        const named=canonical.some(part=>part===destination||part.startsWith(destination+' ')||destination.startsWith(part+' '));
        const explicit=!!base&&!base.includes('/')&&same(base,d.destination);
        if(!terminal&&!(origin&&named&&explicit))continue;
        segments.push({start,end,destination:d.destination,sourcePattern:String(candidate.id),evidence:'complete-journey'});
      }
    }
    segmentCache.set(pattern,{route,stops,siblings,segments});
    return segments;
  }
  function segmentDirection(pattern,route,stops,stopId,siblings){
    const ids=pattern.stops||[];
    const positions=ids.map((id,i)=>String(id)===String(stopId)?i:-1).filter(i=>i>=0);
    if(positions.length!==1)return null;
    const i=positions[0];
    const matches=verifiedSegments(pattern,route,stops,siblings).filter(s=>i>=s.start&&i<s.end);
    if(!matches.length||!matches.every(s=>same(s.destination,matches[0].destination)))return null;
    return matches[0].destination;
  }
  function directionAtStop(pattern,route,stops,stopId,siblings=[]){
    const d=describe(pattern,route,stops),ids=pattern?.stops||[];
    if(!ids.some(id=>String(id)===String(stopId)))return null;
    if(!d.circular)return d.destination||null;
    const segment=segmentDirection(pattern,route,stops,stopId,siblings);
    if(segment)return segment;
    if(String(route?.code)!=='51'||!same(d.destination,'Estação Pampulha'))return null;
    const rule=boundaries[String(pattern.id)];
    if(!rule)return null;
    const [out,back]=rule.map(id=>ids.indexOf(id));
    if(out<1||back<=out||back>=ids.length-1||ids[0]!==ids.at(-1))return null;
    const occurrences=ids.map((id,i)=>String(id)===String(stopId)?i:-1).filter(i=>i>=0);
    if(occurrences.length!==1)return null;
    const i=occurrences[0];
    if(i>0&&i<=out)return 'Centro / Hospitais';
    if(i>=back&&i<ids.length-1)return 'Estação Pampulha';
    return null;
  }
  function label(pattern,route,stops,stopId,siblings=[]){
    const d=describe(pattern,route,stops);
    const direction=stopId==null?null:directionAtStop(pattern,route,stops,stopId,siblings);
    let title;
    if(direction)title=direction;
    else if(d.circular)title=d.via?'Via '+d.via+' · circular':'Circular'+(station(d.destination)?' · '+d.destination:'');
    else title=d.destination||'Destino não informado';
    if(d.qualifier&&!norm(title).includes(norm(d.qualifier)))title+=' · '+d.qualifier;
    return title;
  }
  function labels(patterns,route,stops,stopId,siblings=patterns){
    const base=patterns.map(p=>label(p,route,stops,stopId,siblings)),counts=new Map(),seen=new Map();
    for(const s of base)counts.set(norm(s),(counts.get(norm(s))||0)+1);
    return base.map((s,i)=>{const k=norm(s),n=(seen.get(k)||0)+1;seen.set(k,n);
      if(counts.get(k)===1)return s;
      const length=patterns[i].stops?.length||0;
      const sameLength=patterns.filter((p,j)=>norm(base[j])===k&&(p.stops?.length||0)===length).length;
      return s+' · '+length+' paradas'+(sameLength>1?' · opção '+n:'');
    });
  }
  function consensusAtStop(patterns,route,stops,stopId,siblings=patterns){
    if(!patterns.length)return null;
    const dirs=patterns.map(p=>directionAtStop(p,route,stops,stopId,siblings));
    if(dirs.every(d=>d&&same(d,dirs[0])))return dirs[0];
    return null;
  }
  root.HubMunicipalDirections=Object.freeze({label,labels,describe,directionAtStop,consensusAtStop,verifiedSegments});
})(globalThis);
