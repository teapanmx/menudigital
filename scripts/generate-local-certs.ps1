<#
.SYNOPSIS
  Genera certificados SSL/TLS locales con SAN (localhost, 127.0.0.1 e IP Wi-Fi LAN)
  para probar la PWA, Service Worker y Web Bluetooth por HTTPS en Los Hotchos del Rincón.

.DESCRIPTION
  Prioriza `mkcert` (certificados confiables sin advertencias en Chrome/Android/iOS).
  Si no está instalado, usa `openssl` como respaldo (autofirmado con SAN).
#>
param(
  [string]$Domain = "",
  [switch]$InstallWingetTools
)

$ErrorActionPreference = "Stop"
$ProjectRoot = Split-Path -Parent $PSScriptRoot
$CertsDir = Join-Path $ProjectRoot "certs"
New-Item -ItemType Directory -Force -Path $CertsDir | Out-Null

$CertFile = Join-Path $CertsDir "server.crt"
$KeyFile  = Join-Path $CertsDir "server.key"

# Detectar IP LAN IPv4 activa para pruebas en celular por Wi-Fi
$LanIps = @()
try {
  $LanIps = Get-NetIPAddress -AddressFamily IPv4 -ErrorAction SilentlyContinue |
    Where-Object {
      $_.IPAddress -notlike "127.*" -and
      $_.IPAddress -notlike "169.254.*" -and
      $_.PrefixOrigin -ne "WellKnown"
    } |
    Select-Object -ExpandProperty IPAddress -Unique
} catch {
  $LanIps = @()
}

$Hosts = @("localhost", "127.0.0.1", "::1")
if ($Domain) { $Hosts += $Domain }
foreach ($ip in $LanIps) { $Hosts += $ip }
$Hosts = $Hosts | Select-Object -Unique

Write-Host ""
Write-Host "Generando certificados HTTPS para Los Hotchos del Rincon..." -ForegroundColor Yellow
Write-Host "Hosts / SAN incluidos: $($Hosts -join ', ')" -ForegroundColor Cyan

if ($InstallWingetTools -and -not (Get-Command mkcert -ErrorAction SilentlyContinue)) {
  if (Get-Command winget -ErrorAction SilentlyContinue) {
    Write-Host "Instalando mkcert con winget..." -ForegroundColor Green
    winget install --id FiloSottile.mkcert -e --source winget
  }
}

$MkcertCmd = Get-Command mkcert -ErrorAction SilentlyContinue
$MkcertExe = if ($MkcertCmd) { $MkcertCmd.Source } else {
  $found = Get-ChildItem "$env:LOCALAPPDATA\Microsoft\WinGet\Packages" -Recurse -Filter "mkcert.exe" -ErrorAction SilentlyContinue | Select-Object -First 1
  if ($found) { $found.FullName } else { $null }
}
if ($MkcertExe) {
  Write-Host "Usando mkcert (certificados confiables para PWA y Web Bluetooth)..." -ForegroundColor Green
  & $MkcertExe -install
  & $MkcertExe -cert-file $CertFile -key-file $KeyFile @Hosts

  $CaRoot = (& $MkcertExe -CAROOT).Trim()
  Write-Host ""
  Write-Host "LISTO! Certificados creados en:" -ForegroundColor Green
  Write-Host "  Certificado: $CertFile"
  Write-Host "  Clave priv.: $KeyFile"
  Write-Host "  CA raiz:     $CaRoot\rootCA.pem" -ForegroundColor Cyan
  Write-Host ""
  Write-Host "Para evitar advertencias en tu celular Android/iOS:" -ForegroundColor Yellow
  Write-Host "  Copia e instala rootCA.pem en el telefono como certificado CA de confianza."
  Write-Host "Luego ejecuta en .env: ENABLE_HTTPS=true  y arranca: npm start" -ForegroundColor Green
  exit 0
}

$OpensslCmd = Get-Command openssl -ErrorAction SilentlyContinue
if ($OpensslCmd) {
  Write-Host "Usando openssl (autofirmado SAN; valido 365 dias)..." -ForegroundColor Yellow
  $SanEntries = @()
  $dnsIdx = 1
  $ipIdx = 1
  foreach ($h in $Hosts) {
    if ($h -match '^\d+\.\d+\.\d+\.\d+$' -or $h -eq '::1') {
      $SanEntries += "IP.$ipIdx = $h"
      $ipIdx++
    } else {
      $SanEntries += "DNS.$dnsIdx = $h"
      $dnsIdx++
    }
  }

  $ConfPath = Join-Path $CertsDir "openssl-san.cnf"
  @"
[req]
default_bits = 2048
prompt = no
default_md = sha256
x509_extensions = v3_req
distinguished_name = dn

[dn]
C = MX
O = Los Hotchos del Rincon
CN = localhost

[v3_req]
subjectAltName = @alt_names
keyUsage = digitalSignature, keyEncipherment
extendedKeyUsage = serverAuth

[alt_names]
$($SanEntries -join "`n")
"@ | Set-Content -Path $ConfPath -Encoding ASCII

  & openssl req -x509 -nodes -days 365 -newkey rsa:2048 `
    -keyout $KeyFile -out $CertFile -config $ConfPath

  Remove-Item $ConfPath -Force -ErrorAction SilentlyContinue

  Write-Host ""
  Write-Host "LISTO! Certificados autofirmados creados en:" -ForegroundColor Green
  Write-Host "  Certificado: $CertFile"
  Write-Host "  Clave priv.: $KeyFile"
  Write-Host "Nota: Para PWA instalable sin advertencias en movil, instala mkcert." -ForegroundColor Yellow
  exit 0
}

Write-Host ""
Write-Host "No se encontro 'mkcert' ni 'openssl' en este equipo." -ForegroundColor Red
Write-Host "Instala mkcert (recomendado) con Windows Package Manager:" -ForegroundColor Yellow
Write-Host "  winget install FiloSottile.mkcert" -ForegroundColor Cyan
Write-Host "  winget install OpenJS.NodeJS.LTS" -ForegroundColor Cyan
Write-Host ""
Write-Host "Y despues vuelve a ejecutar:" -ForegroundColor Yellow
Write-Host "  powershell -ExecutionPolicy Bypass -File scripts\generate-local-certs.ps1" -ForegroundColor Cyan
exit 1
