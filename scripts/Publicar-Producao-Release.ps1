# Hub UFMG - publicacao live autorizada em 05/12/2026.
# Somente Worker GPS existente e Firebase Hosting; sem Auth/Firestore/FUMP.
# Sem -Apply, apenas preflight. Nenhum dado real e alterado.
[CmdletBinding()]
param([switch]$Apply)
$ErrorActionPreference = 'Stop'
$repo='uaibrain-lab/ru-hoje'
$run='47534617931'
$hubSha='76ce1978cf1404a25c86eb0a18b100b91d873404'
$sourceRun='47421982986'
$workerRepo='https://github.com/uaibrain-lab/onibusexternobh.git'
$workerSha='312860e96f83765949c5cb017422934a9e113135'
$preview='https://hubufmg--homologacao-qzgshu1b.web.app'
function Invoke-Checked([string]$exe,[string[]]$argv){
  & $exe @argv
  if($LASTEXITCODE -ne 0){throw "$exe falhou ($LASTEXITCODE); nenhuma etapa seguinte sera iniciada."}
}
foreach($cmd in @('gh.exe','git.exe','node.exe','npx.cmd')){
  if(-not(Get-Command $cmd -ErrorAction SilentlyContinue)){throw "Instale $cmd antes de continuar."}
}
Invoke-Checked 'gh.exe' @('auth','status')
$runInfo=(& gh.exe api "repos/$repo/actions/runs/$run")
if($LASTEXITCODE -ne 0){throw 'Nao foi possivel verificar CI.'}
$r=($runInfo -join "`n") | ConvertFrom-Json
if($r.status -ne 'completed' -or $r.conclusion -ne 'success' -or $r.head_sha -ne $hubSha){throw 'CI ainda nao aprovado para o SHA fixado. Nao houve deploy.'}
$metadata=(& gh.exe api "repos/$repo/actions/runs/$run/artifacts")
if($LASTEXITCODE -ne 0){throw 'Nao foi possivel obter metadados do artefato.'}
$artifacts=($metadata -join "`n") | ConvertFrom-Json
$matches=@($artifacts.artifacts | Where-Object { $_.name -eq 'hub-producao-candidata-com-catalogo' -and -not $_.expired })
if($matches.Count -ne 1){throw 'Artefato aprovado ausente, duplicado ou expirado.'}
$m=$matches[0]
if("$($m.workflow_run.id)" -ne $run -or $m.workflow_run.head_sha -ne $hubSha -or
   $m.digest -notmatch '^sha256:[0-9a-f]{64}$'){throw 'Metadados de artefato divergentes.'}

$root=Join-Path ([IO.Path]::GetTempPath()) ('hub-live-'+[guid]::NewGuid().ToString('N'))
$package=Join-Path $root 'hosting'
$worker=Join-Path $root 'worker'
New-Item -ItemType Directory -Path $package -Force | Out-Null
# gh baixa o artefato aprovado pelo nome dentro da execucao imutavel.
# Conferimos metadados GitHub; nao calculamos hash independente do ZIP.
Invoke-Checked 'gh.exe' @('run','download',$run,'-R',$repo,'-n','hub-producao-candidata-com-catalogo','-D',$package)
$release=Get-Content -LiteralPath (Join-Path $package 'RELEASE.txt') -Raw
if($release -notmatch "(?m)^hub_sha=$hubSha\r?$" -or $release -notmatch "(?m)^source_run=$sourceRun\r?$"){throw 'Proveniencia do pacote divergente.'}
$config=Get-Content -LiteralPath (Join-Path $package 'firebase.json') -Raw | ConvertFrom-Json
if(@($config.PSObject.Properties).Count -ne 1 -or $config.hosting.public -ne 'public' -or $config.hosting.site -or $config.hosting.target){throw 'Configuracao nao e Hosting isolado.'}
$public=Join-Path $package 'public'
foreach($file in @('index.html','interno\index.html','service-worker.js','externo\catalog\manifest.json','externo\hub-v1-qa.json','externo\catalog\stops.json','externo\catalog\arrivals\index.json','externo\catalog\rt-trips\index.json')){
  if(-not(Test-Path -LiteralPath (Join-Path $public $file) -PathType Leaf)){throw "Arquivo ausente: $file"}
}
$qa=Get-Content -LiteralPath (Join-Path $public 'externo\hub-v1-qa.json') -Raw | ConvertFrom-Json
$manifest=Get-Content -LiteralPath (Join-Path $public 'externo\catalog\manifest.json') -Raw | ConvertFrom-Json
$day=[TimeZoneInfo]::ConvertTimeBySystemTimeZoneId([DateTime]::UtcNow,'E. South America Standard Time').ToString('yyyyMMdd')
if($qa.status -ne 'passed' -or $qa.gtfsVersion -ne $manifest.gtfsVersion -or
   $manifest.gtfsVersion -ne '202612041908' -or $day -gt $manifest.feedEndDate -or
   $day -lt $manifest.feedStartDate -or -not $qa.liveTripJoinValidated){throw 'GTFS nao aprovado ou fora da validade.'}
foreach($dir in @('arrivals','rt-trips')){
  $folder=Join-Path $public "externo\catalog\$dir"
  foreach($i in 0..255){
    $file=Join-Path $folder ('{0:x2}.json.gz' -f $i)
    if(-not(Test-Path -LiteralPath $file -PathType Leaf) -or (Get-Item -LiteralPath $file).Length -eq 0){throw "Shard ausente: $file"}
  }
}
$live='https://hubufmg.web.app'
$origins=@($live,'https://hubufmg.firebaseapp.com')
$workerName='externo-bh-gps-free'
$baseSha='d6db1d43b6056eaef05eb3dc49fe147eb946d96d'
$expectedArtifact='15939041160'
if("$($m.id)" -ne $expectedArtifact -or $m.digest -ne 'sha256:87ad9406fd0022390d87c81ac6555550318ee3783d6dbb5b682bb4208da2a8c4'){throw 'Artefato nao corresponde ao aprovado.'}
function Get-GhJson([string]$endpoint){
  $raw=& gh.exe api $endpoint
  if($LASTEXITCODE -ne 0){throw "GH API falhou: $endpoint"}
  return (($raw -join "`n") | ConvertFrom-Json)
}
function Verify-Hosting([string]$hostUrl){
  foreach($entry in @(
    @{file='index.html';url='/'},
    @{file='interno\index.html';url='/interno'},
    @{file='assets\festas.js';url='/assets/festas.js'},
    @{file='assets\app.js';url='/assets/app.js'},
    @{file='assets\styles.css';url='/assets/styles.css'},
    @{file='assets\onibus.js';url='/assets/onibus.js'},
    @{file='assets\municipal-schedules.js';url='/assets/municipal-schedules.js'},
    @{file='assets\municipal-realtime.js';url='/assets/municipal-realtime.js'},
    @{file='service-worker.js';url='/service-worker.js'},
    @{file='manifest.webmanifest';url='/manifest.webmanifest'}
  )){
    $local=Get-Content -LiteralPath (Join-Path $public $entry.file) -Raw -Encoding UTF8
    $response=Invoke-WebRequest -Uri ($hostUrl+$entry.url+'?release='+$hubSha) -UseBasicParsing -TimeoutSec 30
    $remote=[Text.Encoding]::UTF8.GetString($response.RawContentStream.ToArray())
    if($remote.Trim() -cne $local.Trim()){throw "Hosting divergente: $hostUrl $($entry.file)"}
  }
  $remoteManifest=Invoke-RestMethod -Uri ($hostUrl+'/externo/catalog/manifest.json?release='+$hubSha) -TimeoutSec 30
  if($remoteManifest.gtfsVersion -ne $manifest.gtfsVersion){throw "Catalogo divergente: $hostUrl"}
  Write-Host "HOSTING_VERIFICADO: $hostUrl"
}
function Check-Worker([string]$workerUrl,[string[]]$allowedOrigins){
  foreach($origin in $allowedOrigins){
    foreach($entry in @(
      @{path='/api/gps/capabilities';kind='capabilities'},
      @{path='/api/gps?source=GTFS_RT&routes=51,8551';kind='gps';source='GTFS_RT'},
      @{path='/api/arrivals?stop=14791950&routes=8551';kind='arrivals';source='SUMOB_GTFS_RT_TRIP_UPDATES';maxAge=120},
      @{path='/api/alerts?stop=14791950&routes=8551';kind='alerts';source='SUMOB_GTFS_RT_ALERTS';maxAge=600}
    )){
      $ok=$false
      for($attempt=1;$attempt -le 3;$attempt++){
        try{
          $resp=Invoke-WebRequest -Uri ($workerUrl+$entry.path) -Headers @{Origin=$origin;Accept='application/json'} -UseBasicParsing -TimeoutSec 25
          if($resp.StatusCode -ne 200 -or $resp.Headers['Access-Control-Allow-Origin'] -ne $origin){throw 'HTTP/CORS incorreto'}
          $data=[Text.Encoding]::UTF8.GetString($resp.RawContentStream.ToArray()) | ConvertFrom-Json
          if($entry.kind -eq 'capabilities'){
            if($data.tripUpdatesSupported -ne $true -or $data.serviceAlertsSupported -ne $true -or $data.supportedSources -notcontains 'GTFS_RT'){throw 'Worker incompativel'}
          }else{
            if($data.available -ne $true -or $data.source -ne $entry.source){throw 'Fonte indisponivel'}
            if($entry.kind -eq 'gps'){
              if(-not ($data.records -is [array]) -or $data.vehicleEntities -le 0){throw 'GPS invalido'}
              $ts=[datetimeoffset]::Parse($data.fetchedAt)
              if([math]::Abs(([datetimeoffset]::UtcNow-$ts).TotalSeconds) -gt 120){throw 'GPS antigo'}
            }else{
              if(-not ($data.items -is [array])){throw 'Lista oficial invalida'}
              $ts=[datetimeoffset]::Parse($data.feedTimestamp)
              $age=([datetimeoffset]::UtcNow-$ts).TotalSeconds
              if($age -lt -60 -or $age -gt $entry.maxAge){throw 'Feed antigo'}
            }
          }
          $ok=$true;break
        }catch{
          Write-Warning "$origin $($entry.kind): tentativa $attempt falhou: $($_.Exception.Message)"
          if($attempt -lt 3){Start-Sleep -Seconds 3}
        }
      }
      if(-not $ok){throw "Worker nao validado: $origin $($entry.kind)"}
      Write-Host "WORKER_OK: $origin $($entry.kind)"
    }
  }
}
# Provar que o preview aceito e o artefato aprovado sao a mesma versao.
Verify-Hosting $preview
Check-Worker 'https://externo-bh-gps-eta-qa.hubufmg.workers.dev' @($preview)
$pr=Get-GhJson "repos/$repo/pulls/47"
if($pr.base.ref -ne 'main' -or $pr.head.ref -ne 'release/hub-producao-20261204'){throw 'PR incorreto'}
$head=$pr.head.sha
$delta=Get-GhJson "repos/$repo/compare/$hubSha...$head"
if($delta.behind_by -ne 0 -or @($delta.files | Where-Object { $_.filename -notin @('scripts/Preparar-Homologacao-Release.ps1','scripts/Publicar-Producao-Release.ps1') }).Count -ne 0){throw 'PR possui alteracoes nao homologadas.'}
$main=(Get-GhJson "repos/$repo/branches/main").commit.sha
if(-not $pr.merged -and ($main -ne $baseSha -or $pr.state -ne 'open' -or $pr.mergeable -ne $true)){throw 'Main ou PR mudou. Revisao necessaria antes da publicacao.'}
if($pr.merged -and $main -ne $pr.merge_commit_sha){throw 'Main mudou apos a integracao.'}
if(-not $Apply){Write-Host 'PRECHECK_OK - nenhuma publicacao live executada.';return}
if(-not(Get-Command firebase.cmd -ErrorAction SilentlyContinue)){throw 'Firebase CLI ausente.'}
# Backup do estado anterior: canal live fica preservado no historico Firebase.
Push-Location $package
try{
  $channelState=& firebase.cmd hosting:channel:list --project hubufmg --config firebase.json --json
  if($LASTEXITCODE -ne 0){throw 'Firebase nao autenticado ou projeto inacessivel'}
  ($channelState -join "`n") | Set-Content -LiteralPath (Join-Path $root 'hosting-before.json') -Encoding UTF8
}finally{Pop-Location}
Invoke-Checked 'git.exe' @('clone','--no-checkout','--filter=blob:none',$workerRepo,$worker)
Invoke-Checked 'git.exe' @('-C',$worker,'fetch','--depth','1','origin',$workerSha)
Invoke-Checked 'git.exe' @('-C',$worker,'checkout','--detach',$workerSha)
$actual=& git.exe -C $worker rev-parse HEAD
if($LASTEXITCODE -ne 0 -or $actual.Trim() -ne $workerSha){throw 'Worker SHA divergente.'}
$workerConfig=Get-Content -LiteralPath (Join-Path $worker 'gps-worker\wrangler.toml') -Raw
$rootConfig=($workerConfig -split '\[env\.')[0]
if($rootConfig -notmatch '(?m)^name\s*=\s*"externo-bh-gps-free"\s*$'){throw 'Worker de producao incorreto.'}
Push-Location (Join-Path $worker 'gps-worker')
try{
  # Nao presumir o ultimo upload: registrar a versao realmente ativa.
  $raw=& npx.cmd --yes wrangler@4 deployments status --name $workerName --json
  if($LASTEXITCODE -ne 0){throw 'Nao foi possivel registrar versao anterior do Worker.'}
  $previous=($raw -join "`n") | ConvertFrom-Json
  $versions=@($previous.versions)
  if($versions.Count -ne 1 -or $versions[0].percentage -ne 100 -or $versions[0].version_id -notmatch '^[0-9a-fA-F-]{36}$'){throw 'Deploy anterior do Worker nao e unico; revisar antes de substituir.'}
  $oldVersion=$versions[0].version_id
  Write-Host "WORKER_ANTERIOR: $oldVersion"
  ($raw -join "`n") | Set-Content -LiteralPath (Join-Path $root 'worker-before.json') -Encoding UTF8
  Invoke-Checked 'npx.cmd' @('--yes','wrangler@4','deploy','--name',$workerName)
  try{Check-Worker "https://$workerName.hubufmg.workers.dev" $origins}
  catch{
    Write-Warning 'Worker novo nao passou nos testes. Restaurando versao anterior; Hosting nao sera publicado.'
    Invoke-Checked 'npx.cmd' @('--yes','wrangler@4','rollback',$oldVersion,'--name',$workerName,'--message','Hub release health gate failed')
    throw
  }
}finally{Pop-Location}
# Integrar exatamente a candidata aceita. Nenhuma alteracao de UI apos o gate.
if(-not $pr.merged){
  $current=Get-GhJson "repos/$repo/pulls/47"
  if($current.head.sha -ne $head -or $current.base.sha -ne $baseSha){throw 'PR mudou durante o preflight; Hosting bloqueado.'}
  if($current.draft){Invoke-Checked 'gh.exe' @('pr','ready','47','-R',$repo)}
  Invoke-Checked 'gh.exe' @('pr','merge','47','-R',$repo,'--merge','--match-head-commit',$head)
}
$integrated=Get-GhJson "repos/$repo/pulls/47"
if(-not $integrated.merged -or $integrated.head.sha -ne $head){throw 'Merge nao confirmado; Hosting bloqueado.'}
# O artefato ja preparado possui somente Hosting. Nao usar checkout local.
Push-Location $package
try{
  Invoke-Checked 'firebase.cmd' @('deploy','--only','hosting','--project','hubufmg','--config','firebase.json','--non-interactive')
}finally{Pop-Location}
try{
  foreach($origin in $origins){Verify-Hosting $origin}
  Check-Worker "https://$workerName.hubufmg.workers.dev" $origins
}catch{
  Write-Warning 'Deploy live executado, mas verificacao final falhou. Nao declarar sucesso; confira historico Hosting e Worker.'
  Write-Warning "Estado anterior registrado em $root; rollback Hosting: https://console.firebase.google.com/project/hubufmg/hosting"
  throw
}
Write-Host "PRODUCAO_PUBLICADA_VERIFICADA: $live"
Write-Host "SHA homologado: $hubSha; PR 47 integrado. Registros: $root"
Write-Host 'Somente Hosting e Worker GPS. Auth, Firestore, FUMP e dados de sorteios preservados.'
