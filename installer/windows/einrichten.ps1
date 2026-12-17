# Torball-Turniere: Einrichtung nach dem Kopieren der Dateien (vom Installer aufgerufen, mit
# Administratorrechten). ENTWURF - noch nicht auf einem echten Windows gelaufen.
#
# Was es tut, in dieser Reihenfolge:
#   0. Programmordner C:\Torball-Turniere: nur Administratoren duerfen dort etwas aendern
#   1. Datenordner %ProgramData%\Torball-Turniere mit engen Rechten
#   2. CouchDB: vorhanden pruefen, sonst das mitgelieferte MSI installieren (falls im Paket)
#   3. CouchDB fuer die App einstellen (Proxy-Anmeldung mit Geheimnis), danach Neustart
#   4. server.env schreiben (nur beim ersten Mal; ein Update laesst sie stehen)
#   5. optional Firewall-Freigabe fuer das eigene Netz
#   6. Windows-Dienst einrichten und starten, auf die App warten
#   7. Einrichtungs-Code fuer das erste Konto anzeigen und den Browser oeffnen
#
# Erfahrungen mit Windows, die hier eingebaut sind (jede hat einen Durchlauf gekostet):
#   - Dateien OHNE Byte-Order-Mark schreiben (sonst ist die erste Zeile fuer Node kein Schluessel).
#   - CouchDB nicht nach "Program Files" (MSI-Fehler 1324 ohne 8.3-Kurznamen), eigener Ordner.
#   - icacls nie mit /inheritance:r und /T ueber einen Dateibaum.
#   - Kein verzoegerter Autostart fuer den Dienst.
#   - Port nicht 3000 (Entwicklungsumgebungen), sondern ab 3200 der erste freie.
param(
    [switch]$Netzwerk,
    [switch]$Unbeaufsichtigt
)
$ErrorActionPreference = "Stop"
$SelbstInstalliert = $false
$Paket = $PSScriptRoot
$Daten = Join-Path $env:ProgramData "Torball-Turniere"
$EnvDatei = Join-Path $Daten "server.env"
$CouchUrl = "http://127.0.0.1:5984"
$CouchOrdner = "C:\Torball-Turniere\CouchDB\"

function Write-Kasten([string]$Titel, [string[]]$Zeilen) {
    Write-Host ""
    Write-Host ("=" * 70) -ForegroundColor Cyan
    Write-Host "  $Titel" -ForegroundColor Cyan
    Write-Host ("=" * 70) -ForegroundColor Cyan
    foreach ($z in $Zeilen) { Write-Host "  $z" }
    Write-Host ""
}

function New-Zufall([int]$Bytes = 24) {
    $b = New-Object byte[] $Bytes
    [System.Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($b)
    return ([Convert]::ToBase64String($b) -replace '[+/=]', '')
}

function New-EinrichtungsCode {
    # 12 Zeichen ohne verwechselbare 0/O/1/I/L, wie auf dem Server.
    $zeichen = "ABCDEFGHJKMNPQRSTUVWXYZ23456789".ToCharArray()
    $b = New-Object byte[] 12
    [System.Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($b)
    $s = -join ($b | ForEach-Object { $zeichen[$_ % $zeichen.Length] })
    return "$($s.Substring(0,4))-$($s.Substring(4,4))-$($s.Substring(8,4))"
}

function Write-OhneBom([string]$Pfad, [string]$Text) {
    [System.IO.File]::WriteAllText($Pfad, $Text, (New-Object System.Text.UTF8Encoding($false)))
}

function Test-Url([string]$Url) {
    try { Invoke-WebRequest -Uri $Url -UseBasicParsing -TimeoutSec 3 | Out-Null; return $true } catch { return $false }
}

function Invoke-Couch([string]$Methode, [string]$Pfad, $Wert, [pscredential]$Admin) {
    $pair = "$($Admin.UserName):$($Admin.GetNetworkCredential().Password)"
    $auth = "Basic " + [Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes($pair))
    $p = @{ Uri = "$CouchUrl$Pfad"; Method = $Methode; Headers = @{ Authorization = $auth }; UseBasicParsing = $true }
    if ($null -ne $Wert) { $p.Body = ($Wert | ConvertTo-Json -Compress); $p.ContentType = "application/json" }
    return Invoke-RestMethod @p
}

function Get-FreierPort([int]$Ab = 3200) {
    for ($p = $Ab; $p -lt $Ab + 100; $p++) {
        $belegt = Get-NetTCPConnection -LocalPort $p -State Listen -ErrorAction SilentlyContinue
        if (-not $belegt) { return $p }
    }
    throw "Kein freier Anschluss zwischen $Ab und $($Ab + 99) gefunden."
}

# ---------- 0. Programmordner ----------
# Ein neuer Ordner direkt unter C:\ erbt von dort "Authentifizierte Benutzer: Aendern". Dann koennte
# jedes Konto auf diesem Rechner die App oder CouchDB austauschen - und beide laufen als Dienst, CouchDB
# sogar als SYSTEM (Sicherheitspruefung 2026-12-17). Deshalb: der Ordner selbst bekommt eigene Rechte,
# alles darunter erbt sie wieder (/reset). Nie /inheritance:r mit /T ueber den Baum (siehe oben).
$Programm = "C:\Torball-Turniere"
if (-not (Test-Path $Programm)) { New-Item -ItemType Directory -Path $Programm | Out-Null }
icacls $Programm /inheritance:r /grant:r "*S-1-5-32-544:(OI)(CI)F" "*S-1-5-18:(OI)(CI)F" | Out-Null
icacls "$Programm\*" /reset /T /C /Q | Out-Null
# Die App lesen und starten duerfen alle Benutzer (Verknuepfung) und der Dienst (LocalService).
# Die Daten von CouchDB im Ordner daneben bleiben Administratoren und SYSTEM vorbehalten.
icacls $Paket /grant "*S-1-5-32-545:(OI)(CI)RX" "*S-1-5-19:(OI)(CI)RX" | Out-Null

# ---------- 1. Datenordner ----------
if (-not (Test-Path $Daten)) {
    New-Item -ItemType Directory -Path $Daten | Out-Null
    # Nur der neue, leere Ordner: Administratoren und SYSTEM voll, der Dienst (LocalService) lesen.
    icacls $Daten /inheritance:r /grant:r "*S-1-5-32-544:(OI)(CI)F" "*S-1-5-18:(OI)(CI)F" "*S-1-5-19:(OI)(CI)RX" | Out-Null
}
$Logs = Join-Path $Daten "logs"
if (-not (Test-Path $Logs)) {
    New-Item -ItemType Directory -Path $Logs | Out-Null
    icacls $Logs /grant "*S-1-5-19:(OI)(CI)M" | Out-Null
}

# ---------- 2. CouchDB ----------
$AdminDatei = Join-Path $Daten "couchdb-admin.txt"
$Admin = $null
if (Test-Path $AdminDatei) {
    $zeilen = Get-Content $AdminDatei
    $Admin = New-Object pscredential($zeilen[0], (ConvertTo-SecureString $zeilen[1] -AsPlainText -Force))
}
if (-not (Test-Url "$CouchUrl/")) {
    $msi = Get-ChildItem (Join-Path $Paket "couchdb") -Filter *.msi -ErrorAction SilentlyContinue | Select-Object -First 1
    if (-not $msi) {
        Write-Kasten "CouchDB fehlt" @(
            "Torball-Turniere speichert seine Daten in CouchDB. Auf diesem Rechner",
            "antwortet keine CouchDB, und das Paket enthaelt keinen Installer dafuer.",
            "Bitte Apache CouchDB 3.4 oder neuer installieren und Setup erneut starten.")
        exit 1
    }
    $pw = New-Zufall
    Write-Host "CouchDB wird installiert (das dauert einen Moment) ..."
    $msiArgs = @("/i", "`"$($msi.FullName)`"", "/quiet", "/norestart", "APPLICATIONFOLDER=`"$CouchOrdner`"",
              "ADMINUSER=admin", "ADMINPASSWORD=$pw", "INSTALLSERVICE=1", "/l*v", "`"$Daten\couchdb-installation.log`"")
    $proc = Start-Process msiexec.exe -ArgumentList $msiArgs -Wait -PassThru
    if ($proc.ExitCode -ne 0) { throw "CouchDB-Installation fehlgeschlagen (Code $($proc.ExitCode)), Protokoll: $Daten\couchdb-installation.log" }
    Write-OhneBom $AdminDatei "admin`n$pw`n"
    icacls $AdminDatei /inheritance:r /grant:r "*S-1-5-32-544:F" "*S-1-5-18:F" | Out-Null
    $Admin = New-Object pscredential("admin", (ConvertTo-SecureString $pw -AsPlainText -Force))
    $SelbstInstalliert = $true
    for ($i = 0; $i -lt 60 -and -not (Test-Url "$CouchUrl/"); $i++) { Start-Sleep -Seconds 1 }
}
if (-not $Admin) {
    if ($Unbeaufsichtigt) { throw "CouchDB ist vorhanden, aber ihre Admin-Zugangsdaten sind unbekannt." }
    Write-Kasten "Zugang zu CouchDB" @("Auf diesem Rechner laeuft schon eine CouchDB. Bitte ihren Admin-Zugang eingeben.")
    $Admin = Get-Credential -Message "CouchDB-Administrator"
}
# Systemdatenbanken: ohne Einrichtungsassistent fehlen sie (so erlebt).
foreach ($db in @("_users", "_replicator")) {
    try { Invoke-Couch PUT "/$db" $null $Admin | Out-Null } catch { if ($_.Exception.Response.StatusCode.value__ -ne 412) { throw } }
}

# CouchDB nur auf diesem Rechner: Sie kennt die Proxy-Anmeldung der App, im Netz haette sie nichts zu suchen.
$bind = ""
try { $bind = Invoke-Couch GET "/_node/_local/_config/chttpd/bind_address" $null $Admin } catch { }
if ($bind -notin @("127.0.0.1", "::1", "localhost")) {
    if ($SelbstInstalliert) {
        Invoke-Couch PUT "/_node/_local/_config/chttpd/bind_address" "127.0.0.1" $Admin | Out-Null
        try { Invoke-Couch POST "/_node/_local/_restart" $null $Admin | Out-Null } catch { }
        Start-Sleep -Seconds 3
        for ($i = 0; $i -lt 60 -and -not (Test-Url "$CouchUrl/"); $i++) { Start-Sleep -Seconds 1 }
    } else {
        Write-Kasten "Hinweis zu CouchDB" @(
            "Die vorhandene CouchDB ist nicht nur auf diesem Rechner erreichbar (bind_address: $bind).",
            "Torball-Turniere funktioniert trotzdem. Sicherer ist es, sie auf 127.0.0.1 zu stellen,",
            "wenn nichts anderes im Netz sie braucht.")
    }
}

# ---------- 3. Proxy-Anmeldung ----------
$handler = "{chttpd_auth, cookie_authentication_handler}, {chttpd_auth, proxy_authentication_handler}, {chttpd_auth, default_authentication_handler}"
$neustart = $false
$aktuell = Invoke-Couch GET "/_node/_local/_config/chttpd/authentication_handlers" $null $Admin
if ($aktuell -ne $handler) { Invoke-Couch PUT "/_node/_local/_config/chttpd/authentication_handlers" $handler $Admin | Out-Null; $neustart = $true }
Invoke-Couch PUT "/_node/_local/_config/chttpd_auth/proxy_use_secret" "true" $Admin | Out-Null
try { Invoke-Couch GET "/_node/_local/_config/chttpd_auth/secret" $null $Admin | Out-Null }
catch { Invoke-Couch PUT "/_node/_local/_config/chttpd_auth/secret" (New-Zufall 32) $Admin | Out-Null }
if ($neustart) {
    # CouchDB liest die Anmeldeverfahren nur beim Start.
    try { Invoke-Couch POST "/_node/_local/_restart" $null $Admin | Out-Null } catch { }
    Start-Sleep -Seconds 3
    for ($i = 0; $i -lt 60 -and -not (Test-Url "$CouchUrl/"); $i++) { Start-Sleep -Seconds 1 }
}

# ---------- 4. server.env ----------
$Code = $null
if (-not (Test-Path $EnvDatei)) {
    $Port = Get-FreierPort
    $Code = New-EinrichtungsCode
    $HostWert = if ($Netzwerk) { "0.0.0.0" } else { "127.0.0.1" }
    $text = @(
        "PORT=$Port",
        "HOST=$HostWert",
        "COUCH_URL=$CouchUrl",
        "COUCH_ADMIN_USER=$($Admin.UserName)",
        "COUCH_ADMIN_PASSWORD=`"$($Admin.GetNetworkCredential().Password)`"",
        "DB_PREFIX=tt_",
        "COOKIE_SECURE=false",
        "SETUP_CODE=$Code",
        "WEB_DIR=$(Join-Path $Paket 'app\web')"
    ) -join "`n"
    Write-OhneBom $EnvDatei "$text`n"
    Write-OhneBom (Join-Path $Daten "anschluss.txt") "$Port"
}
$Port = [int](Get-Content (Join-Path $Daten "anschluss.txt") -Raw).Trim()

# ---------- 5. Firewall ----------
if ($Netzwerk) {
    $name = "Torball-Turniere (Port $Port)"
    if (-not (Get-NetFirewallRule -DisplayName $name -ErrorAction SilentlyContinue)) {
        # Nur das eigene Netz; Profil "Any", weil Hallen-WLANs in Windows oft als oeffentlich gelten.
        New-NetFirewallRule -DisplayName $name -Direction Inbound -Protocol TCP -LocalPort $Port -RemoteAddress LocalSubnet -Profile Any -Action Allow | Out-Null
    }
}

# ---------- 6. Dienst ----------
$Dienst = Join-Path $Paket "dienst\torball-dienst.exe"
if (-not (Test-Path $Dienst)) { throw "Das Paket enthaelt keinen Dienst (torball-dienst.exe). Es wurde ohne --winsw gebaut." }
if (Get-Service -Name "TorballTurniere" -ErrorAction SilentlyContinue) {
    & $Dienst stop | Out-Host
    & $Dienst uninstall | Out-Host
}
& $Dienst install | Out-Host
& $Dienst start | Out-Host
$bereit = $false
for ($i = 0; $i -lt 120; $i++) {
    if (Test-Url "http://127.0.0.1:$Port/api/setup") { $bereit = $true; break }
    Start-Sleep -Seconds 1
}
if (-not $bereit) {
    Write-Kasten "Die App antwortet nicht" @(
        "Der Dienst wurde eingerichtet, die App meldet sich aber nicht.",
        "Hinweise stehen im Ordner $Logs.")
    exit 1
}

# ---------- 7. Erstes Konto ----------
$setup = Invoke-RestMethod -Uri "http://127.0.0.1:$Port/api/setup" -UseBasicParsing
if ($setup.needed) {
    if (-not $Code) { $Code = ((Get-Content $EnvDatei | Where-Object { $_ -like "SETUP_CODE=*" }) -replace "^SETUP_CODE=", "") }
    Write-Kasten "Fast fertig: erstes Konto anlegen" @(
        "Im Browser oeffnet sich gleich die Ersteinrichtung.",
        "Dort wird nach diesem Einrichtungs-Code gefragt:",
        "",
        "        $Code",
        "",
        "Das erste Konto wird Administrator.")
    if (-not $Unbeaufsichtigt) { Start-Process "http://localhost:$Port/" }
} else {
    Write-Kasten "Fertig" @("Torball-Turniere laeuft: http://localhost:$Port/")
}
