#!/usr/bin/env bash
#
# Torball-Turniere mit Docker einrichten oder aktualisieren, zum Beispiel als Demo.
#
#   sudo bash einrichten-docker.sh --name=torball-demo --demo --adresse=https://demo.example.org [--port=3200] [--proxy=10.0.0.2] [--ja] (geheimnis-pruefung: erlaubt (allgemeine Beispieladresse, kein echtes Netz))
#
# --proxy: Adresse des Reverse-Proxys, wie bei einrichten.sh. Geht auch bei einer Aktualisierung;
# --proxy=keiner nimmt es zurück.
#
# Gedacht ist es für einen Rechner, auf dem schon anderes läuft: App und Datenbank laufen in eigenen
# Containern, eine vorhandene CouchDB bleibt unberührt. Für einen eigenen Rechner ist einrichten.sh einfacher.
#
# Beim ersten Lauf richtet es alles ein, bei jedem weiteren aktualisiert es nur die App.
# Anders als bei einrichten.sh gibt es hier keine nächtliche Sicherung.
set -euo pipefail

HIER="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
fehler() { echo; echo "FEHLER: $*" >&2; exit 1; }
schritt() { echo; echo "== $* =="; }
zufall() { od -An -N"$1" -tx1 /dev/urandom | tr -d ' \n'; }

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

NAME=torball-turniere-docker
ADRESSE=""
PORT=3200
DEMO=false
PROXY=""
JA=false
for arg in "$@"; do
  case "$arg" in
    --name=*) NAME="${arg#*=}" ;;
    --adresse=*) ADRESSE="${arg#*=}" ;;
    --port=*) PORT="${arg#*=}" ;;
    --demo) DEMO=true ;;
    --proxy=*) PROXY="${arg#*=}" ;;
    --ja) JA=true ;;
    *) fehler "Unbekannte Angabe: ${arg}" ;;
  esac
done

# ---------------------------------------------------------------- Prüfen, bevor sich etwas ändert
[[ $EUID -eq 0 ]] || fehler "Bitte mit sudo oder als root starten."
[[ -f "${HIER}/app/main.js" && -f "${HIER}/docker/compose.yml" ]] || fehler "Die Ordner app und docker fehlen. Bitte das Paket vollständig entpacken."
[[ "$NAME" =~ ^[a-z][a-z0-9-]+$ && "$NAME" != torball-turniere ]] || fehler "Der Name darf nur kleine Buchstaben, Ziffern und Bindestriche enthalten und nicht torball-turniere heißen."
[[ -z "$PROXY" || "$PROXY" == keiner || "$PROXY" =~ ^[0-9A-Fa-f.:/,]+$ ]] || fehler "--proxy erwartet eine Adresse wie 10.0.0.2 oder ein Netz wie 10.0.0.0/24."  # geheimnis-pruefung: erlaubt (allgemeine Beispieladresse, kein echtes Netz)
ZIEL="/opt/${NAME}"
ENV_DATEI="${ZIEL}/einstellungen.env"
NEU=true
[[ -f "$ENV_DATEI" ]] && NEU=false
if [[ "$NEU" == true ]]; then
  [[ -e "$ZIEL" ]] && fehler "${ZIEL} gibt es schon und stammt nicht von diesem Skript. Es wurde nichts verändert."
  ADRESSE="${ADRESSE%/}"
  [[ "$ADRESSE" =~ ^https?://[A-Za-z0-9.-]+(:[0-9]+)?$ ]] || fehler "Bitte --adresse=https://... angeben, ohne Pfad am Ende."
  pruefe_adresse "$ADRESSE"
  [[ "$PORT" =~ ^[0-9]+$ ]] && (( PORT >= 1024 && PORT <= 65535 )) || fehler "Der Port muss zwischen 1024 und 65535 liegen."
  if (exec 3<>"/dev/tcp/127.0.0.1/${PORT}") 2>/dev/null; then fehler "Port ${PORT} ist schon belegt. Nimm mit --port=... einen anderen."; fi
  if [[ "$JA" == false ]]; then
    cat <<TEXT

Das passiert jetzt auf diesem Rechner ($(hostname)):
  - Docker wird aus den Paketquellen des Systems installiert, falls es fehlt.
  - Die App und ihre eigene Datenbank laufen in zwei Containern, erreichbar auf Port ${PORT}.
  - Programm und Einstellungen liegen in ${ZIEL}.
  - Systemprotokolle werden nur noch 14 Tage aufbewahrt, weil darin IP-Adressen stehen.
Was hier sonst läuft, bleibt, wie es ist.
TEXT
    read -r -p "Einverstanden? (j/n) " antwort
    [[ "$antwort" =~ ^[jJ] ]] || { echo "Abgebrochen, es wurde nichts verändert."; exit 0; }
  fi
else
  PORT="$(sed -n 's/^APP_PORT=//p' "$ENV_DATEI")"
  echo "${NAME} ist schon eingerichtet und wird aktualisiert. Einstellungen und Daten bleiben."
fi

# ---------------------------------------------------------------- Docker
if ! command -v docker >/dev/null; then
  schritt "Docker"
  export DEBIAN_FRONTEND=noninteractive
  apt-get update -q
  # Debian 13 hat den Befehl docker in einem eigenen Paket, Ubuntu nennt das Paket für docker compose anders.
  PAKETE=(ca-certificates curl docker.io)
  if apt-cache show docker-cli >/dev/null 2>&1; then PAKETE+=(docker-cli); fi
  if apt-cache show docker-compose-v2 >/dev/null 2>&1; then PAKETE+=(docker-compose-v2); else PAKETE+=(docker-compose); fi
  apt-get install -y -q --no-install-recommends "${PAKETE[@]}"
  systemctl enable --now docker >/dev/null 2>&1 || true
fi
docker compose version >/dev/null 2>&1 || fehler "Der Befehl docker compose fehlt. Bitte ergänze ihn nach der Anleitung auf docs.docker.com."
# Ohne buildx baut Docker mit einem veralteten Teil, der irgendwann wegfällt. Noch geht es auch so, deshalb kein Abbruch.
if ! docker buildx version >/dev/null 2>&1; then
  schritt "Docker-Ergänzung buildx"
  export DEBIAN_FRONTEND=noninteractive
  { apt-get update -q && apt-get install -y -q --no-install-recommends docker-buildx; } || echo "Hinweis: buildx ließ sich nicht installieren. Es geht ohne weiter."
fi
command -v curl >/dev/null || fehler "Das Programm curl fehlt. Bitte mit apt-get install curl nachholen."

schritt "Laufen Container auf diesem Rechner?"
docker run --rm node:24-alpine node -v || fehler "Docker kann hier keinen Container starten, der Grund steht darüber.
In einem Proxmox-Container braucht es unter Optionen, Funktionen die Haken Nesting und keyctl, danach einen Neustart des Containers.
Hilft das nicht, muss meist Proxmox selbst aktualisiert werden. Die App wurde noch nicht angelegt."

# ---------------------------------------------------------------- Dateien und Einstellungen
schritt "App"
mkdir -p "$ZIEL"
chmod 750 "$ZIEL"
if [[ "$NEU" == true ]]; then
  CODE="$(zufall 6 | tr 'a-f' 'A-F' | sed 's/..../&-/g; s/-$//')"
  (umask 077; cat > "$ENV_DATEI") <<ENV
COMPOSE_PROJECT_NAME=${NAME}
COUCH_ADMIN_PASSWORD=$(zufall 24)
COUCH_SECRET=$(zufall 24)
APP_PORT=${PORT}
PUBLIC_URL=${ADRESSE}
COOKIE_SECURE=$([[ "$ADRESSE" == https://* ]] && echo true || echo false)
SETUP_CODE=${CODE}
DEMO=${DEMO}
ENV
  mkdir -p /etc/systemd/journald.conf.d
  printf '[Journal]\nMaxRetentionSec=14day\nMaxFileSec=1day\n' > /etc/systemd/journald.conf.d/torball-turniere.conf
  systemctl restart systemd-journald
fi
if [[ -n "$PROXY" ]]; then
  sed -i '/^TRUST_PROXY=/d' "$ENV_DATEI"
  [[ "$PROXY" == keiner ]] || echo "TRUST_PROXY=${PROXY}" >> "$ENV_DATEI"
fi
# Ein kurzer Befehl für später, zum Beispiel: torball-demo logs app
cat > "/usr/local/bin/${NAME}" <<BEFEHL
#!/usr/bin/env bash
# Angelegt von einrichten-docker.sh: docker compose für ${NAME}.
exec docker compose --env-file ${ENV_DATEI} -f ${ZIEL}/compose.yml "\$@"
BEFEHL
chmod 755 "/usr/local/bin/${NAME}"
cp "${HIER}/docker/compose.yml" "${ZIEL}/compose.yml"

# Gebaut wird aus dem entpackten Paket; danach steckt die App im Image und das Paket kann weg.
# Klappt es mit buildx nicht, zum Beispiel in manchem Proxmox-Container, versucht es den alten Weg.
bauen() {
  docker build -q -t "${NAME}-$1" -f "${HIER}/docker/$1.Dockerfile" "$HIER" ||
    DOCKER_BUILDKIT=0 docker build -q -t "${NAME}-$1" -f "${HIER}/docker/$1.Dockerfile" "$HIER"
}
bauen app
bauen couchdb
"/usr/local/bin/${NAME}" up -d --remove-orphans

STAND=""
for _ in $(seq 1 60); do
  STAND="$(curl -s "http://127.0.0.1:${PORT}/api/setup" || true)"
  [[ "$STAND" == *'"needed"'* ]] && break
  sleep 2
done
if [[ "$STAND" != *'"needed"'* ]]; then
  "/usr/local/bin/${NAME}" ps -a || true
  "/usr/local/bin/${NAME}" logs --tail=30 || true
  fehler "Die App antwortet nicht. Die Meldungen stehen oben."
fi

# ---------------------------------------------------------------- Wie es weitergeht
ADRESSE="$(sed -n 's/^PUBLIC_URL=//p' "$ENV_DATEI")"
echo
echo "Fertig, ${NAME} läuft auf Port ${PORT}."
if [[ "$STAND" == *'"needed":true'* ]]; then
  echo
  echo "So geht es weiter:"
  echo "  1. Leite ${ADRESSE} in deinem Reverse-Proxy auf diesen Rechner, Port ${PORT}."
  echo "  2. Öffne ${ADRESSE} und lege das erste Konto an. Es wird Administrator."
  echo "     Einrichtungs-Code: $(sed -n 's/^SETUP_CODE=//p' "$ENV_DATEI")"
  echo "  3. Trage unter Verwaltung, Einstellungen deine Angaben für Impressum und E-Mail ein."
fi
echo
echo "Befehle für später:"
echo "  ${NAME} ps            Läuft alles?"
echo "  ${NAME} logs app      Meldungen der App"
echo "  ${NAME} exec app node cli.js notzugang    Neues Passwort für einen Administrator"
