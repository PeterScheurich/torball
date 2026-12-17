#!/usr/bin/env bash
#
# Torball-Turniere auf einem eigenen Linux-Server einrichten oder aktualisieren.
#
#   sudo bash einrichten.sh [--adresse=https://turniere.example.org] [--port=3200] [--proxy=10.0.0.2] [--ja] (geheimnis-pruefung: erlaubt (allgemeine Beispieladresse, kein echtes Netz))
#
# --proxy: Adresse des Reverse-Proxys. Nur er darf dann sagen, von wo eine Anfrage kommt (sonst jedes
# Gerät in einem privaten Netz). Geht auch bei einer Aktualisierung; --proxy=keiner nimmt es zurück.
#
# Das Skript gehört zum Paket (scripts/baue-linux-paket.mjs) und erwartet den Ordner "app" neben sich.
# Gedacht ist es für einen Rechner, auf dem sonst nichts läuft: eine kleine virtuelle Maschine oder ein
# Container mit Debian 12/13 oder Ubuntu LTS. Findet es dort eine fremde CouchDB, bricht es ab: Die App
# braucht den Vollzugriff auf ihre Datenbank und ändert deren Anmeldung.
#
# Beim ersten Lauf richtet es alles ein, bei jedem weiteren aktualisiert es nur die App. Davor sichert
# es die Daten. Startet die neue Version nicht, kommt die alte zurück.
set -euo pipefail

HIER="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
BASIS=/opt/torball-turniere
KONF=/etc/torball-turniere
SICHERUNGEN=/var/backups/torball-turniere
DIENST=torball-turniere
BENUTZER=torball-turniere
NODE_MAJOR=24
ADMIN_DATEI="${KONF}/couchdb-admin"
ENV_DATEI="${KONF}/server.env"
COUCH_INI=/opt/couchdb/etc/local.d/90-torball.ini

fehler() { echo; echo "FEHLER: $*" >&2; exit 1; }
schritt() { echo; echo "== $* =="; }
# Nur Buchstaben und Ziffern: passt ohne Anführungszeichen in jede Konfigurationsdatei.
zufall() { openssl rand -hex "$1"; }

# Kennt dieser Rechner den Namen in der Adresse? Fängt Tippfehler und stehen gebliebene Platzhalter ab.
# Eine IP-Adresse braucht keine Auflösung. Mit --ja nur ein Hinweis, sonst eine Rückfrage.
pruefe_adresse() {
  local name="${1#*://}"
  name="${name%%:*}"
  [[ "$name" =~ ^[0-9.]+$ ]] && return 0
  getent hosts "$name" >/dev/null 2>&1 && return 0
  echo
  echo "Hinweis: Den Namen ${name} kennt dieser Rechner nicht. Ist die Adresse richtig geschrieben?"
  [[ "$JA" == true ]] && return 0
  read -r -p "Trotzdem mit ${1} weitermachen? (j/n) " antwort
  [[ "$antwort" =~ ^[jJ] ]] || { echo "Abgebrochen, es wurde nichts verändert."; exit 0; }
}

ADRESSE=""
PORT=3200
PROXY=""
JA=false
for arg in "$@"; do
  case "$arg" in
    --adresse=*) ADRESSE="${arg#*=}" ;;
    --proxy=*) PROXY="${arg#*=}" ;;
    --port=*) PORT="${arg#*=}" ;;
    --ja) JA=true ;;
    *) fehler "Unbekannte Angabe: ${arg}" ;;
  esac
done

# ---------------------------------------------------------------- Prüfen, bevor sich etwas ändert
[[ $EUID -eq 0 ]] || fehler "Bitte mit sudo oder als root starten."
[[ -f "${HIER}/app/main.js" && -f "${HIER}/app/cli.js" && -d "${HIER}/app/web" ]] || fehler "Der Ordner app fehlt. Bitte das Paket vollständig entpacken."
# shellcheck disable=SC1091
. /etc/os-release
case " ${ID:-} ${ID_LIKE:-} " in *" debian "*|*" ubuntu "*) ;; *) fehler "Unterstützt sind Debian und Ubuntu, nicht ${PRETTY_NAME:-dieses System}." ;; esac
case "$(dpkg --print-architecture)" in amd64|arm64) ;; *) fehler "Die Datenbank CouchDB gibt es nur für 64-Bit-Systeme." ;; esac
command -v systemctl >/dev/null || fehler "Dieses System arbeitet ohne systemd."
[[ "$PORT" =~ ^[0-9]+$ ]] && (( PORT >= 1024 && PORT <= 65535 )) || fehler "Der Port muss zwischen 1024 und 65535 liegen."
# Genau geprüft wird beim Start der App; hier nur, dass nichts anderes in die Einstellungen gerät.
[[ -z "$PROXY" || "$PROXY" == keiner || "$PROXY" =~ ^[0-9A-Fa-f.:/,]+$ ]] || fehler "--proxy erwartet eine Adresse wie 10.0.0.2 oder ein Netz wie 10.0.0.0/24."  # geheimnis-pruefung: erlaubt (allgemeine Beispieladresse, kein echtes Netz)

NEU=true
[[ -f "$ENV_DATEI" ]] && NEU=false
if dpkg -s couchdb >/dev/null 2>&1 && [[ ! -f "$ADMIN_DATEI" ]]; then
  fehler "Auf diesem Rechner gibt es schon eine CouchDB, die nicht von diesem Skript stammt. Bitte nimm einen eigenen Rechner oder Container. Es wurde nichts verändert."
fi

if [[ "$NEU" == true ]]; then
  if [[ -z "$ADRESSE" && "$JA" == false ]]; then
    echo "Unter welcher Adresse soll die App erreichbar sein? Zum Beispiel https://turniere.example.org"
    read -r -p "Adresse: " ADRESSE
  fi
  ADRESSE="${ADRESSE%/}"
  [[ "$ADRESSE" =~ ^https?://[A-Za-z0-9.-]+(:[0-9]+)?$ ]] || fehler "Die Adresse muss mit https:// oder http:// anfangen und darf keinen Pfad enthalten."
  pruefe_adresse "$ADRESSE"
  if [[ "$JA" == false ]]; then
    cat <<TEXT

Das passiert jetzt auf diesem Rechner:
  - Node.js ${NODE_MAJOR} und CouchDB werden aus ihren offiziellen Paketquellen installiert.
  - Die App kommt nach ${BASIS} und läuft als Dienst "${DIENST}" auf Port ${PORT}.
  - Jede Nacht wird eine Sicherung nach ${SICHERUNGEN} geschrieben und 14 Tage aufbewahrt.
  - Die Systemprotokolle dieses Rechners werden nur noch 14 Tage aufbewahrt, weil darin IP-Adressen stehen.
  - Sicherheitsupdates des Systems werden automatisch eingespielt (unattended-upgrades).
TEXT
    read -r -p "Einverstanden? (j/n) " antwort
    [[ "$antwort" =~ ^[jJ] ]] || { echo "Abgebrochen, es wurde nichts verändert."; exit 0; }
  fi
else
  # Der Port steht schon fest; --port und --adresse gelten nur für die erste Einrichtung.
  PORT="$(sed -n 's/^PORT=//p' "$ENV_DATEI")"
  echo "Die App ist schon eingerichtet und wird aktualisiert. Einstellungen und Daten bleiben."
fi

bereit() {   # $1 = Adresse, $2 = Versuche im Abstand von 2 Sekunden
  for _ in $(seq 1 "$2"); do
    [[ "$(curl -s -o /dev/null -w '%{http_code}' "$1" || true)" == "200" ]] && return 0
    sleep 2
  done
  return 1
}

# ---------------------------------------------------------------- Programme und Datenbank
export DEBIAN_FRONTEND=noninteractive
if ! command -v curl >/dev/null || ! command -v gpg >/dev/null || ! command -v openssl >/dev/null; then
  schritt "Hilfsprogramme"
  apt-get update -q
  apt-get install -y -q ca-certificates curl gnupg openssl
fi

if ! command -v node >/dev/null || [[ "$(node -v | sed 's/^v\([0-9]*\).*/\1/')" -lt 22 ]]; then
  schritt "Node.js ${NODE_MAJOR}"
  curl -fsSL "https://deb.nodesource.com/setup_${NODE_MAJOR}.x" | bash -
  apt-get install -y -q nodejs
fi

if [[ "$NEU" == true ]] && ! dpkg -s unattended-upgrades >/dev/null 2>&1; then
  schritt "Automatische Sicherheitsupdates"
  apt-get install -y -q unattended-upgrades
  # Nur die Sicherheitsupdates der Distribution (Voreinstellung des Pakets), ohne Neustart.
  printf 'APT::Periodic::Update-Package-Lists "1";\nAPT::Periodic::Unattended-Upgrade "1";\n' > /etc/apt/apt.conf.d/20auto-upgrades
fi

install -d -m 750 "$KONF"
if ! dpkg -s couchdb >/dev/null 2>&1; then
  schritt "CouchDB (die Datenbank, nur auf diesem Rechner erreichbar)"
  CODENAME="${UBUNTU_CODENAME:-${VERSION_CODENAME:-}}"
  [[ "$(curl -s -o /dev/null -w '%{http_code}' "https://apache.jfrog.io/artifactory/couchdb-deb/dists/${CODENAME}/Release" || true)" == "200" ]] \
    || fehler "Für ${PRETTY_NAME} gibt es keine CouchDB-Pakete. Nimm Debian 12 oder 13 oder eine Ubuntu-Version mit Langzeit-Support."
  [[ -f "$ADMIN_DATEI" ]] || (umask 077; zufall 24 > "$ADMIN_DATEI")
  COUCH_PW="$(cat "$ADMIN_DATEI")"
  curl -fsSL https://couchdb.apache.org/repo/keys.asc | gpg --batch --yes --dearmor -o /usr/share/keyrings/couchdb-archive-keyring.gpg
  echo "deb [signed-by=/usr/share/keyrings/couchdb-archive-keyring.gpg] https://apache.jfrog.io/artifactory/couchdb-deb/ ${CODENAME} main" > /etc/apt/sources.list.d/couchdb.list
  debconf-set-selections <<DEBCONF
couchdb couchdb/mode select standalone
couchdb couchdb/bindaddress string 127.0.0.1
couchdb couchdb/adminpass password ${COUCH_PW}
couchdb couchdb/adminpass_again password ${COUCH_PW}
couchdb couchdb/cookie string $(zufall 16)
DEBCONF
  apt-get update -q
  apt-get install -y -q couchdb
fi
if [[ ! -f "$COUCH_INI" ]]; then
  # Die Anmeldung über die App (docs/couchdb.md). Die Datei gehört couchdb, weil CouchDB geänderte Einstellungen selbst hier ablegt.
  (umask 077; cat > "$COUCH_INI") <<INI
[chttpd_auth]
proxy_use_secret = true
secret = $(zufall 24)

[chttpd]
authentication_handlers = {chttpd_auth, cookie_authentication_handler}, {chttpd_auth, proxy_authentication_handler}, {chttpd_auth, default_authentication_handler}
INI
  chown couchdb:couchdb "$COUCH_INI"
  systemctl enable couchdb >/dev/null 2>&1
  systemctl restart couchdb
fi
bereit http://127.0.0.1:5984/ 30 || fehler "CouchDB antwortet nicht. Nachsehen mit: systemctl status couchdb"

# ---------------------------------------------------------------- Einstellungen, Dienst, Sicherung
id -u "$BENUTZER" >/dev/null 2>&1 || useradd --system --home-dir "$BASIS" --no-create-home --shell /usr/sbin/nologin "$BENUTZER"
chgrp "$BENUTZER" "$KONF"
if [[ "$NEU" == true ]]; then
  schritt "Einstellungen"
  CODE="$(zufall 6 | tr 'a-f' 'A-F' | sed 's/..../&-/g; s/-$//')"
  (umask 077; cat > "${ENV_DATEI}.neu") <<ENV
PORT=${PORT}
HOST=0.0.0.0
COUCH_URL=http://127.0.0.1:5984
COUCH_ADMIN_USER=admin
COUCH_ADMIN_PASSWORD=$(cat "$ADMIN_DATEI")
DB_PREFIX=tt_
WEB_DIR=${BASIS}/app/web
PUBLIC_URL=${ADRESSE}
COOKIE_SECURE=$([[ "$ADRESSE" == https://* ]] && echo true || echo false)
SETUP_CODE=${CODE}
ENV
  chown "root:${BENUTZER}" "${ENV_DATEI}.neu"
  chmod 640 "${ENV_DATEI}.neu"
  mv "${ENV_DATEI}.neu" "$ENV_DATEI"
  mkdir -p /etc/systemd/journald.conf.d
  # MaxFileSec: gelöscht werden nur ganze Dateien, deshalb jeden Tag eine neue.
  printf '[Journal]\nMaxRetentionSec=14day\nMaxFileSec=1day\n' > /etc/systemd/journald.conf.d/torball-turniere.conf
  systemctl restart systemd-journald
fi
if [[ -n "$PROXY" ]]; then
  sed -i '/^TRUST_PROXY=/d' "$ENV_DATEI"
  [[ "$PROXY" == keiner ]] || echo "TRUST_PROXY=${PROXY}" >> "$ENV_DATEI"
fi

# Die Sicherungen gehören root: Auch wer die App kapert, kann sie weder lesen noch löschen.
install -d -m 700 "$SICHERUNGEN"

cat > /usr/local/bin/torball-turniere <<BEFEHL
#!/usr/bin/env bash
# Befehle für den Betrieb, angelegt von einrichten.sh.
set -euo pipefail
[[ \$EUID -eq 0 ]] || { echo "Bitte mit sudo oder als root starten."; exit 1; }
cli() { NODE_ENV=production node --env-file=${ENV_DATEI} ${BASIS}/app/cli.js "\$@"; }
case "\${1:-}" in
  sicherung)
    if [[ \$# -gt 1 ]]; then cli "\$@"; else cli sicherung --ordner=${SICHERUNGEN}; fi ;;
  einspielen)
    systemctl stop ${DIENST}
    trap 'systemctl start ${DIENST}' EXIT
    cli "\$@" ;;
  notzugang) cli "\$@" ;;
  status) systemctl status ${DIENST} --no-pager ;;
  protokoll) journalctl -u ${DIENST} -n 100 --no-pager ;;
  *)
    cli --hilfe
    echo "  status      Läuft die App?"
    echo "  protokoll   Die letzten Meldungen der App"
    echo
    echo "Sicherungen liegen in ${SICHERUNGEN}." ;;
esac
BEFEHL
chmod 755 /usr/local/bin/torball-turniere

cat > "/etc/systemd/system/${DIENST}.service" <<UNIT
[Unit]
Description=Torball-Turniere
After=network.target couchdb.service
Wants=couchdb.service

[Service]
User=${BENUTZER}
WorkingDirectory=${BASIS}/app
Environment=NODE_ENV=production
ExecStart=$(command -v node) --env-file=${ENV_DATEI} main.js
Restart=on-failure
RestartSec=5
# Abgeschottet (Sicherheitsprüfung 2026-12-17): Die App liest nur ihre Dateien und spricht übers Netz.
# Sie schreibt nirgends hin, braucht keine Rechte von root und keine Geräte. Prüfen mit:
#   systemd-analyze security ${DIENST}
UMask=0077
NoNewPrivileges=true
CapabilityBoundingSet=
AmbientCapabilities=
PrivateTmp=true
PrivateDevices=true
ProtectSystem=strict
ProtectHome=true
ProtectProc=invisible
ProtectKernelTunables=true
ProtectKernelModules=true
ProtectKernelLogs=true
ProtectControlGroups=true
ProtectClock=true
ProtectHostname=true
RestrictNamespaces=true
RestrictRealtime=true
RestrictSUIDSGID=true
LockPersonality=true
RemoveIPC=true
# AF_NETLINK: die Netzwerkadressen, die die App für Helfer-Links in der Halle anzeigt.
RestrictAddressFamilies=AF_INET AF_INET6 AF_UNIX AF_NETLINK
SystemCallArchitectures=native
SystemCallFilter=@system-service
# Ein nicht erlaubter Aufruf scheitert nur, statt den Dienst zu beenden.
SystemCallErrorNumber=EPERM
# Bewusst NICHT MemoryDenyWriteExecute: Node übersetzt JavaScript zur Laufzeit und bräche damit ab.
TasksMax=256

[Install]
WantedBy=multi-user.target
UNIT
cat > "/etc/systemd/system/${DIENST}-sicherung.service" <<UNIT
[Unit]
Description=Torball-Turniere: nächtliche Sicherung
After=couchdb.service

[Service]
Type=oneshot
ExecStart=/usr/local/bin/torball-turniere sicherung
ExecStartPost=$(command -v find) ${SICHERUNGEN} -maxdepth 1 -name "torball-turniere-*.sicherung.gz" -mtime +13 -delete
UNIT
cat > "/etc/systemd/system/${DIENST}-sicherung.timer" <<UNIT
[Unit]
Description=Torball-Turniere: nächtliche Sicherung

[Timer]
OnCalendar=*-*-* 03:15
Persistent=true

[Install]
WantedBy=timers.target
UNIT
systemctl daemon-reload

# ---------------------------------------------------------------- Die App selbst
if [[ "$NEU" == false && -f "${BASIS}/app/cli.js" ]]; then
  schritt "Sicherung vor der Aktualisierung"
  torball-turniere sicherung || fehler "Die Sicherung hat nicht geklappt. Es läuft weiter die bisherige Version."
fi

schritt "App"
install -d -m 755 "$BASIS"
rm -rf "${BASIS}/app.neu"
cp -r "${HIER}/app" "${BASIS}/app.neu"
chown -R root:root "${BASIS}/app.neu"
chmod -R u=rwX,go=rX "${BASIS}/app.neu"
systemctl stop "$DIENST" 2>/dev/null || true
if [[ -d "${BASIS}/app" ]]; then
  rm -rf "${BASIS}/app.alt"
  mv "${BASIS}/app" "${BASIS}/app.alt"
fi
mv "${BASIS}/app.neu" "${BASIS}/app"
systemctl enable "$DIENST" "${DIENST}-sicherung.timer" >/dev/null 2>&1
systemctl restart "$DIENST" || true
systemctl start "${DIENST}-sicherung.timer"

if ! bereit "http://127.0.0.1:${PORT}/api/setup" 45; then
  journalctl -u "$DIENST" -n 30 --no-pager || true
  if [[ -d "${BASIS}/app.alt" ]]; then
    systemctl stop "$DIENST" || true
    rm -rf "${BASIS}/app"
    mv "${BASIS}/app.alt" "${BASIS}/app"
    systemctl restart "$DIENST" || true
    bereit "http://127.0.0.1:${PORT}/api/setup" 45 \
      && fehler "Die neue Version startet nicht. Es läuft wieder die bisherige. Die Meldungen stehen oben."
  fi
  fehler "Die App startet nicht. Die Meldungen stehen oben, später auch mit: torball-turniere protokoll"
fi

# ---------------------------------------------------------------- Wie es weitergeht
ADRESSE="$(sed -n 's/^PUBLIC_URL=//p' "$ENV_DATEI")"
echo
echo "Fertig, die App läuft auf Port ${PORT}."
if curl -s "http://127.0.0.1:${PORT}/api/setup" | grep -q '"needed":true'; then
  echo
  echo "So geht es weiter:"
  if [[ "$ADRESSE" == https://* ]]; then
    echo "  1. Leite ${ADRESSE} in deinem Reverse-Proxy auf diesen Rechner, Port ${PORT}."
    echo "     Anmelden kann man sich nur über die https-Adresse, nicht direkt über den Port."
  else
    echo "  1. Öffne ${ADRESSE}"
  fi
  echo "  2. Lege dort das erste Konto an. Es wird Administrator."
  echo "     Einrichtungs-Code: $(sed -n 's/^SETUP_CODE=//p' "$ENV_DATEI")"
  echo "  3. Trage unter Verwaltung, Einstellungen deine Angaben für Impressum und E-Mail ein."
fi
echo
echo "Befehle für später zeigt: torball-turniere"
echo "Die nächtlichen Sicherungen liegen auf diesem Rechner. Kopiere sie regelmäßig auch woandershin."
