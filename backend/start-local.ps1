param(
    [string]$Python = '',
    [string]$Runtime = '',
    [string]$Packages = '',
    [string]$Bind = '127.0.0.1',
    [int]$Port = 8000,
    [string]$Certificate = '',
    [string]$PrivateKey = '',
    [switch]$SkipBuild
)
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
if (!$Runtime) { $Runtime = Join-Path $PSScriptRoot '.runtime' }
$runtime = $Runtime
New-Item -Path $runtime -ItemType Directory -Force | Out-Null
if (!$Python) {
    $localPython = Join-Path $runtime 'venv\Scripts\python.exe'
    $pgPython = 'C:\Program Files\PostgreSQL\16\pgAdmin 4\python\python.exe'
    if (Test-Path -LiteralPath $localPython) { $Python = $localPython }
    elseif (Test-Path -LiteralPath $pgPython) { $Python = $pgPython }
    else { $Python = (Get-Command python.exe -ErrorAction Stop).Source }
}
if (($Certificate -and !$PrivateKey) -or ($PrivateKey -and !$Certificate)) {
    throw 'Укажите и сертификат, и его ключ.'
}
if ($Bind -notin @('127.0.0.1', 'localhost', '::1') -and !$Certificate) {
    throw 'Для доступа с телефона передайте доверенный TLS-сертификат и ключ или используйте Caddy из Compose.'
}
if ($Packages) { $env:FORUM_PACKAGE_PATH = $Packages }
$env:FORUM_FRONTEND_DIST = Join-Path $runtime 'dist'
if (!$env:FORUM_DATA_DIR) { $env:FORUM_DATA_DIR = Join-Path $runtime 'data' }
$env:FORUM_INLINE_WORKER = '1'
if (!$env:HF_HOME) { $env:HF_HOME = Join-Path $runtime 'models' }
if (!$SkipBuild) {
    Push-Location $root
    try {
        $env:VITE_FORUM_SERVER = '1'
        npm.cmd exec -- vite build --configLoader native --outDir $env:FORUM_FRONTEND_DIST
        if ($LASTEXITCODE) { throw 'Сборка фронтенда завершилась с ошибкой.' }
    } finally { Pop-Location }
}
$argsList = @((Join-Path $PSScriptRoot 'serve.py'), 'main:app', '--host', $Bind, '--port', [string]$Port)
if ($Certificate) {
    $argsList += @('--ssl-certfile', (Resolve-Path -LiteralPath $Certificate).Path,
                  '--ssl-keyfile', (Resolve-Path -LiteralPath $PrivateKey).Path)
}
Push-Location $PSScriptRoot
try { & $Python @argsList } finally { Pop-Location }
