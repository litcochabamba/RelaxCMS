<#
  Prueba los endpoints de RelaxPMS que consume RelaxWeb.

  Uso (PowerShell, desde la carpeta RelaxWeb):
    .\scripts\probar-pms.ps1
    .\scripts\probar-pms.ps1 -Url https://pms.hostalrelax.com -Guardar

  La clave (INTEGRATIONS_API_KEY) se pide por pantalla y no se escribe en
  ningun archivo. Tambien se puede pasar por la variable de entorno
  $env:PMS_KEY para no teclearla.
#>
param(
  [string]$Url = 'https://pms.hostalrelax.com',
  [switch]$Guardar
)

$ErrorActionPreference = 'Stop'
$Url = $Url.TrimEnd('/')

if ($env:PMS_KEY) {
  $Key = $env:PMS_KEY.Trim()
} else {
  $secure = Read-Host 'INTEGRATIONS_API_KEY del PMS' -AsSecureString
  $Key = [Runtime.InteropServices.Marshal]::PtrToStringAuto(
    [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure)).Trim()
}
if (-not $Key) { Write-Host 'No se ingreso ninguna clave.' -ForegroundColor Red; exit 1 }

function Invoke-Pms {
  param([string]$Path, [string]$Token)
  $headers = @{ Accept = 'application/json' }
  if ($Token) { $headers['Authorization'] = "Bearer $Token" }
  $sw = [Diagnostics.Stopwatch]::StartNew()
  $status = 0; $body = ''
  try {
    $r = Invoke-WebRequest -Uri "$Url$Path" -Headers $headers -Method Get -UseBasicParsing -TimeoutSec 30
    $status = [int]$r.StatusCode; $body = $r.Content
  } catch {
    $resp = $_.Exception.Response
    if ($resp) {
      $status = [int]$resp.StatusCode
      if ($_.ErrorDetails -and $_.ErrorDetails.Message) { $body = $_.ErrorDetails.Message }
      else {
        try { $body = (New-Object IO.StreamReader($resp.GetResponseStream())).ReadToEnd() } catch { }
      }
    } else { $body = $_.Exception.Message }
  }
  $sw.Stop()
  $json = $null
  try { $json = $body | ConvertFrom-Json } catch { }
  [pscustomobject]@{ Status = $status; Ms = $sw.ElapsedMilliseconds; Raw = $body; Json = $json }
}

function Show-Result([string]$Titulo, $R, [int]$Esperado) {
  $ok = ($R.Status -eq $Esperado)
  $color = if ($ok) { 'Green' } else { 'Red' }
  $marca = if ($ok) { 'OK ' } else { 'FALLO' }
  Write-Host ("[{0}] {1}  ->  HTTP {2} en {3} ms (esperado {4})" -f $marca, $Titulo, $R.Status, $R.Ms, $Esperado) -ForegroundColor $color
  if (-not $ok -and $R.Raw) { Write-Host ("      " + $R.Raw.Substring(0, [Math]::Min(250, $R.Raw.Length))) -ForegroundColor DarkGray }
}

$estados = @{ 0='Disponible'; 1='Ocupada'; 2='Sucia'; 3='Mantenimiento'; 4='Reservada'; 5='Fuera de servicio' }
$salida = Join-Path $PSScriptRoot 'salida-pms'
if ($Guardar -and -not (Test-Path $salida)) { New-Item -ItemType Directory -Path $salida | Out-Null }

Write-Host "`nPMS: $Url`n" -ForegroundColor Cyan

# --- Seguridad: sin clave y con clave falsa deben dar 401 ---
Write-Host '== Autenticacion ==' -ForegroundColor Cyan
foreach ($p in '/api/integrations/v1/room-catalog', '/api/integrations/v1/occupied-rooms') {
  Show-Result "$p  sin clave"   (Invoke-Pms $p $null)          401
  Show-Result "$p  clave falsa" (Invoke-Pms $p 'clave-incorrecta') 401
}

# --- 1) Catalogo: tipos de habitacion y habitaciones (incluye estado) ---
Write-Host "`n== 1) room-catalog: tipos y habitaciones ==" -ForegroundColor Cyan
$cat = Invoke-Pms '/api/integrations/v1/room-catalog' $Key
Show-Result 'room-catalog' $cat 200
if ($cat.Status -eq 200 -and $cat.Json.data) {
  $d = $cat.Json.data
  Write-Host ("   Tipos: {0}   Habitaciones: {1}   Generado: {2}" -f $d.type_count, $d.room_count, $d.generated_at)
  $conFoto = @($d.rooms | Where-Object { $_.picture_url }).Count
  Write-Host ("   Con foto: {0} de {1} (picture_url)" -f $conFoto, $d.room_count)
  Write-Host '   Tipos de habitacion:'
  $d.types | ForEach-Object { Write-Host ("     [{0}] {1}" -f $_.pms_id, $_.name) }
  Write-Host '   Habitaciones (id, nombre, tipo, capacidad, piso, estado, usable, foto):'
  $d.rooms | Select-Object pms_id, name, room_type, capacity, floor, status_label, usable, @{ n = 'foto'; e = { [bool]$_.picture_url } } | Format-Table -AutoSize | Out-String | Write-Host
  Write-Host '   Resumen por estado:'
  $d.rooms | Group-Object status_label | Sort-Object Name | ForEach-Object { Write-Host ("     {0,-18} {1}" -f $(if ($_.Name) { $_.Name } else { '(sin estado)' }), $_.Count) }
  if ($Guardar) { $cat.Raw | Out-File (Join-Path $salida 'room-catalog.json') -Encoding utf8 }
}

# --- 2) Ocupacion: habitaciones no disponibles (estadias, mantenimiento, reservas) ---
Write-Host "`n== 2) occupied-rooms: habitaciones no disponibles ==" -ForegroundColor Cyan
$occ = Invoke-Pms '/api/integrations/v1/occupied-rooms' $Key
Show-Result 'occupied-rooms' $occ 200
if ($occ.Status -eq 200 -and $occ.Json.data) {
  $d = $occ.Json.data
  Write-Host ("   No disponibles: {0}   Zona horaria: {1}   Generado: {2}" -f $d.count, $d.timezone, $d.generated_at)
  if ($d.schedule) { Write-Host ("   Horario del hotel: entrada {0} · salida {1}" -f $d.schedule.check_in, $d.schedule.check_out) }
  else { Write-Host "   Horario del hotel: (el PMS no lo mandó)" -ForegroundColor DarkYellow }
  if ($d.count -gt 0) { $d.rooms | Format-Table -AutoSize | Out-String | Write-Host }
  if ($Guardar) { $occ.Raw | Out-File (Join-Path $salida 'occupied-rooms.json') -Encoding utf8 }
}

Write-Host "`nNota: el PMS no expone precios por API (viven en rate_details y no viajan)." -ForegroundColor DarkYellow
if ($Guardar) { Write-Host "JSON guardados en $salida" -ForegroundColor DarkGray }
