/* Dados públicos, nunca código remoto. Fallback imutável da versão instalada. */
(function(root){
  'use strict';
  const FALLBACK={"schemaVersion":1,"sources":{"academic":"https://www.ufmg.br/a-universidade/calendario-escolar/","transport":"https://www.ufmg.br/transporte/","ru":"https://fump.ufmg.br/noticia/restaurantes-universitarios-terao-funcionamento-alterado-durante-as-ferias-escolares-da-ufmg/","ruCorrection":"https://vet.ufmg.br/fique-de-olho-avisos/recesso-administrativo-da-ufmg-dia-07-12/"},"breaks":[{"start":"2026-12-06","end":"2027-02-28","resume":"2027-03-01"},{"start":"2027-07-04","end":"2027-08-01","resume":"2027-08-02"},{"start":"2027-12-04","end":"2027-12-31","resume":null}],"regularHours":{"setorial-i":{"weekdays":{"cafe":["06:40","08:15"],"almoco":["10:30","14:00"],"jantar":null},"saturday":{"cafe":null,"almoco":["11:00","13:00"],"jantar":null}},"setorial-ii":{"weekdays":{"cafe":null,"almoco":["10:30","14:00"],"jantar":["17:10","19:30"]},"saturday":{"cafe":null,"almoco":null,"jantar":null}},"saude":{"weekdays":{"cafe":["07:00","08:00"],"almoco":["10:30","14:00"],"jantar":["17:30","19:30"]},"saturday":{"cafe":null,"almoco":["11:30","13:00"],"jantar":null}},"direito":{"weekdays":{"cafe":["07:00","08:00"],"almoco":["11:00","14:00"],"jantar":["17:30","19:30"]},"saturday":{"cafe":null,"almoco":null,"jantar":null}},"ica":{"weekdays":{"cafe":["06:45","08:00"],"almoco":["11:00","13:30"],"jantar":["17:30","19:30"]},"saturday":{"cafe":null,"almoco":["11:15","13:00"],"jantar":null}}},"ruPeriods":[{"start":"2026-12-07","end":"2027-02-28","resume":"2027-03-01","label":"Férias","units":{"setorial-i":{"weekdays":{"cafe":null,"almoco":null,"jantar":null},"saturday":{"cafe":null,"almoco":null,"jantar":null},"note":"Fechado durante as férias"},"direito":{"weekdays":{"cafe":null,"almoco":null,"jantar":null},"saturday":{"cafe":null,"almoco":null,"jantar":null},"note":"Fechado durante as férias"},"setorial-ii":{"weekdays":{"cafe":["07:00","08:00"],"almoco":["11:00","13:00"],"jantar":["17:00","19:00"]},"saturday":{"cafe":null,"almoco":null,"jantar":null},"note":"Somente primeiro andar"},"saude":{"weekdays":{"cafe":["07:00","08:00"],"almoco":["11:00","13:00"],"jantar":["17:00","19:00"]},"saturday":{"cafe":null,"almoco":null,"jantar":null},"note":""},"ica":{"weekdays":{"cafe":null,"almoco":["11:00","13:00"],"jantar":null},"saturday":{"cafe":null,"almoco":null,"jantar":null},"note":""}}}],"ruOverrides":[{"date":"2026-12-07","units":{"setorial-ii":{"cafe":null,"almoco":null,"jantar":null},"saude":{"cafe":null,"almoco":null,"jantar":null}}},{"date":"2026-12-08","units":{"setorial-ii":{"cafe":null,"almoco":null,"jantar":null},"saude":{"cafe":null,"almoco":null,"jantar":null}}},{"date":"2026-12-24","units":{"setorial-i":{"cafe":null,"almoco":null,"jantar":null},"setorial-ii":{"cafe":null,"almoco":null,"jantar":null},"saude":{"cafe":null,"almoco":null,"jantar":null},"direito":{"cafe":null,"almoco":null,"jantar":null},"ica":{"cafe":null,"almoco":null,"jantar":null}}},{"date":"2026-12-25","units":{"setorial-i":{"cafe":null,"almoco":null,"jantar":null},"setorial-ii":{"cafe":null,"almoco":null,"jantar":null},"saude":{"cafe":null,"almoco":null,"jantar":null},"direito":{"cafe":null,"almoco":null,"jantar":null},"ica":{"cafe":null,"almoco":null,"jantar":null}}},{"date":"2026-12-31","units":{"setorial-i":{"cafe":null,"almoco":null,"jantar":null},"setorial-ii":{"cafe":null,"almoco":null,"jantar":null},"saude":{"cafe":null,"almoco":null,"jantar":null},"direito":{"cafe":null,"almoco":null,"jantar":null},"ica":{"cafe":null,"almoco":null,"jantar":null}}},{"date":"2027-01-01","units":{"setorial-i":{"cafe":null,"almoco":null,"jantar":null},"setorial-ii":{"cafe":null,"almoco":null,"jantar":null},"saude":{"cafe":null,"almoco":null,"jantar":null},"direito":{"cafe":null,"almoco":null,"jantar":null},"ica":{"cafe":null,"almoco":null,"jantar":null}}}],"transportOverrides":[],"transportDepartures":{}};
  const URL='https://raw.githubusercontent.com/uaibrain-lab/ru-hoje/main/public/data/operacao.json';
  const KEY='hub:operacao:v1',TTL=300000,MAX=1048576;
  const IDS=['setorial-i','setorial-ii','saude','direito','ica'],MEALS=['cafe','almoco','jantar'];
  const CATS=['diasUteis','sabado','feriasRecessos'];
  const obj=x=>x!==null&&typeof x==='object'&&!Array.isArray(x);
  const exact=(x,keys)=>obj(x)&&Object.keys(x).length===keys.length&&keys.every(k=>Object.hasOwn(x,k));
  const iso=x=>typeof x==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(x)&&Number.isFinite(Date.parse(x+'T12:00:00Z'))&&new Date(x+'T12:00:00Z').toISOString().slice(0,10)===x;
  const clock=x=>typeof x==='string'&&/^([01]\d|2[0-3]):[0-5]\d$/.test(x);
  const period=x=>obj(x)&&iso(x.start)&&iso(x.end)&&x.start<=x.end&&(x.resume===null||(iso(x.resume)&&x.resume>x.end));
  const ordered=xs=>Array.isArray(xs)&&xs.length<=100&&xs.every((x,i)=>period(x)&&(!i||xs[i-1].end<x.start));
  const meals=x=>exact(x,MEALS)&&MEALS.every(k=>x[k]===null||(Array.isArray(x[k])&&x[k].length===2&&x[k].every(clock)&&x[k][0]<x[k][1]));
  const weekly=x=>obj(x)&&meals(x.weekdays)&&meals(x.saturday);
  const url=x=>typeof x==='string'&&x.length<=500&&/^https:\/\/([a-z0-9-]+\.)*ufmg\.br\//i.test(x);
  const unique=(xs,key)=>new Set(xs.map(x=>x[key])).size===xs.length;
  const text=(x,max=200)=>typeof x==='string'&&x.length<=max&&!/[<>\x00-\x1f]/.test(x);
  const routeId=x=>typeof x==='string'&&/^[A-Za-z][A-Za-z0-9_-]{0,29}$/.test(x)&&!['constructor','prototype'].includes(x);
  const coords=x=>Array.isArray(x)&&x.length===2&&x.every(Number.isFinite)&&Math.abs(x[0])<=90&&Math.abs(x[1])<=180;
  const times=x=>Array.isArray(x)&&x.length<=250&&x.every((t,i)=>clock(t)&&(!i||x[i-1]<t));
  function validCatalog(d){
    if(!obj(d)||!Array.isArray(d.paradas)||!d.paradas.length||d.paradas.length>300||
       !d.paradas.every(p=>obj(p)&&routeId(p.idParada)&&text(p.nome)&&p.nome.trim()&&coords(p.coordenadas)&&
         (p.displayName===undefined||text(p.displayName)&&p.displayName.trim())&&text(p.descricao,1000)&&text(p.categoria)&&Array.isArray(p.linhasAtendidas)&&p.linhasAtendidas.length<=100&&p.linhasAtendidas.every(n=>text(n)))||
       !unique(d.paradas,'idParada'))return false;
    const ids=new Set(d.paradas.map(p=>p.idParada)),groups=d.linhas?.categoriasDias;
    if(!Array.isArray(groups)||groups.length!==CATS.length||!groups.every(g=>obj(g)&&CATS.includes(g.categoriaDia)&&text(g.displayName)&&Array.isArray(g.linhas))||!unique(groups,'categoriaDia'))return false;
    const routes=groups.flatMap(g=>g.linhas);
    return routes.length>0&&routes.length<=100&&groups.every(g=>g.linhas.every(l=>obj(l)&&routeId(l.idRota)&&l.categoriaDia===g.categoriaDia&&Number.isInteger(l.linha)&&l.linha>0&&l.linha<=999&&text(l.nome)&&text(l.tipo)&&text(l.descricao,1000)&&(l.sublinha===null||text(l.sublinha))&&/^#[0-9A-Fa-f]{6}$/.test(l.corHex)&&times(l.horarios)&&
      Array.isArray(l.itinerarioParadasIds)&&l.itinerarioParadasIds.length>0&&l.itinerarioParadasIds.length<=300&&l.itinerarioParadasIds.every(id=>ids.has(id))&&
      Array.isArray(l.coordenadasTrajeto)&&l.coordenadasTrajeto.length>=2&&l.coordenadasTrajeto.length<=5000&&l.coordenadasTrajeto.every(coords)&&
      Array.isArray(l.trajetoDetalhado)&&l.trajetoDetalhado.length>0&&l.trajetoDetalhado.length<=300&&l.trajetoDetalhado.every(s=>obj(s)&&ids.has(s.idParada)&&Number.isFinite(s.tempoDoAnteriorMinutos)&&s.tempoDoAnteriorMinutos>=0&&s.tempoDoAnteriorMinutos<=180)&&l.itinerarioParadasIds.every(id=>l.trajetoDetalhado.some(s=>s.idParada===id))))&&unique(routes,'idRota');
  }
  const valid=x=>obj(x)&&x.schemaVersion===1&&obj(x.sources)&&['academic','transport','ru','ruCorrection'].every(k=>url(x.sources[k]))&&
    ordered(x.breaks)&&exact(x.regularHours,IDS)&&IDS.every(id=>weekly(x.regularHours[id]))&&
    ordered(x.ruPeriods)&&x.ruPeriods.every(p=>typeof p.label==='string'&&p.label.length<=80&&exact(p.units,IDS)&&IDS.every(id=>weekly(p.units[id])&&typeof p.units[id].note==='string'&&p.units[id].note.length<=160))&&
    Array.isArray(x.ruOverrides)&&x.ruOverrides.length<=500&&unique(x.ruOverrides,'date')&&x.ruOverrides.every(o=>obj(o)&&iso(o.date)&&obj(o.units)&&Object.keys(o.units).length>0&&Object.keys(o.units).every(id=>IDS.includes(id)&&meals(o.units[id])))&&
    Array.isArray(x.transportOverrides)&&x.transportOverrides.length<=500&&unique(x.transportOverrides,'date')&&x.transportOverrides.every(o=>obj(o)&&iso(o.date)&&typeof o.operates==='boolean'&&CATS.includes(o.category))&&
    obj(x.transportDepartures)&&Object.keys(x.transportDepartures).length<=100&&Object.entries(x.transportDepartures).every(([id,times])=>/^[A-Za-z0-9_-]{1,30}$/.test(id)&&Array.isArray(times)&&times.length<=250&&times.every((t,i)=>clock(t)&&(!i||times[i-1]<t)))&&
    (x.transportCatalog===undefined||(validCatalog(x.transportCatalog)&&Object.keys(x.transportDepartures).every(id=>x.transportCatalog.linhas.categoriasDias.some(g=>g.linhas.some(l=>l.idRota===id)))));
  const freeze=x=>{if(x&&typeof x==='object'&&!Object.isFrozen(x)){Object.values(x).forEach(freeze);Object.freeze(x)}return x};
  let active=freeze(FALLBACK),pending=null,lastAttempt=-Infinity;
  const parse=raw=>{if(typeof raw!=='string'||raw.length>MAX)throw Error('OPERACAO_SIZE');const x=JSON.parse(raw);if(!valid(x))throw Error('OPERACAO_INVALID');return freeze(x)};
  try{const raw=root.localStorage?.getItem(KEY);if(raw)active=parse(raw)}catch{}
  const snapshot=()=>active;
  const apply=raw=>{const next=parse(raw);if(JSON.stringify(next)===JSON.stringify(active))return false;active=next;try{root.localStorage?.setItem(KEY,raw)}catch{};if(typeof root.dispatchEvent==='function'&&typeof root.Event==='function')root.dispatchEvent(new root.Event('hub:operacao-updated'));return true};
  async function refresh({fetchFn=root.fetch?.bind(root),force=false}={}){
    if(pending)return pending;
    if(!fetchFn||(!force&&Date.now()-lastAttempt<TTL))return false;
    lastAttempt=Date.now();
    pending=(async()=>{try{
      const response=await fetchFn(URL,{cache:'no-cache',credentials:'omit',redirect:'error',signal:AbortSignal.timeout(8000)});
      if(!response.ok)return false;
      const length=Number(response.headers?.get('content-length')||0);if(length>MAX)return false;
      return apply(await response.text());
    }catch{return false}})();
    try{return await pending}finally{pending=null}
  }
  const localDate=(date=new Date())=>{
    const p=Object.fromEntries(new Intl.DateTimeFormat('en-US',{timeZone:'America/Sao_Paulo',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).formatToParts(date).map(p=>[p.type,p.value]));
    const iso=p.year+'-'+p.month+'-'+p.day;
    return {iso,weekday:new Date(iso+'T12:00:00Z').getUTCDay(),minute:Number(p.hour)*60+Number(p.minute)};
  };
  const between=(iso,start,end)=>iso>=start&&iso<=end;
  const vacation=iso=>active.breaks.find(p=>between(iso,p.start,p.end))||null;
  const ruPeriod=iso=>active.ruPeriods.find(p=>between(iso,p.start,p.end))||null;
  const ruVacation=iso=>!!ruPeriod(iso);
  const ruException=(id,iso)=>{
    const override=active.ruOverrides.find(o=>o.date===iso&&Object.hasOwn(o.units,id));
    if(override)return override.units[id];
    const unit=ruPeriod(iso)?.units[id];if(!unit)return null;
    const day=new Date(iso+'T12:00:00Z').getUTCDay();
    return day===0?{}:day===6?unit.saturday:unit.weekdays;
  };
  const transportDay=(date=new Date())=>{
    const d=localDate(date),period=vacation(d.iso),override=active.transportOverrides.find(o=>o.date===d.iso);
    const category=override?.category??(d.weekday===6?'sabado':period?'feriasRecessos':'diasUteis');
    return {...d,period,category,operates:override?.operates??(d.weekday!==0),estimated:!override&&!!period};
  };
  root.HubAcademicCalendar=Object.freeze({get sources(){return active.sources},get breaks(){return active.breaks},snapshot,valid,validCatalog,refresh,localDate,vacation,ruPeriod,ruVacation,ruException,transportDay,departures:(id,original)=>active.transportDepartures[id]??original});
  // Apenas Hosting real: testes locais são determinísticos; iframe recebe cache
  // e atualização do pai pelo storage event, sem duplicar consultas periódicas.
  if(root.location?.protocol==='https:'&&root.top===root){
    void refresh();root.setInterval(()=>void refresh(),TTL);
    root.addEventListener('online',()=>void refresh({force:true}));
    root.document?.addEventListener('visibilitychange',()=>{if(!root.document.hidden)void refresh()});
  }
  root.addEventListener?.('storage',e=>{if(e.key===KEY&&e.newValue)try{apply(e.newValue)}catch{}});
})(globalThis);
