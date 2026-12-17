/**
 * Smoke de navegador com o pacote Externo BH REAL montado no Hub.
 * A página local deve servir o diretório public/ com /interno e /externo.
 */
import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {mkdir} from 'node:fs/promises';

const base=process.env.HUB_QA_URL||'http://127.0.0.1:8765/';
const deepLink='?aba=onibus&tipo=externo&ponto=14791950';
const browser=await chromium.launch({headless:true});
try {
  for(const width of [390,1280]){
    const page=await browser.newPage({viewport:{width,height:900},
      serviceWorkers:'block'});
    const errors=[];
    page.on('pageerror',error=>errors.push(error.message));
    if(width===390)await page.clock.install({time:new Date()});
    let arrivalCalls=0;
    let forceArrivalUnavailable=false;
    await page.route('https://externo-bh-gps-free.hubufmg.workers.dev/api/arrivals?stop=*',
      route=>{
        arrivalCalls++;
        if(width===1280||forceArrivalUnavailable)return route.fulfill({status:503,contentType:'application/json',
          headers:{'Access-Control-Allow-Origin':'*'},
          body:JSON.stringify({available:false,error:'ARRIVALS_UNAVAILABLE'})});
        const now=Date.now();
        return route.fulfill({status:200,contentType:'application/json',
          headers:{'Access-Control-Allow-Origin':'*'},
          body:JSON.stringify({available:true,source:'SUMOB_GTFS_RT_TRIP_UPDATES',
            stopId:'14791950',fetchedAt:new Date(now).toISOString(),
            feedTimestamp:new Date(now).toISOString(),
            items:[{tripId:'test-trip-51',routeId:'562134',stopId:'14791950',
              stopSequence:12,at:new Date(now+180000).toISOString(),
              lastFeedUpdateAt:new Date(now).toISOString(),eventType:'arrival'}]})});
      });
    // Simular um alerta oficial vigente só no celular; desktop testa falha segura.
    await page.route('https://externo-bh-gps-free.hubufmg.workers.dev/api/alerts?*',
      route=>{
        if(width===1280)return route.fulfill({status:503,contentType:'application/json',
          headers:{'Access-Control-Allow-Origin':'*'},
          body:JSON.stringify({available:false,error:'ALERTS_UNAVAILABLE'})});
        const now=Date.now();
        return route.fulfill({status:200,contentType:'application/json',
          headers:{'Access-Control-Allow-Origin':'*'},
          body:JSON.stringify({available:true,source:'SUMOB_GTFS_RT_ALERTS',
            fetchedAt:new Date(now).toISOString(),
            feedTimestamp:new Date(now).toISOString(),
            items:[{id:'synthetic-alert-01',title:'Ponto temporariamente transferido',
              description:'Verifique o local de embarque.',effect:2,cause:3,
              matchedRoutes:['5102'],matchedStops:['14791950']}]})});
      });
    try{
      await page.goto(new URL(deepLink,base).href,{
        waitUntil:'domcontentloaded',timeout:30000
      });
      assert.equal(await page.locator('#interno-frame').count(),1,
        'A página precisa ter apenas o iframe de ônibus unificado');
      assert.equal(await page.locator('#externo-frame').count(),0,
        'A interface externa duplicada reapareceu');
      assert.equal(await page.locator('.onibus-intro').count(),0,
        'O cabeçalho decorativo Mobilidade/Ônibus deve ter sido removido');
      assert.equal(await page.locator('#interno-page').getAttribute('aria-label'),
        'Ônibus: pontos, linhas e horários');
      const frameHeight=await page.locator('#interno-frame').evaluate(n=>n.getBoundingClientRect().height);
      assert.ok(frameHeight>Math.min(480,900*0.48),
        'Mapa ficou excessivamente baixo após remoção do cabeçalho: '+frameHeight);
      const frame=page.frameLocator('#interno-frame');
      await frame.locator('#map-point-legend').waitFor({timeout:30000});
      await frame.locator('.municipal-detail-title').waitFor({timeout:30000});
      assert.equal(await frame.locator('[data-municipal-list]').count(),0);
      assert.doesNotMatch(await frame.locator('#body').innerText(),/Identificação|internos primeiro|\bGTFS\b|\bETA\b/i);
      if(width===390){
        const alertNotice=frame.locator('#service-alert-notification');
        await alertNotice.waitFor({state:'visible',timeout:20000});
        assert.match(await alertNotice.innerText(),/Ponto temporariamente transferido/);
        assert.equal(await frame.locator('#municipal-service-alerts').isVisible(),true);
        await frame.locator('#service-alert-notification-view').click();
        assert.equal(await alertNotice.isVisible(),false,
          'Ao consultar o aviso, a notificação deve ser recolhida');
        assert.match(await frame.locator('#municipal-alert-rows').innerText(),/Verifique o local/);
        await frame.locator('#municipal-stop-realtime:not([hidden])').waitFor({timeout:20000});
        const txt=await frame.locator('#municipal-realtime-rows').innerText();
        assert.match(txt,/51/);
        assert.match(txt,/Chegada prevista/);
        assert.match(await frame.locator('#municipal-stop-realtime').innerText(),/Previsões da SUMOB/);
        assert.doesNotMatch(txt,/GTFS|SUMOB|\bETA\b/);
        assert.equal(await frame.locator('#municipal-timetable-title').innerText(),'Horários programados');
        // A live ETA must refresh even when a passenger has an arrival
        // button focused; the button itself must NOT be replaced.
        const firstETA=frame.locator('#municipal-realtime-rows .municipal-arrival').first();
        const geometry=await firstETA.evaluate(n=>{
          const destination=n.querySelector('.municipal-destination'),detail=destination.querySelector('small');
          const rect=detail.getBoundingClientRect();
          const range=document.createRange();range.selectNode(destination.firstChild);
          return {display:getComputedStyle(detail).display,top:rect.top,nameBottom:range.getBoundingClientRect().bottom,
            destinationRight:destination.getBoundingClientRect().right,timeLeft:n.querySelector('.municipal-time').getBoundingClientRect().left};
        });
        assert.equal(geometry.display,'block');
        assert.ok(geometry.top>=geometry.nameBottom-1,'Destino e previsão sobrepostos: '+JSON.stringify(geometry));
        assert.ok(geometry.destinationRight<=geometry.timeLeft+1,'Destino e minutos sobrepostos');
        await firstETA.focus();
        const seen=arrivalCalls;
        await page.clock.fastForward(31000);
        for(let n=0;n<30&&arrivalCalls<=seen;n++)
          await new Promise(resolve=>setTimeout(resolve,100));
        assert.ok(arrivalCalls>seen,
          'O painel não atualizou previsões após 30s com foco no botão');
        assert.equal(await firstETA.evaluate(node=>node===document.activeElement),true,
          'Atualização periódica não deve deslocar foco do botão de chegada');
        const beforeForeground=arrivalCalls;
        await frame.locator('body').evaluate(()=>document.dispatchEvent(
          new Event('visibilitychange')));
        for(let n=0;n<30&&arrivalCalls<=beforeForeground;n++)
          await new Promise(resolve=>setTimeout(resolve,100));
        assert.ok(arrivalCalls>beforeForeground,
          'Ao voltar ao aplicativo as previsões devem atualizar imediatamente');
        // If SUMOB goes unavailable while a keyboard user is focused on an ETA,
        // a stale live time must disappear rather than remain clickable.
        forceArrivalUnavailable=true;
        await frame.locator('body').evaluate(()=>document.dispatchEvent(
          new Event('visibilitychange')));
        await frame.locator('#municipal-stop-realtime').waitFor({
          state:'hidden',timeout:15000
        });
        assert.match(await frame.locator('#municipal-timetable-title').innerText(),
          /horários programados/i);
        assert.ok(arrivalCalls>beforeForeground+1,
          'Teste de fallback não consultou o Worker simulado');
      }else{
        await frame.locator('#municipal-stop-schedules .municipal-arrivals').waitFor({timeout:20000});
        assert.equal(await frame.locator('#service-alert-notification').isVisible(),false,
          'Sem fonte oficial não deve aparecer notificação inventada');
        assert.equal(await frame.locator('#municipal-service-alerts').isVisible(),false);
        assert.equal(await frame.locator('#municipal-stop-realtime').isVisible(),false,
          'Worker indisponível não pode gerar ETA fictício');
        assert.match(await frame.locator('#municipal-timetable-title').innerText(),/programados/);
      }
      assert.equal(await frame.locator('#map-point-legend').count(),1);
      assert.equal(await frame.locator('.map-legend-symbol--internal').count(),1);
      assert.equal(await frame.locator('.map-legend-symbol--municipal').count(),1);
      assert.equal(await frame.locator('#map-filter-toggle').count(),0,
        'Botão flutuante Todos deve ser removido');
      const internalEye=frame.locator('#toggle-internal-points');
      const municipalEye=frame.locator('#toggle-municipal-points');
      assert.equal(await internalEye.getAttribute('aria-pressed'),'true');
      assert.equal(await municipalEye.getAttribute('aria-pressed'),'true');
      assert.equal(await internalEye.innerText(),'Internos');
      assert.equal(await municipalEye.innerText(),'Municipais');
      assert.equal(await frame.locator('#map-data-status').isVisible(),false,
        'Status UFMG + BH não pode aparecer na interface');
      assert.ok(await frame.locator('.municipal-selected-marker').count()>0,'Ponto municipal selecionado ausente');
      assert.ok(await frame.locator('.municipal-stop-marker').count()>0,'Pontos municipais ausentes');
      assert.equal(await frame.locator('.interno-stop').count(),49);
      await municipalEye.click();
      assert.equal(await municipalEye.getAttribute('aria-pressed'),'false');
      assert.equal(await frame.locator('.municipal-selected-marker,.municipal-stop-marker,.gps-bus-pin').count(),0,'Ocultar municipais precisa remover inclusive seleção e GPS');
      assert.equal(await frame.locator('.interno-stop').count(),49);
      assert.equal(await municipalEye.locator('.eye-open').isVisible(),false);
      assert.equal(await municipalEye.locator('.eye-closed').isVisible(),true);
      assert.equal(await internalEye.getAttribute('aria-pressed'),'true',
        'Ocultar municipais não pode ocultar internos');
      await internalEye.click();
      assert.equal(await internalEye.getAttribute('aria-pressed'),'false');
      assert.equal(await frame.locator('.interno-stop').count(),0);
      await municipalEye.click();
      assert.equal(await municipalEye.getAttribute('aria-pressed'),'true',
        'Municipais devem poder ser exibidos com internos ocultos');
      assert.ok(await frame.locator('.municipal-stop-marker').count()>0);
      assert.ok(await frame.locator('.municipal-selected-marker').count()>0);
      assert.equal(await frame.locator('.interno-stop').count(),0);
      await internalEye.click();
      assert.equal(await internalEye.getAttribute('aria-pressed'),'true');
      assert.equal(await frame.locator('#quick-linhas').isVisible(),true,
        'Linhas deve ser acessível mesmo com um ponto selecionado');
      await frame.locator('#quick-linhas').click();
      await frame.locator('#line-q').waitFor({timeout:15000});
      assert.equal(await frame.locator('#line-q').count(),1,
        'Existe mais de uma busca de linhas');
      assert.equal(await frame.locator('#q').count(),0,
        'A busca de pontos não deve duplicar a busca de linhas');
      const firstGroup=await frame.locator('.bus-line-group').first().textContent();
      assert.match(firstGroup||'',/Internos/,
        'Linhas internas precisam aparecer no topo');
      const days=frame.locator('.internal-transport-group .internal-day-filter');
      assert.equal(await days.count(),1);
      assert.equal(await days.locator('select').count(),1);
      assert.equal(await days.locator('option').count(),3);
      assert.equal(await days.locator('option:checked').count(),1);
      const dayGeometry=await days.evaluate(n=>{
        const title=n.previousElementSibling.getBoundingClientRect(),r=n.getBoundingClientRect();
        const button=n.querySelector('select'),s=getComputedStyle(button);
        return {titleBottom:title.bottom,top:r.top,font:parseFloat(s.fontSize),height:button.getBoundingClientRect().height};
      });
      assert.ok(dayGeometry.top>=dayGeometry.titleBottom-1);
      assert.ok(dayGeometry.font<=14&&dayGeometry.height<=44);
      const municipalBefore=await frame.locator('#bus-lines-list [data-externo-code]').count();
      await days.locator('select').selectOption('sabado');
      assert.equal(await days.locator('select').inputValue(),'sabado');
      assert.equal(await frame.locator('#bus-lines-list [data-externo-code]').count(),municipalBefore);
      const filters=frame.locator('[data-line-filter-mode]');
      assert.equal(await filters.count(),3,
        'O filtro explícito deve oferecer Todas, Internos e Municipais');
      assert.equal(await frame.locator('[data-line-filter-mode="all"]')
        .getAttribute('aria-pressed'),'true');
      await frame.locator('[data-line-filter-mode="internal"]').click();
      assert.equal(await frame.locator('[data-line-filter-mode="internal"]')
        .getAttribute('aria-pressed'),'true');
      assert.match(await frame.locator('.bus-line-group').first().textContent()||'',/Internos/);
      await frame.locator('[data-line-filter-mode="external"]').click();
      assert.equal(await frame.locator('[data-line-filter-mode="external"]')
        .getAttribute('aria-pressed'),'true');
      assert.match(await frame.locator('.bus-line-group').first().textContent()||'',/Municipais/);
      assert.equal(await frame.locator('#internal-day').count(),0,'Dias internos não pertencem às linhas municipais');
      await frame.locator('[data-line-filter-mode="all"]').click();
      assert.match(await frame.locator('.bus-line-group').first().textContent()||'',/Internos/);
      await frame.locator('#quick-pontos').click();
      assert.equal(await frame.locator('#q').count(),1);
      assert.equal(await frame.locator('#line-q').count(),0);
      assert.equal(await frame.locator('#list .internal-transport-group .internal-day-filter').count(),1);
      assert.equal(await frame.locator('#list [data-stop]').count(),3);
      assert.ok(await frame.locator('#list [data-ext-stop]').count()<=5);
      await frame.locator('[data-toggle-internal-stops]').click();
      assert.equal(await frame.locator('#list [data-stop]').count(),49);
      await frame.locator('[data-toggle-internal-stops]').click();
      assert.equal(await frame.locator('#list [data-stop]').count(),3);
      assert.deepEqual(errors,[],
        'Erros JS impediram carregar a interface unificada');
      await page.goto(new URL('/externo/?ponto=14791950',base).href,
        {waitUntil:'domcontentloaded',timeout:30000});
      await page.waitForURL(/aba=onibus.*tipo=externo.*ponto=14791950/,{timeout:15000});
      assert.equal(await page.locator('#interno-frame').count(),1,
        'Link legado não pode abrir a interface municipal duplicada');
      console.log('HUB_ONIBUS_BROWSER_OK width='+width);
    }finally{await page.close();}
  }
  // Auditoria visual independente dos testes de ETA, com geolocalização simulada.
  await mkdir('qa-results/onibus',{recursive:true});
  const catalogResponse=await fetch(new URL('/externo/catalog/stops.json',base));
  assert.ok(catalogResponse.ok);
  const catalog=await catalogResponse.json();
  const target=catalog['14791950'];
  assert.ok(Array.isArray(target),'Ponto de regressão ausente');
  for(const colorScheme of ['light','dark']){
    for(const width of [320,360,375,390,412,768,1280]){
      const page=await browser.newPage({viewport:{width,height:900},colorScheme,serviceWorkers:'block',
        geolocation:{latitude:+target[1],longitude:+target[2]},permissions:['geolocation']});
      try{
        // Não consultar GPS real nem FUMP no ensaio de geometria.
        await page.route('**/api/gps?*',route=>route.fulfill({status:503,body:'{}',headers:{'Access-Control-Allow-Origin':'*'}}));
        await page.route('**/api/arrivals?*',route=>route.fulfill({status:503,body:'{}',headers:{'Access-Control-Allow-Origin':'*'}}));
        await page.route('**/api/alerts?*',route=>route.fulfill({status:503,body:'{}',headers:{'Access-Control-Allow-Origin':'*'}}));
        await page.route('https://tile.openstreetmap.org/**',route=>route.fulfill({status:200,contentType:'image/png',body:Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jD1sAAAAASUVORK5CYII=','base64')}));
        await page.goto(new URL('?aba=onibus',base).href,{waitUntil:'domcontentloaded',timeout:30000});
        const frame=page.frameLocator('#interno-frame');
        await frame.locator('.municipal-stop-marker').first().waitFor({state:'attached',timeout:30000});
        const metrics=await frame.locator('body').evaluate(()=>{
          const rect=s=>{const r=document.querySelector(s).getBoundingClientRect();return {x:r.x,y:r.y,r:r.right,b:r.bottom,w:r.width,h:r.height}};
          const hit=s=>{const n=document.querySelector(s),r=n.getBoundingClientRect();return n.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2))};
          return {width:innerWidth,height:innerHeight,legend:rect('#map-point-legend'),internal:rect('#toggle-internal-points'),municipal:rect('#toggle-municipal-points'),loc:rect('#loc'),zoom:rect('.leaflet-control-zoom'),sheet:rect('#sheet'),text:document.querySelector('#loc').textContent.trim(),hit:['#toggle-internal-points','#toggle-municipal-points','#loc'].every(hit)};
        });
        const label=colorScheme+' '+width+' '+JSON.stringify(metrics);
        assert.equal(metrics.text,'','Localização deve ser somente ícone: '+label);
        assert.ok(metrics.hit,'Controle coberto por outro elemento: '+label);
        assert.ok(metrics.internal.b<=metrics.municipal.y+1,'Legenda precisa ter duas linhas: '+label);
        assert.ok(metrics.internal.h>=44&&metrics.municipal.h>=44&&metrics.loc.w>=44&&metrics.loc.h>=44,'Área de toque pequena: '+label);
        assert.ok(metrics.legend.x>=0&&metrics.legend.r<=metrics.width+1&&metrics.loc.r<=metrics.width+1,'Controle fora do mapa: '+label);
        assert.ok(metrics.zoom.b<=metrics.loc.y+1,'Localização sobrepõe zoom: '+label);
        assert.ok(metrics.legend.r<=metrics.loc.x||metrics.legend.b<=metrics.loc.y||metrics.legend.y>=metrics.loc.b,'Legenda sobrepõe localização: '+label);
        if(width===390||width===1280){
          await page.screenshot({path:'qa-results/onibus/'+colorScheme+'-'+width+'.png'});
        }
        if(width===390){
          await frame.locator('.user-location-marker').waitFor({state:'attached',timeout:15000});
          await frame.locator('#loc').click();
          await frame.locator('#body button[data-ext-stop]').first().waitFor({timeout:20000});
          const closest=await frame.locator('#body button[data-ext-stop]').first().getAttribute('data-ext-stop');
          // GTFS pode conter dois pontos em coordenadas idênticas. Exigir
          // distância zero à posição simulada, não um ID arbitrário no empate.
          assert.deepEqual(catalog[closest].slice(1,3).map(Number),target.slice(1,3).map(Number));
          assert.match(await frame.locator('#body').innerText(),/Municipal BH/);
          await frame.locator('#body button[data-ext-stop]').first().click();
          await frame.locator('.municipal-detail-title').waitFor({timeout:20000});
          assert.ok(await frame.locator('.municipal-selected-marker').count()>0);
        }
        console.log('HUB_ONIBUS_VISUAL_OK '+colorScheme+' '+width);
      }finally{await page.close()}
    }
  }
  // Recusa não provoca nova solicitação ao alternar abas ou recarregar a página.
  const denial=await browser.newContext({viewport:{width:390,height:844},serviceWorkers:'block'});
  await denial.addInitScript(()=>{
    window.__locationCalls=0;
    Object.defineProperty(navigator,'geolocation',{configurable:true,value:{getCurrentPosition(ok,fail){
      window.__locationCalls++;
      queueMicrotask(()=>fail({code:1,message:'Permission denied'}));
    }}});
    Object.defineProperty(navigator,'permissions',{configurable:true,value:{query:async()=>({state:'denied'})}});
  });
  try{
    const page=await denial.newPage();
    await page.route('**/api/gps?*',route=>route.fulfill({status:503,body:'{}',headers:{'Access-Control-Allow-Origin':'*'}}));
    await page.route('https://tile.openstreetmap.org/**',route=>route.abort());
    await page.goto(new URL('?aba=grupos',base).href,{waitUntil:'domcontentloaded'});
    await page.locator('#tab-interno').click();
    const frame=page.frameLocator('#interno-frame');
    await frame.locator('#loc').waitFor();
    await frame.locator('body').evaluate(()=>{if(window.__locationCalls>1)throw Error('Repeated prompt')});
    const inner=page.frames().find(f=>f.url().includes('/interno'));
    assert.ok(inner);
    await inner.waitForFunction(()=>window.__locationCalls===1);
    await page.locator('#tab-grupos').click();
    await page.locator('#tab-interno').click();
    await page.waitForTimeout(200);
    assert.equal(await inner.evaluate(()=>window.__locationCalls),1);
    await page.reload({waitUntil:'domcontentloaded'});
    await frame.locator('#loc').waitFor();
    const after=page.frames().find(f=>f.url().includes('/interno'));
    await page.waitForTimeout(200);
    assert.equal(await after.evaluate(()=>window.__locationCalls),0);
    await frame.locator('#loc').click();
    await after.waitForFunction(()=>window.__locationCalls===1);
    console.log('HUB_LOCATION_FIRST_VISIT_DENIAL_OK');
  }finally{await denial.close()}
}finally{await browser.close();}
