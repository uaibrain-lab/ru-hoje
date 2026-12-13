# Hub UFMG: homologacao isolada de pacote candidato aprovado.
# PowerShell 5.1+. Sem -Apply: somente verifica e prepara arquivos locais.
# Nunca publica Hosting live, Worker de producao, Auth ou Firestore.
[CmdletBinding()]
param([Parameter(Mandatory=$true)][ValidatePattern('^\d+
$ErrorActionPreference = 'Stop'
$repo='uaibrain-lab/ru-hoje'
$run=$RunId
$hubSha=$ExpectedHubSha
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

$root=Join-Path ([IO.Path]::GetTempPath()) ('hub-qa-'+[guid]::NewGuid().ToString('N'))
$package=Join-Path $root 'hosting'
$worker=Join-Path $root 'worker'
New-Item -ItemType Directory -Path $package -Force | Out-Null
# gh baixa o artefato aprovado pelo nome dentro da execucao imutavel.
# Conferimos metadados GitHub; nao calculamos hash independente do ZIP.
Invoke-Checked 'gh.exe' @('run','download',$run,'-R',$repo,'-n','hub-producao-candidata-com-catalogo','-D',$package)
$release=Get-Content -LiteralPath (Join-Path $package 'RELEASE.txt') -Raw
if($release -notmatch "(?m)^hub_sha=$hubSha\r?$" -or $release -notmatch '(?m)^source_run=(\d+)\r?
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
   $manifest.gtfsVersion -notmatch '^[0-9]{8,20}
   $day -lt $manifest.feedStartDate -or -not $qa.liveTripJoinValidated){throw 'GTFS nao aprovado ou fora da validade.'}
foreach($dir in @('arrivals','rt-trips')){
  $folder=Join-Path $public "externo\catalog\$dir"
  foreach($i in 0..255){
    $file=Join-Path $folder ('{0:x2}.json.gz' -f $i)
    if(-not(Test-Path -LiteralPath $file -PathType Leaf) -or (Get-Item -LiteralPath $file).Length -eq 0){throw "Shard ausente: $file"}
  }
}
Write-Host "Pacote validado e preparado em: $package"
if(-not $Apply){
  Write-Host 'PRECHECK_OK - sem deploy. Execute com -Apply somente para publicar a homologacao.'
  return
}
if(-not(Get-Command firebase.cmd -ErrorAction SilentlyContinue)){throw 'Instale Firebase CLI e autentique com firebase login.'}
# Garantir que o canal existente tem o mesmo hostname permitido pelo Worker.
Push-Location $package
try{
  $channels=(& firebase.cmd hosting:channel:list --project hubufmg --config firebase.json --json)
  if($LASTEXITCODE -ne 0){throw 'Nao foi possivel listar os canais do projeto hubufmg.'}
}finally{Pop-Location}
if(($channels -join "`n") -notmatch [regex]::Escape($preview)){throw 'Canal homologacao esperado nao encontrado; nao criar um novo canal com CORS divergente.'}
# Fixar Worker em checkout novo; nenhuma alteracao em repositorios locais.
Invoke-Checked 'git.exe' @('clone','--no-checkout','--filter=blob:none',$workerRepo,$worker)
Invoke-Checked 'git.exe' @('-C',$worker,'fetch','--depth','1','origin',$workerSha)
Invoke-Checked 'git.exe' @('-C',$worker,'checkout','--detach',$workerSha)
$actual=(& git.exe -C $worker rev-parse HEAD)
if($LASTEXITCODE -ne 0 -or $actual.Trim() -ne $workerSha){throw 'Worker SHA divergente.'}
$workerConfig=Get-Content -LiteralPath (Join-Path $worker 'gps-worker\wrangler.toml') -Raw
if($workerConfig -notmatch '\[env\.eta-qa\]' -or $workerConfig -notmatch 'name\s*=\s*"externo-bh-gps-eta-qa"'){throw 'Ambiente QA incorreto.'}
# Se o Worker QA ja estiver validado, nao republicar desnecessariamente.
Push-Location $worker
try{
  $env:ETA_QA_ORIGIN=$preview
  & node.exe scripts/probe-eta-qa-deployment.mjs
  $workerReady=($LASTEXITCODE -eq 0)
}finally{Pop-Location}
if(-not $workerReady){
  Push-Location (Join-Path $worker 'gps-worker')
  try{
    Invoke-Checked 'npx.cmd' @('--yes','wrangler@4','deploy','--env','eta-qa')
  }finally{Pop-Location}
  Push-Location $worker
  try{
    Invoke-Checked 'node.exe' @('scripts/probe-eta-qa-deployment.mjs')
  }finally{Pop-Location}
}
# Somente canal preview, projeto explicito e config contendo apenas Hosting.
Push-Location $package
try{
  Invoke-Checked 'firebase.cmd' @('hosting:channel:deploy','homologacao','--project','hubufmg','--config','firebase.json','--expires','7d','--non-interactive')
}finally{Pop-Location}
# Confirmar o HTML publicado contra o artefato, sem tocar em dados reais.
foreach($entry in @(@{file='index.html';url='/'},@{file='interno\index.html';url='/interno'},@{file='assets\festas.js';url='/assets/festas.js'},@{file='assets\app.js';url='/assets/app.js'},@{file='assets\styles.css';url='/assets/styles.css'})){
  $local=Get-Content -LiteralPath (Join-Path $public $entry.file) -Raw -Encoding UTF8
  $response=Invoke-WebRequest -Uri ($preview+$entry.url+'?release='+$hubSha) -UseBasicParsing -TimeoutSec 30
  $remote=[Text.Encoding]::UTF8.GetString($response.RawContentStream.ToArray())
  if($remote.Trim() -ne $local.Trim()){throw "Preview divergente: $($entry.file). Producao bloqueada."}
}
$remoteManifest=Invoke-RestMethod -Uri ($preview+'/externo/catalog/manifest.json') -TimeoutSec 30
if($remoteManifest.gtfsVersion -ne $manifest.gtfsVersion){throw 'Catalogo do preview divergente.'}
Write-Host "HOMOLOGACAO_PUBLICADA_VERIFICADA: $preview"
Write-Host 'Falta aceite visual e funcional do usuario. Nenhuma publicacao live foi executada.'
)][string]$RunId,[Parameter(Mandatory=$true)][ValidatePattern('^[0-9a-f]{40}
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

$root=Join-Path ([IO.Path]::GetTempPath()) ('hub-qa-'+[guid]::NewGuid().ToString('N'))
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
Write-Host "Pacote validado e preparado em: $package"
if(-not $Apply){
  Write-Host 'PRECHECK_OK - sem deploy. Execute com -Apply somente para publicar a homologacao.'
  return
}
if(-not(Get-Command firebase.cmd -ErrorAction SilentlyContinue)){throw 'Instale Firebase CLI e autentique com firebase login.'}
# Garantir que o canal existente tem o mesmo hostname permitido pelo Worker.
Push-Location $package
try{
  $channels=(& firebase.cmd hosting:channel:list --project hubufmg --config firebase.json --json)
  if($LASTEXITCODE -ne 0){throw 'Nao foi possivel listar os canais do projeto hubufmg.'}
}finally{Pop-Location}
if(($channels -join "`n") -notmatch [regex]::Escape($preview)){throw 'Canal homologacao esperado nao encontrado; nao criar um novo canal com CORS divergente.'}
# Fixar Worker em checkout novo; nenhuma alteracao em repositorios locais.
Invoke-Checked 'git.exe' @('clone','--no-checkout','--filter=blob:none',$workerRepo,$worker)
Invoke-Checked 'git.exe' @('-C',$worker,'fetch','--depth','1','origin',$workerSha)
Invoke-Checked 'git.exe' @('-C',$worker,'checkout','--detach',$workerSha)
$actual=(& git.exe -C $worker rev-parse HEAD)
if($LASTEXITCODE -ne 0 -or $actual.Trim() -ne $workerSha){throw 'Worker SHA divergente.'}
$workerConfig=Get-Content -LiteralPath (Join-Path $worker 'gps-worker\wrangler.toml') -Raw
if($workerConfig -notmatch '\[env\.eta-qa\]' -or $workerConfig -notmatch 'name\s*=\s*"externo-bh-gps-eta-qa"'){throw 'Ambiente QA incorreto.'}
# Se o Worker QA ja estiver validado, nao republicar desnecessariamente.
Push-Location $worker
try{
  $env:ETA_QA_ORIGIN=$preview
  & node.exe scripts/probe-eta-qa-deployment.mjs
  $workerReady=($LASTEXITCODE -eq 0)
}finally{Pop-Location}
if(-not $workerReady){
  Push-Location (Join-Path $worker 'gps-worker')
  try{
    Invoke-Checked 'npx.cmd' @('--yes','wrangler@4','deploy','--env','eta-qa')
  }finally{Pop-Location}
  Push-Location $worker
  try{
    Invoke-Checked 'node.exe' @('scripts/probe-eta-qa-deployment.mjs')
  }finally{Pop-Location}
}
# Somente canal preview, projeto explicito e config contendo apenas Hosting.
Push-Location $package
try{
  Invoke-Checked 'firebase.cmd' @('hosting:channel:deploy','homologacao','--project','hubufmg','--config','firebase.json','--expires','7d','--non-interactive')
}finally{Pop-Location}
# Confirmar o HTML publicado contra o artefato, sem tocar em dados reais.
foreach($entry in @(@{file='index.html';url='/'},@{file='interno\index.html';url='/interno'},@{file='assets\festas.js';url='/assets/festas.js'},@{file='assets\app.js';url='/assets/app.js'},@{file='assets\styles.css';url='/assets/styles.css'})){
  $local=Get-Content -LiteralPath (Join-Path $public $entry.file) -Raw -Encoding UTF8
  $response=Invoke-WebRequest -Uri ($preview+$entry.url+'?release='+$hubSha) -UseBasicParsing -TimeoutSec 30
  $remote=[Text.Encoding]::UTF8.GetString($response.RawContentStream.ToArray())
  if($remote.Trim() -ne $local.Trim()){throw "Preview divergente: $($entry.file). Producao bloqueada."}
}
$remoteManifest=Invoke-RestMethod -Uri ($preview+'/externo/catalog/manifest.json') -TimeoutSec 30
if($remoteManifest.gtfsVersion -ne $manifest.gtfsVersion){throw 'Catalogo do preview divergente.'}
Write-Host "HOMOLOGACAO_PUBLICADA_VERIFICADA: $preview"
Write-Host 'Falta aceite visual e funcional do usuario. Nenhuma publicacao live foi executada.'
)][string]$ExpectedHubSha,[switch]$Apply)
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

$root=Join-Path ([IO.Path]::GetTempPath()) ('hub-qa-'+[guid]::NewGuid().ToString('N'))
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
Write-Host "Pacote validado e preparado em: $package"
if(-not $Apply){
  Write-Host 'PRECHECK_OK - sem deploy. Execute com -Apply somente para publicar a homologacao.'
  return
}
if(-not(Get-Command firebase.cmd -ErrorAction SilentlyContinue)){throw 'Instale Firebase CLI e autentique com firebase login.'}
# Garantir que o canal existente tem o mesmo hostname permitido pelo Worker.
Push-Location $package
try{
  $channels=(& firebase.cmd hosting:channel:list --project hubufmg --config firebase.json --json)
  if($LASTEXITCODE -ne 0){throw 'Nao foi possivel listar os canais do projeto hubufmg.'}
}finally{Pop-Location}
if(($channels -join "`n") -notmatch [regex]::Escape($preview)){throw 'Canal homologacao esperado nao encontrado; nao criar um novo canal com CORS divergente.'}
# Fixar Worker em checkout novo; nenhuma alteracao em repositorios locais.
Invoke-Checked 'git.exe' @('clone','--no-checkout','--filter=blob:none',$workerRepo,$worker)
Invoke-Checked 'git.exe' @('-C',$worker,'fetch','--depth','1','origin',$workerSha)
Invoke-Checked 'git.exe' @('-C',$worker,'checkout','--detach',$workerSha)
$actual=(& git.exe -C $worker rev-parse HEAD)
if($LASTEXITCODE -ne 0 -or $actual.Trim() -ne $workerSha){throw 'Worker SHA divergente.'}
$workerConfig=Get-Content -LiteralPath (Join-Path $worker 'gps-worker\wrangler.toml') -Raw
if($workerConfig -notmatch '\[env\.eta-qa\]' -or $workerConfig -notmatch 'name\s*=\s*"externo-bh-gps-eta-qa"'){throw 'Ambiente QA incorreto.'}
# Se o Worker QA ja estiver validado, nao republicar desnecessariamente.
Push-Location $worker
try{
  $env:ETA_QA_ORIGIN=$preview
  & node.exe scripts/probe-eta-qa-deployment.mjs
  $workerReady=($LASTEXITCODE -eq 0)
}finally{Pop-Location}
if(-not $workerReady){
  Push-Location (Join-Path $worker 'gps-worker')
  try{
    Invoke-Checked 'npx.cmd' @('--yes','wrangler@4','deploy','--env','eta-qa')
  }finally{Pop-Location}
  Push-Location $worker
  try{
    Invoke-Checked 'node.exe' @('scripts/probe-eta-qa-deployment.mjs')
  }finally{Pop-Location}
}
# Somente canal preview, projeto explicito e config contendo apenas Hosting.
Push-Location $package
try{
  Invoke-Checked 'firebase.cmd' @('hosting:channel:deploy','homologacao','--project','hubufmg','--config','firebase.json','--expires','7d','--non-interactive')
}finally{Pop-Location}
# Confirmar o HTML publicado contra o artefato, sem tocar em dados reais.
foreach($entry in @(@{file='index.html';url='/'},@{file='interno\index.html';url='/interno'},@{file='assets\festas.js';url='/assets/festas.js'},@{file='assets\app.js';url='/assets/app.js'},@{file='assets\styles.css';url='/assets/styles.css'})){
  $local=Get-Content -LiteralPath (Join-Path $public $entry.file) -Raw -Encoding UTF8
  $response=Invoke-WebRequest -Uri ($preview+$entry.url+'?release='+$hubSha) -UseBasicParsing -TimeoutSec 30
  $remote=[Text.Encoding]::UTF8.GetString($response.RawContentStream.ToArray())
  if($remote.Trim() -ne $local.Trim()){throw "Preview divergente: $($entry.file). Producao bloqueada."}
}
$remoteManifest=Invoke-RestMethod -Uri ($preview+'/externo/catalog/manifest.json') -TimeoutSec 30
if($remoteManifest.gtfsVersion -ne $manifest.gtfsVersion){throw 'Catalogo do preview divergente.'}
Write-Host "HOMOLOGACAO_PUBLICADA_VERIFICADA: $preview"
Write-Host 'Falta aceite visual e funcional do usuario. Nenhuma publicacao live foi executada.'
){throw 'Proveniencia do pacote divergente.'}
$sourceRun=$Matches[1]
$sourceInfo=(& gh.exe api "repos/uaibrain-lab/onibusexternobh/actions/runs/$sourceRun" | ConvertFrom-Json)
if($LASTEXITCODE -ne 0 -or $sourceInfo.conclusion -ne 'success' -or $sourceInfo.name -ne 'Externo BH V1 - pacote municipal para Hub (sem deploy)'){throw 'Pacote externo sem CI aprovada.'}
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
Write-Host "Pacote validado e preparado em: $package"
if(-not $Apply){
  Write-Host 'PRECHECK_OK - sem deploy. Execute com -Apply somente para publicar a homologacao.'
  return
}
if(-not(Get-Command firebase.cmd -ErrorAction SilentlyContinue)){throw 'Instale Firebase CLI e autentique com firebase login.'}
# Garantir que o canal existente tem o mesmo hostname permitido pelo Worker.
Push-Location $package
try{
  $channels=(& firebase.cmd hosting:channel:list --project hubufmg --config firebase.json --json)
  if($LASTEXITCODE -ne 0){throw 'Nao foi possivel listar os canais do projeto hubufmg.'}
}finally{Pop-Location}
if(($channels -join "`n") -notmatch [regex]::Escape($preview)){throw 'Canal homologacao esperado nao encontrado; nao criar um novo canal com CORS divergente.'}
# Fixar Worker em checkout novo; nenhuma alteracao em repositorios locais.
Invoke-Checked 'git.exe' @('clone','--no-checkout','--filter=blob:none',$workerRepo,$worker)
Invoke-Checked 'git.exe' @('-C',$worker,'fetch','--depth','1','origin',$workerSha)
Invoke-Checked 'git.exe' @('-C',$worker,'checkout','--detach',$workerSha)
$actual=(& git.exe -C $worker rev-parse HEAD)
if($LASTEXITCODE -ne 0 -or $actual.Trim() -ne $workerSha){throw 'Worker SHA divergente.'}
$workerConfig=Get-Content -LiteralPath (Join-Path $worker 'gps-worker\wrangler.toml') -Raw
if($workerConfig -notmatch '\[env\.eta-qa\]' -or $workerConfig -notmatch 'name\s*=\s*"externo-bh-gps-eta-qa"'){throw 'Ambiente QA incorreto.'}
# Se o Worker QA ja estiver validado, nao republicar desnecessariamente.
Push-Location $worker
try{
  $env:ETA_QA_ORIGIN=$preview
  & node.exe scripts/probe-eta-qa-deployment.mjs
  $workerReady=($LASTEXITCODE -eq 0)
}finally{Pop-Location}
if(-not $workerReady){
  Push-Location (Join-Path $worker 'gps-worker')
  try{
    Invoke-Checked 'npx.cmd' @('--yes','wrangler@4','deploy','--env','eta-qa')
  }finally{Pop-Location}
  Push-Location $worker
  try{
    Invoke-Checked 'node.exe' @('scripts/probe-eta-qa-deployment.mjs')
  }finally{Pop-Location}
}
# Somente canal preview, projeto explicito e config contendo apenas Hosting.
Push-Location $package
try{
  Invoke-Checked 'firebase.cmd' @('hosting:channel:deploy','homologacao','--project','hubufmg','--config','firebase.json','--expires','7d','--non-interactive')
}finally{Pop-Location}
# Confirmar o HTML publicado contra o artefato, sem tocar em dados reais.
foreach($entry in @(@{file='index.html';url='/'},@{file='interno\index.html';url='/interno'},@{file='assets\festas.js';url='/assets/festas.js'},@{file='assets\app.js';url='/assets/app.js'},@{file='assets\styles.css';url='/assets/styles.css'})){
  $local=Get-Content -LiteralPath (Join-Path $public $entry.file) -Raw -Encoding UTF8
  $response=Invoke-WebRequest -Uri ($preview+$entry.url+'?release='+$hubSha) -UseBasicParsing -TimeoutSec 30
  $remote=[Text.Encoding]::UTF8.GetString($response.RawContentStream.ToArray())
  if($remote.Trim() -ne $local.Trim()){throw "Preview divergente: $($entry.file). Producao bloqueada."}
}
$remoteManifest=Invoke-RestMethod -Uri ($preview+'/externo/catalog/manifest.json') -TimeoutSec 30
if($remoteManifest.gtfsVersion -ne $manifest.gtfsVersion){throw 'Catalogo do preview divergente.'}
Write-Host "HOMOLOGACAO_PUBLICADA_VERIFICADA: $preview"
Write-Host 'Falta aceite visual e funcional do usuario. Nenhuma publicacao live foi executada.'
)][string]$RunId,[Parameter(Mandatory=$true)][ValidatePattern('^[0-9a-f]{40}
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

$root=Join-Path ([IO.Path]::GetTempPath()) ('hub-qa-'+[guid]::NewGuid().ToString('N'))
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
Write-Host "Pacote validado e preparado em: $package"
if(-not $Apply){
  Write-Host 'PRECHECK_OK - sem deploy. Execute com -Apply somente para publicar a homologacao.'
  return
}
if(-not(Get-Command firebase.cmd -ErrorAction SilentlyContinue)){throw 'Instale Firebase CLI e autentique com firebase login.'}
# Garantir que o canal existente tem o mesmo hostname permitido pelo Worker.
Push-Location $package
try{
  $channels=(& firebase.cmd hosting:channel:list --project hubufmg --config firebase.json --json)
  if($LASTEXITCODE -ne 0){throw 'Nao foi possivel listar os canais do projeto hubufmg.'}
}finally{Pop-Location}
if(($channels -join "`n") -notmatch [regex]::Escape($preview)){throw 'Canal homologacao esperado nao encontrado; nao criar um novo canal com CORS divergente.'}
# Fixar Worker em checkout novo; nenhuma alteracao em repositorios locais.
Invoke-Checked 'git.exe' @('clone','--no-checkout','--filter=blob:none',$workerRepo,$worker)
Invoke-Checked 'git.exe' @('-C',$worker,'fetch','--depth','1','origin',$workerSha)
Invoke-Checked 'git.exe' @('-C',$worker,'checkout','--detach',$workerSha)
$actual=(& git.exe -C $worker rev-parse HEAD)
if($LASTEXITCODE -ne 0 -or $actual.Trim() -ne $workerSha){throw 'Worker SHA divergente.'}
$workerConfig=Get-Content -LiteralPath (Join-Path $worker 'gps-worker\wrangler.toml') -Raw
if($workerConfig -notmatch '\[env\.eta-qa\]' -or $workerConfig -notmatch 'name\s*=\s*"externo-bh-gps-eta-qa"'){throw 'Ambiente QA incorreto.'}
# Se o Worker QA ja estiver validado, nao republicar desnecessariamente.
Push-Location $worker
try{
  $env:ETA_QA_ORIGIN=$preview
  & node.exe scripts/probe-eta-qa-deployment.mjs
  $workerReady=($LASTEXITCODE -eq 0)
}finally{Pop-Location}
if(-not $workerReady){
  Push-Location (Join-Path $worker 'gps-worker')
  try{
    Invoke-Checked 'npx.cmd' @('--yes','wrangler@4','deploy','--env','eta-qa')
  }finally{Pop-Location}
  Push-Location $worker
  try{
    Invoke-Checked 'node.exe' @('scripts/probe-eta-qa-deployment.mjs')
  }finally{Pop-Location}
}
# Somente canal preview, projeto explicito e config contendo apenas Hosting.
Push-Location $package
try{
  Invoke-Checked 'firebase.cmd' @('hosting:channel:deploy','homologacao','--project','hubufmg','--config','firebase.json','--expires','7d','--non-interactive')
}finally{Pop-Location}
# Confirmar o HTML publicado contra o artefato, sem tocar em dados reais.
foreach($entry in @(@{file='index.html';url='/'},@{file='interno\index.html';url='/interno'},@{file='assets\festas.js';url='/assets/festas.js'},@{file='assets\app.js';url='/assets/app.js'},@{file='assets\styles.css';url='/assets/styles.css'})){
  $local=Get-Content -LiteralPath (Join-Path $public $entry.file) -Raw -Encoding UTF8
  $response=Invoke-WebRequest -Uri ($preview+$entry.url+'?release='+$hubSha) -UseBasicParsing -TimeoutSec 30
  $remote=[Text.Encoding]::UTF8.GetString($response.RawContentStream.ToArray())
  if($remote.Trim() -ne $local.Trim()){throw "Preview divergente: $($entry.file). Producao bloqueada."}
}
$remoteManifest=Invoke-RestMethod -Uri ($preview+'/externo/catalog/manifest.json') -TimeoutSec 30
if($remoteManifest.gtfsVersion -ne $manifest.gtfsVersion){throw 'Catalogo do preview divergente.'}
Write-Host "HOMOLOGACAO_PUBLICADA_VERIFICADA: $preview"
Write-Host 'Falta aceite visual e funcional do usuario. Nenhuma publicacao live foi executada.'
)][string]$ExpectedHubSha,[switch]$Apply)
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

$root=Join-Path ([IO.Path]::GetTempPath()) ('hub-qa-'+[guid]::NewGuid().ToString('N'))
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
Write-Host "Pacote validado e preparado em: $package"
if(-not $Apply){
  Write-Host 'PRECHECK_OK - sem deploy. Execute com -Apply somente para publicar a homologacao.'
  return
}
if(-not(Get-Command firebase.cmd -ErrorAction SilentlyContinue)){throw 'Instale Firebase CLI e autentique com firebase login.'}
# Garantir que o canal existente tem o mesmo hostname permitido pelo Worker.
Push-Location $package
try{
  $channels=(& firebase.cmd hosting:channel:list --project hubufmg --config firebase.json --json)
  if($LASTEXITCODE -ne 0){throw 'Nao foi possivel listar os canais do projeto hubufmg.'}
}finally{Pop-Location}
if(($channels -join "`n") -notmatch [regex]::Escape($preview)){throw 'Canal homologacao esperado nao encontrado; nao criar um novo canal com CORS divergente.'}
# Fixar Worker em checkout novo; nenhuma alteracao em repositorios locais.
Invoke-Checked 'git.exe' @('clone','--no-checkout','--filter=blob:none',$workerRepo,$worker)
Invoke-Checked 'git.exe' @('-C',$worker,'fetch','--depth','1','origin',$workerSha)
Invoke-Checked 'git.exe' @('-C',$worker,'checkout','--detach',$workerSha)
$actual=(& git.exe -C $worker rev-parse HEAD)
if($LASTEXITCODE -ne 0 -or $actual.Trim() -ne $workerSha){throw 'Worker SHA divergente.'}
$workerConfig=Get-Content -LiteralPath (Join-Path $worker 'gps-worker\wrangler.toml') -Raw
if($workerConfig -notmatch '\[env\.eta-qa\]' -or $workerConfig -notmatch 'name\s*=\s*"externo-bh-gps-eta-qa"'){throw 'Ambiente QA incorreto.'}
# Se o Worker QA ja estiver validado, nao republicar desnecessariamente.
Push-Location $worker
try{
  $env:ETA_QA_ORIGIN=$preview
  & node.exe scripts/probe-eta-qa-deployment.mjs
  $workerReady=($LASTEXITCODE -eq 0)
}finally{Pop-Location}
if(-not $workerReady){
  Push-Location (Join-Path $worker 'gps-worker')
  try{
    Invoke-Checked 'npx.cmd' @('--yes','wrangler@4','deploy','--env','eta-qa')
  }finally{Pop-Location}
  Push-Location $worker
  try{
    Invoke-Checked 'node.exe' @('scripts/probe-eta-qa-deployment.mjs')
  }finally{Pop-Location}
}
# Somente canal preview, projeto explicito e config contendo apenas Hosting.
Push-Location $package
try{
  Invoke-Checked 'firebase.cmd' @('hosting:channel:deploy','homologacao','--project','hubufmg','--config','firebase.json','--expires','7d','--non-interactive')
}finally{Pop-Location}
# Confirmar o HTML publicado contra o artefato, sem tocar em dados reais.
foreach($entry in @(@{file='index.html';url='/'},@{file='interno\index.html';url='/interno'},@{file='assets\festas.js';url='/assets/festas.js'},@{file='assets\app.js';url='/assets/app.js'},@{file='assets\styles.css';url='/assets/styles.css'})){
  $local=Get-Content -LiteralPath (Join-Path $public $entry.file) -Raw -Encoding UTF8
  $response=Invoke-WebRequest -Uri ($preview+$entry.url+'?release='+$hubSha) -UseBasicParsing -TimeoutSec 30
  $remote=[Text.Encoding]::UTF8.GetString($response.RawContentStream.ToArray())
  if($remote.Trim() -ne $local.Trim()){throw "Preview divergente: $($entry.file). Producao bloqueada."}
}
$remoteManifest=Invoke-RestMethod -Uri ($preview+'/externo/catalog/manifest.json') -TimeoutSec 30
if($remoteManifest.gtfsVersion -ne $manifest.gtfsVersion){throw 'Catalogo do preview divergente.'}
Write-Host "HOMOLOGACAO_PUBLICADA_VERIFICADA: $preview"
Write-Host 'Falta aceite visual e funcional do usuario. Nenhuma publicacao live foi executada.'
 -or $day -gt $manifest.feedEndDate -or
   $day -lt $manifest.feedStartDate -or -not $qa.liveTripJoinValidated){throw 'GTFS nao aprovado ou fora da validade.'}
foreach($dir in @('arrivals','rt-trips')){
  $folder=Join-Path $public "externo\catalog\$dir"
  foreach($i in 0..255){
    $file=Join-Path $folder ('{0:x2}.json.gz' -f $i)
    if(-not(Test-Path -LiteralPath $file -PathType Leaf) -or (Get-Item -LiteralPath $file).Length -eq 0){throw "Shard ausente: $file"}
  }
}
Write-Host "Pacote validado e preparado em: $package"
if(-not $Apply){
  Write-Host 'PRECHECK_OK - sem deploy. Execute com -Apply somente para publicar a homologacao.'
  return
}
if(-not(Get-Command firebase.cmd -ErrorAction SilentlyContinue)){throw 'Instale Firebase CLI e autentique com firebase login.'}
# Garantir que o canal existente tem o mesmo hostname permitido pelo Worker.
Push-Location $package
try{
  $channels=(& firebase.cmd hosting:channel:list --project hubufmg --config firebase.json --json)
  if($LASTEXITCODE -ne 0){throw 'Nao foi possivel listar os canais do projeto hubufmg.'}
}finally{Pop-Location}
if(($channels -join "`n") -notmatch [regex]::Escape($preview)){throw 'Canal homologacao esperado nao encontrado; nao criar um novo canal com CORS divergente.'}
# Fixar Worker em checkout novo; nenhuma alteracao em repositorios locais.
Invoke-Checked 'git.exe' @('clone','--no-checkout','--filter=blob:none',$workerRepo,$worker)
Invoke-Checked 'git.exe' @('-C',$worker,'fetch','--depth','1','origin',$workerSha)
Invoke-Checked 'git.exe' @('-C',$worker,'checkout','--detach',$workerSha)
$actual=(& git.exe -C $worker rev-parse HEAD)
if($LASTEXITCODE -ne 0 -or $actual.Trim() -ne $workerSha){throw 'Worker SHA divergente.'}
$workerConfig=Get-Content -LiteralPath (Join-Path $worker 'gps-worker\wrangler.toml') -Raw
if($workerConfig -notmatch '\[env\.eta-qa\]' -or $workerConfig -notmatch 'name\s*=\s*"externo-bh-gps-eta-qa"'){throw 'Ambiente QA incorreto.'}
# Se o Worker QA ja estiver validado, nao republicar desnecessariamente.
Push-Location $worker
try{
  $env:ETA_QA_ORIGIN=$preview
  & node.exe scripts/probe-eta-qa-deployment.mjs
  $workerReady=($LASTEXITCODE -eq 0)
}finally{Pop-Location}
if(-not $workerReady){
  Push-Location (Join-Path $worker 'gps-worker')
  try{
    Invoke-Checked 'npx.cmd' @('--yes','wrangler@4','deploy','--env','eta-qa')
  }finally{Pop-Location}
  Push-Location $worker
  try{
    Invoke-Checked 'node.exe' @('scripts/probe-eta-qa-deployment.mjs')
  }finally{Pop-Location}
}
# Somente canal preview, projeto explicito e config contendo apenas Hosting.
Push-Location $package
try{
  Invoke-Checked 'firebase.cmd' @('hosting:channel:deploy','homologacao','--project','hubufmg','--config','firebase.json','--expires','7d','--non-interactive')
}finally{Pop-Location}
# Confirmar o HTML publicado contra o artefato, sem tocar em dados reais.
foreach($entry in @(@{file='index.html';url='/'},@{file='interno\index.html';url='/interno'},@{file='assets\festas.js';url='/assets/festas.js'},@{file='assets\app.js';url='/assets/app.js'},@{file='assets\styles.css';url='/assets/styles.css'})){
  $local=Get-Content -LiteralPath (Join-Path $public $entry.file) -Raw -Encoding UTF8
  $response=Invoke-WebRequest -Uri ($preview+$entry.url+'?release='+$hubSha) -UseBasicParsing -TimeoutSec 30
  $remote=[Text.Encoding]::UTF8.GetString($response.RawContentStream.ToArray())
  if($remote.Trim() -ne $local.Trim()){throw "Preview divergente: $($entry.file). Producao bloqueada."}
}
$remoteManifest=Invoke-RestMethod -Uri ($preview+'/externo/catalog/manifest.json') -TimeoutSec 30
if($remoteManifest.gtfsVersion -ne $manifest.gtfsVersion){throw 'Catalogo do preview divergente.'}
Write-Host "HOMOLOGACAO_PUBLICADA_VERIFICADA: $preview"
Write-Host 'Falta aceite visual e funcional do usuario. Nenhuma publicacao live foi executada.'
)][string]$RunId,[Parameter(Mandatory=$true)][ValidatePattern('^[0-9a-f]{40}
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

$root=Join-Path ([IO.Path]::GetTempPath()) ('hub-qa-'+[guid]::NewGuid().ToString('N'))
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
Write-Host "Pacote validado e preparado em: $package"
if(-not $Apply){
  Write-Host 'PRECHECK_OK - sem deploy. Execute com -Apply somente para publicar a homologacao.'
  return
}
if(-not(Get-Command firebase.cmd -ErrorAction SilentlyContinue)){throw 'Instale Firebase CLI e autentique com firebase login.'}
# Garantir que o canal existente tem o mesmo hostname permitido pelo Worker.
Push-Location $package
try{
  $channels=(& firebase.cmd hosting:channel:list --project hubufmg --config firebase.json --json)
  if($LASTEXITCODE -ne 0){throw 'Nao foi possivel listar os canais do projeto hubufmg.'}
}finally{Pop-Location}
if(($channels -join "`n") -notmatch [regex]::Escape($preview)){throw 'Canal homologacao esperado nao encontrado; nao criar um novo canal com CORS divergente.'}
# Fixar Worker em checkout novo; nenhuma alteracao em repositorios locais.
Invoke-Checked 'git.exe' @('clone','--no-checkout','--filter=blob:none',$workerRepo,$worker)
Invoke-Checked 'git.exe' @('-C',$worker,'fetch','--depth','1','origin',$workerSha)
Invoke-Checked 'git.exe' @('-C',$worker,'checkout','--detach',$workerSha)
$actual=(& git.exe -C $worker rev-parse HEAD)
if($LASTEXITCODE -ne 0 -or $actual.Trim() -ne $workerSha){throw 'Worker SHA divergente.'}
$workerConfig=Get-Content -LiteralPath (Join-Path $worker 'gps-worker\wrangler.toml') -Raw
if($workerConfig -notmatch '\[env\.eta-qa\]' -or $workerConfig -notmatch 'name\s*=\s*"externo-bh-gps-eta-qa"'){throw 'Ambiente QA incorreto.'}
# Se o Worker QA ja estiver validado, nao republicar desnecessariamente.
Push-Location $worker
try{
  $env:ETA_QA_ORIGIN=$preview
  & node.exe scripts/probe-eta-qa-deployment.mjs
  $workerReady=($LASTEXITCODE -eq 0)
}finally{Pop-Location}
if(-not $workerReady){
  Push-Location (Join-Path $worker 'gps-worker')
  try{
    Invoke-Checked 'npx.cmd' @('--yes','wrangler@4','deploy','--env','eta-qa')
  }finally{Pop-Location}
  Push-Location $worker
  try{
    Invoke-Checked 'node.exe' @('scripts/probe-eta-qa-deployment.mjs')
  }finally{Pop-Location}
}
# Somente canal preview, projeto explicito e config contendo apenas Hosting.
Push-Location $package
try{
  Invoke-Checked 'firebase.cmd' @('hosting:channel:deploy','homologacao','--project','hubufmg','--config','firebase.json','--expires','7d','--non-interactive')
}finally{Pop-Location}
# Confirmar o HTML publicado contra o artefato, sem tocar em dados reais.
foreach($entry in @(@{file='index.html';url='/'},@{file='interno\index.html';url='/interno'},@{file='assets\festas.js';url='/assets/festas.js'},@{file='assets\app.js';url='/assets/app.js'},@{file='assets\styles.css';url='/assets/styles.css'})){
  $local=Get-Content -LiteralPath (Join-Path $public $entry.file) -Raw -Encoding UTF8
  $response=Invoke-WebRequest -Uri ($preview+$entry.url+'?release='+$hubSha) -UseBasicParsing -TimeoutSec 30
  $remote=[Text.Encoding]::UTF8.GetString($response.RawContentStream.ToArray())
  if($remote.Trim() -ne $local.Trim()){throw "Preview divergente: $($entry.file). Producao bloqueada."}
}
$remoteManifest=Invoke-RestMethod -Uri ($preview+'/externo/catalog/manifest.json') -TimeoutSec 30
if($remoteManifest.gtfsVersion -ne $manifest.gtfsVersion){throw 'Catalogo do preview divergente.'}
Write-Host "HOMOLOGACAO_PUBLICADA_VERIFICADA: $preview"
Write-Host 'Falta aceite visual e funcional do usuario. Nenhuma publicacao live foi executada.'
)][string]$ExpectedHubSha,[switch]$Apply)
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

$root=Join-Path ([IO.Path]::GetTempPath()) ('hub-qa-'+[guid]::NewGuid().ToString('N'))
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
Write-Host "Pacote validado e preparado em: $package"
if(-not $Apply){
  Write-Host 'PRECHECK_OK - sem deploy. Execute com -Apply somente para publicar a homologacao.'
  return
}
if(-not(Get-Command firebase.cmd -ErrorAction SilentlyContinue)){throw 'Instale Firebase CLI e autentique com firebase login.'}
# Garantir que o canal existente tem o mesmo hostname permitido pelo Worker.
Push-Location $package
try{
  $channels=(& firebase.cmd hosting:channel:list --project hubufmg --config firebase.json --json)
  if($LASTEXITCODE -ne 0){throw 'Nao foi possivel listar os canais do projeto hubufmg.'}
}finally{Pop-Location}
if(($channels -join "`n") -notmatch [regex]::Escape($preview)){throw 'Canal homologacao esperado nao encontrado; nao criar um novo canal com CORS divergente.'}
# Fixar Worker em checkout novo; nenhuma alteracao em repositorios locais.
Invoke-Checked 'git.exe' @('clone','--no-checkout','--filter=blob:none',$workerRepo,$worker)
Invoke-Checked 'git.exe' @('-C',$worker,'fetch','--depth','1','origin',$workerSha)
Invoke-Checked 'git.exe' @('-C',$worker,'checkout','--detach',$workerSha)
$actual=(& git.exe -C $worker rev-parse HEAD)
if($LASTEXITCODE -ne 0 -or $actual.Trim() -ne $workerSha){throw 'Worker SHA divergente.'}
$workerConfig=Get-Content -LiteralPath (Join-Path $worker 'gps-worker\wrangler.toml') -Raw
if($workerConfig -notmatch '\[env\.eta-qa\]' -or $workerConfig -notmatch 'name\s*=\s*"externo-bh-gps-eta-qa"'){throw 'Ambiente QA incorreto.'}
# Se o Worker QA ja estiver validado, nao republicar desnecessariamente.
Push-Location $worker
try{
  $env:ETA_QA_ORIGIN=$preview
  & node.exe scripts/probe-eta-qa-deployment.mjs
  $workerReady=($LASTEXITCODE -eq 0)
}finally{Pop-Location}
if(-not $workerReady){
  Push-Location (Join-Path $worker 'gps-worker')
  try{
    Invoke-Checked 'npx.cmd' @('--yes','wrangler@4','deploy','--env','eta-qa')
  }finally{Pop-Location}
  Push-Location $worker
  try{
    Invoke-Checked 'node.exe' @('scripts/probe-eta-qa-deployment.mjs')
  }finally{Pop-Location}
}
# Somente canal preview, projeto explicito e config contendo apenas Hosting.
Push-Location $package
try{
  Invoke-Checked 'firebase.cmd' @('hosting:channel:deploy','homologacao','--project','hubufmg','--config','firebase.json','--expires','7d','--non-interactive')
}finally{Pop-Location}
# Confirmar o HTML publicado contra o artefato, sem tocar em dados reais.
foreach($entry in @(@{file='index.html';url='/'},@{file='interno\index.html';url='/interno'},@{file='assets\festas.js';url='/assets/festas.js'},@{file='assets\app.js';url='/assets/app.js'},@{file='assets\styles.css';url='/assets/styles.css'})){
  $local=Get-Content -LiteralPath (Join-Path $public $entry.file) -Raw -Encoding UTF8
  $response=Invoke-WebRequest -Uri ($preview+$entry.url+'?release='+$hubSha) -UseBasicParsing -TimeoutSec 30
  $remote=[Text.Encoding]::UTF8.GetString($response.RawContentStream.ToArray())
  if($remote.Trim() -ne $local.Trim()){throw "Preview divergente: $($entry.file). Producao bloqueada."}
}
$remoteManifest=Invoke-RestMethod -Uri ($preview+'/externo/catalog/manifest.json') -TimeoutSec 30
if($remoteManifest.gtfsVersion -ne $manifest.gtfsVersion){throw 'Catalogo do preview divergente.'}
Write-Host "HOMOLOGACAO_PUBLICADA_VERIFICADA: $preview"
Write-Host 'Falta aceite visual e funcional do usuario. Nenhuma publicacao live foi executada.'
){throw 'Proveniencia do pacote divergente.'}
$sourceRun=$Matches[1]
$sourceInfo=(& gh.exe api "repos/uaibrain-lab/onibusexternobh/actions/runs/$sourceRun" | ConvertFrom-Json)
if($LASTEXITCODE -ne 0 -or $sourceInfo.conclusion -ne 'success' -or $sourceInfo.name -ne 'Externo BH V1 - pacote municipal para Hub (sem deploy)'){throw 'Pacote externo sem CI aprovada.'}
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
Write-Host "Pacote validado e preparado em: $package"
if(-not $Apply){
  Write-Host 'PRECHECK_OK - sem deploy. Execute com -Apply somente para publicar a homologacao.'
  return
}
if(-not(Get-Command firebase.cmd -ErrorAction SilentlyContinue)){throw 'Instale Firebase CLI e autentique com firebase login.'}
# Garantir que o canal existente tem o mesmo hostname permitido pelo Worker.
Push-Location $package
try{
  $channels=(& firebase.cmd hosting:channel:list --project hubufmg --config firebase.json --json)
  if($LASTEXITCODE -ne 0){throw 'Nao foi possivel listar os canais do projeto hubufmg.'}
}finally{Pop-Location}
if(($channels -join "`n") -notmatch [regex]::Escape($preview)){throw 'Canal homologacao esperado nao encontrado; nao criar um novo canal com CORS divergente.'}
# Fixar Worker em checkout novo; nenhuma alteracao em repositorios locais.
Invoke-Checked 'git.exe' @('clone','--no-checkout','--filter=blob:none',$workerRepo,$worker)
Invoke-Checked 'git.exe' @('-C',$worker,'fetch','--depth','1','origin',$workerSha)
Invoke-Checked 'git.exe' @('-C',$worker,'checkout','--detach',$workerSha)
$actual=(& git.exe -C $worker rev-parse HEAD)
if($LASTEXITCODE -ne 0 -or $actual.Trim() -ne $workerSha){throw 'Worker SHA divergente.'}
$workerConfig=Get-Content -LiteralPath (Join-Path $worker 'gps-worker\wrangler.toml') -Raw
if($workerConfig -notmatch '\[env\.eta-qa\]' -or $workerConfig -notmatch 'name\s*=\s*"externo-bh-gps-eta-qa"'){throw 'Ambiente QA incorreto.'}
# Se o Worker QA ja estiver validado, nao republicar desnecessariamente.
Push-Location $worker
try{
  $env:ETA_QA_ORIGIN=$preview
  & node.exe scripts/probe-eta-qa-deployment.mjs
  $workerReady=($LASTEXITCODE -eq 0)
}finally{Pop-Location}
if(-not $workerReady){
  Push-Location (Join-Path $worker 'gps-worker')
  try{
    Invoke-Checked 'npx.cmd' @('--yes','wrangler@4','deploy','--env','eta-qa')
  }finally{Pop-Location}
  Push-Location $worker
  try{
    Invoke-Checked 'node.exe' @('scripts/probe-eta-qa-deployment.mjs')
  }finally{Pop-Location}
}
# Somente canal preview, projeto explicito e config contendo apenas Hosting.
Push-Location $package
try{
  Invoke-Checked 'firebase.cmd' @('hosting:channel:deploy','homologacao','--project','hubufmg','--config','firebase.json','--expires','7d','--non-interactive')
}finally{Pop-Location}
# Confirmar o HTML publicado contra o artefato, sem tocar em dados reais.
foreach($entry in @(@{file='index.html';url='/'},@{file='interno\index.html';url='/interno'},@{file='assets\festas.js';url='/assets/festas.js'},@{file='assets\app.js';url='/assets/app.js'},@{file='assets\styles.css';url='/assets/styles.css'})){
  $local=Get-Content -LiteralPath (Join-Path $public $entry.file) -Raw -Encoding UTF8
  $response=Invoke-WebRequest -Uri ($preview+$entry.url+'?release='+$hubSha) -UseBasicParsing -TimeoutSec 30
  $remote=[Text.Encoding]::UTF8.GetString($response.RawContentStream.ToArray())
  if($remote.Trim() -ne $local.Trim()){throw "Preview divergente: $($entry.file). Producao bloqueada."}
}
$remoteManifest=Invoke-RestMethod -Uri ($preview+'/externo/catalog/manifest.json') -TimeoutSec 30
if($remoteManifest.gtfsVersion -ne $manifest.gtfsVersion){throw 'Catalogo do preview divergente.'}
Write-Host "HOMOLOGACAO_PUBLICADA_VERIFICADA: $preview"
Write-Host 'Falta aceite visual e funcional do usuario. Nenhuma publicacao live foi executada.'
)][string]$RunId,[Parameter(Mandatory=$true)][ValidatePattern('^[0-9a-f]{40}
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

$root=Join-Path ([IO.Path]::GetTempPath()) ('hub-qa-'+[guid]::NewGuid().ToString('N'))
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
Write-Host "Pacote validado e preparado em: $package"
if(-not $Apply){
  Write-Host 'PRECHECK_OK - sem deploy. Execute com -Apply somente para publicar a homologacao.'
  return
}
if(-not(Get-Command firebase.cmd -ErrorAction SilentlyContinue)){throw 'Instale Firebase CLI e autentique com firebase login.'}
# Garantir que o canal existente tem o mesmo hostname permitido pelo Worker.
Push-Location $package
try{
  $channels=(& firebase.cmd hosting:channel:list --project hubufmg --config firebase.json --json)
  if($LASTEXITCODE -ne 0){throw 'Nao foi possivel listar os canais do projeto hubufmg.'}
}finally{Pop-Location}
if(($channels -join "`n") -notmatch [regex]::Escape($preview)){throw 'Canal homologacao esperado nao encontrado; nao criar um novo canal com CORS divergente.'}
# Fixar Worker em checkout novo; nenhuma alteracao em repositorios locais.
Invoke-Checked 'git.exe' @('clone','--no-checkout','--filter=blob:none',$workerRepo,$worker)
Invoke-Checked 'git.exe' @('-C',$worker,'fetch','--depth','1','origin',$workerSha)
Invoke-Checked 'git.exe' @('-C',$worker,'checkout','--detach',$workerSha)
$actual=(& git.exe -C $worker rev-parse HEAD)
if($LASTEXITCODE -ne 0 -or $actual.Trim() -ne $workerSha){throw 'Worker SHA divergente.'}
$workerConfig=Get-Content -LiteralPath (Join-Path $worker 'gps-worker\wrangler.toml') -Raw
if($workerConfig -notmatch '\[env\.eta-qa\]' -or $workerConfig -notmatch 'name\s*=\s*"externo-bh-gps-eta-qa"'){throw 'Ambiente QA incorreto.'}
# Se o Worker QA ja estiver validado, nao republicar desnecessariamente.
Push-Location $worker
try{
  $env:ETA_QA_ORIGIN=$preview
  & node.exe scripts/probe-eta-qa-deployment.mjs
  $workerReady=($LASTEXITCODE -eq 0)
}finally{Pop-Location}
if(-not $workerReady){
  Push-Location (Join-Path $worker 'gps-worker')
  try{
    Invoke-Checked 'npx.cmd' @('--yes','wrangler@4','deploy','--env','eta-qa')
  }finally{Pop-Location}
  Push-Location $worker
  try{
    Invoke-Checked 'node.exe' @('scripts/probe-eta-qa-deployment.mjs')
  }finally{Pop-Location}
}
# Somente canal preview, projeto explicito e config contendo apenas Hosting.
Push-Location $package
try{
  Invoke-Checked 'firebase.cmd' @('hosting:channel:deploy','homologacao','--project','hubufmg','--config','firebase.json','--expires','7d','--non-interactive')
}finally{Pop-Location}
# Confirmar o HTML publicado contra o artefato, sem tocar em dados reais.
foreach($entry in @(@{file='index.html';url='/'},@{file='interno\index.html';url='/interno'},@{file='assets\festas.js';url='/assets/festas.js'},@{file='assets\app.js';url='/assets/app.js'},@{file='assets\styles.css';url='/assets/styles.css'})){
  $local=Get-Content -LiteralPath (Join-Path $public $entry.file) -Raw -Encoding UTF8
  $response=Invoke-WebRequest -Uri ($preview+$entry.url+'?release='+$hubSha) -UseBasicParsing -TimeoutSec 30
  $remote=[Text.Encoding]::UTF8.GetString($response.RawContentStream.ToArray())
  if($remote.Trim() -ne $local.Trim()){throw "Preview divergente: $($entry.file). Producao bloqueada."}
}
$remoteManifest=Invoke-RestMethod -Uri ($preview+'/externo/catalog/manifest.json') -TimeoutSec 30
if($remoteManifest.gtfsVersion -ne $manifest.gtfsVersion){throw 'Catalogo do preview divergente.'}
Write-Host "HOMOLOGACAO_PUBLICADA_VERIFICADA: $preview"
Write-Host 'Falta aceite visual e funcional do usuario. Nenhuma publicacao live foi executada.'
)][string]$ExpectedHubSha,[switch]$Apply)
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

$root=Join-Path ([IO.Path]::GetTempPath()) ('hub-qa-'+[guid]::NewGuid().ToString('N'))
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
Write-Host "Pacote validado e preparado em: $package"
if(-not $Apply){
  Write-Host 'PRECHECK_OK - sem deploy. Execute com -Apply somente para publicar a homologacao.'
  return
}
if(-not(Get-Command firebase.cmd -ErrorAction SilentlyContinue)){throw 'Instale Firebase CLI e autentique com firebase login.'}
# Garantir que o canal existente tem o mesmo hostname permitido pelo Worker.
Push-Location $package
try{
  $channels=(& firebase.cmd hosting:channel:list --project hubufmg --config firebase.json --json)
  if($LASTEXITCODE -ne 0){throw 'Nao foi possivel listar os canais do projeto hubufmg.'}
}finally{Pop-Location}
if(($channels -join "`n") -notmatch [regex]::Escape($preview)){throw 'Canal homologacao esperado nao encontrado; nao criar um novo canal com CORS divergente.'}
# Fixar Worker em checkout novo; nenhuma alteracao em repositorios locais.
Invoke-Checked 'git.exe' @('clone','--no-checkout','--filter=blob:none',$workerRepo,$worker)
Invoke-Checked 'git.exe' @('-C',$worker,'fetch','--depth','1','origin',$workerSha)
Invoke-Checked 'git.exe' @('-C',$worker,'checkout','--detach',$workerSha)
$actual=(& git.exe -C $worker rev-parse HEAD)
if($LASTEXITCODE -ne 0 -or $actual.Trim() -ne $workerSha){throw 'Worker SHA divergente.'}
$workerConfig=Get-Content -LiteralPath (Join-Path $worker 'gps-worker\wrangler.toml') -Raw
if($workerConfig -notmatch '\[env\.eta-qa\]' -or $workerConfig -notmatch 'name\s*=\s*"externo-bh-gps-eta-qa"'){throw 'Ambiente QA incorreto.'}
# Se o Worker QA ja estiver validado, nao republicar desnecessariamente.
Push-Location $worker
try{
  $env:ETA_QA_ORIGIN=$preview
  & node.exe scripts/probe-eta-qa-deployment.mjs
  $workerReady=($LASTEXITCODE -eq 0)
}finally{Pop-Location}
if(-not $workerReady){
  Push-Location (Join-Path $worker 'gps-worker')
  try{
    Invoke-Checked 'npx.cmd' @('--yes','wrangler@4','deploy','--env','eta-qa')
  }finally{Pop-Location}
  Push-Location $worker
  try{
    Invoke-Checked 'node.exe' @('scripts/probe-eta-qa-deployment.mjs')
  }finally{Pop-Location}
}
# Somente canal preview, projeto explicito e config contendo apenas Hosting.
Push-Location $package
try{
  Invoke-Checked 'firebase.cmd' @('hosting:channel:deploy','homologacao','--project','hubufmg','--config','firebase.json','--expires','7d','--non-interactive')
}finally{Pop-Location}
# Confirmar o HTML publicado contra o artefato, sem tocar em dados reais.
foreach($entry in @(@{file='index.html';url='/'},@{file='interno\index.html';url='/interno'},@{file='assets\festas.js';url='/assets/festas.js'},@{file='assets\app.js';url='/assets/app.js'},@{file='assets\styles.css';url='/assets/styles.css'})){
  $local=Get-Content -LiteralPath (Join-Path $public $entry.file) -Raw -Encoding UTF8
  $response=Invoke-WebRequest -Uri ($preview+$entry.url+'?release='+$hubSha) -UseBasicParsing -TimeoutSec 30
  $remote=[Text.Encoding]::UTF8.GetString($response.RawContentStream.ToArray())
  if($remote.Trim() -ne $local.Trim()){throw "Preview divergente: $($entry.file). Producao bloqueada."}
}
$remoteManifest=Invoke-RestMethod -Uri ($preview+'/externo/catalog/manifest.json') -TimeoutSec 30
if($remoteManifest.gtfsVersion -ne $manifest.gtfsVersion){throw 'Catalogo do preview divergente.'}
Write-Host "HOMOLOGACAO_PUBLICADA_VERIFICADA: $preview"
Write-Host 'Falta aceite visual e funcional do usuario. Nenhuma publicacao live foi executada.'
