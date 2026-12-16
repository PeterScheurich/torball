# Betrieb: eigener Server, Windows-Paket, Docker, öffentlicher Spiegel

## Eigener Linux-Server

Gedacht ist ein eigener kleiner Rechner mit Debian 12/13 oder Ubuntu LTS, zum Beispiel ein Container. Auf
einen Rechner mit einer fremden CouchDB gehört die App nicht: Sie braucht dort vollen Zugriff und ändert
die Anmeldung. Das Skript bricht in dem Fall ab, bevor es etwas ändert.

1. Auf dem Entwicklungsrechner: `node scripts/baue-linux-paket.mjs`. Das Ergebnis ist
   `dist-paket/torball-turniere-linux.tar.gz`. Der Server braucht weder Quellcode noch Git.
2. Die Datei auf den Server kopieren und dort entpacken: `tar -xzf torball-turniere-linux.tar.gz`
3. `sudo bash torball-turniere-linux/einrichten.sh --adresse=https://turniere.example.org`
4. Die Adresse im Reverse-Proxy auf Port 3200 des Servers leiten. Mit einer https-Adresse gilt die
   Anmeldung nur über https, nicht direkt über den Port.
   Wer zuerst mit einer http-Adresse eingerichtet hat und später umstellt, setzt in
   `/etc/torball-turniere/server.env` `COOKIE_SECURE=true`, startet den Dienst neu und trägt die Adresse
   unter „Einstellungen“ ein.
5. Im Browser das erste Konto mit dem angezeigten Einrichtungs-Code anlegen, danach unter „Verwaltung“,
   „Einstellungen“ die Angaben für Impressum und E-Mail eintragen.

**Aktualisieren** geht genauso, nur ohne `--adresse`. Vorher wird gesichert. Startet die neue Version nicht,
kommt die alte zurück.

Einrichten und Aktualisieren sind im Dezember 2026 auf Debian 13 gelaufen. Noch nicht erprobt sind der
Rückfall auf die alte Version und Ubuntu.

Auf dem Server gibt es danach den Befehl `torball-turniere`:

- `torball-turniere sicherung` sichert sofort. Jede Nacht um 3:15 Uhr läuft das von selbst, nach
  `/var/backups/torball-turniere`, 14 Tage lang. Die Sicherungen liegen auf demselben Rechner und gehören
  regelmäßig auch woandershin.
- `torball-turniere einspielen --datei=PFAD --ersetzen` stellt einen Stand wieder her. Der bisherige wird
  vorher gesichert.
- Kommt die Sicherung aus einer anderen Installation, etwa Produktion in die Demo, ergänze `--als-kopie`. Adresse,
  E-Mail-Versand und Impressum bleiben dann, und Konten mit derselben E-Mail-Adresse behalten ihr Passwort. Alles
  andere wird ersetzt, auch Konten, die es nur hier gibt.
- `torball-turniere notzugang` zeigt einem Administrator einen Link für ein neues Passwort, mit
  `--zwei-faktor-aus` auch ohne Authenticator-App.
- `torball-turniere status` und `torball-turniere protokoll` zeigen, ob die App läuft und was sie meldet.

Ohne dieses Skript (Entwicklung, Windows, Docker) heißen die ersten drei
`node --env-file=<Einstellungsdatei> cli.js sicherung` und so weiter.

Die Sicherung behält die Versionsgeschichte der Einträge. Geräte, die zwischendurch offline waren, gleichen
deshalb auch nach dem Einspielen weiter ab. Anmeldungen und offene Links sind nicht enthalten.

## Windows-Paket und Installer

Zwei Schritte. Der erste ist geprüft, der zweite ist ein Entwurf.

1. **Paket bauen:**
   `node scripts/baue-windows-paket.mjs --node=<Pfad zu node.exe> --winsw=<Pfad zu WinSW-x64.exe>`

   `node.exe` stammt aus dem offiziellen Node.js-ZIP für Windows (x64), WinSW aus dessen
   GitHub-Releases (MIT-Lizenz). Beide werden als Datei übergeben und nicht vom Skript geladen. So
   steckt im Installer genau das, was die bauende Person geprüft hat. Die Prüfsummen stehen in
   `paket.json`.

   Das Skript bricht ab, wenn der gebaute Server ein Paket braucht, das nicht in
   `apps/server/package.json` steht. Es bricht auch ab, wenn `@tt/shared` nicht mitgebündelt ist.
   Beides fiel sonst erst beim Start auf dem Zielrechner auf.

   Geprüft am 15.12.2026 auf diesem Rechner. Ich habe die App aus dem fertigen Paket gestartet, also
   mit dessen `node.exe`, `main.js` und `node_modules`, und gegen die Test-CouchDB laufen lassen.
   Funktioniert haben die Ersteinrichtung, das Anlegen eines Turniers, die Turnier-Datenbank über
   `/db` und die Einladung.

2. **Installer bauen** (Inno Setup 6): `iscc installer\windows\torball-turniere.iss`.

   Der Installer kopiert das Paket nach `C:\Torball-Turniere\App` und ruft danach
   `einrichten.ps1` auf. Das Skript richtet CouchDB ein, wenn ein MSI im Paketordner `couchdb\`
   liegt. Es schaltet die Proxy-Anmeldung ein und schreibt `%ProgramData%\Torball-Turniere\server.env`
   (ohne Byte-Order-Mark, nur beim ersten Mal). Danach legt es den Windows-Dienst `TorballTurniere`
   an und zeigt den Einrichtungs-Code für das erste Konto.

   Ein Update ist derselbe Installer mit einem neueren Paket. Die Daten und `server.env` bleiben
   erhalten.

   **Noch nicht gelaufen.** Auf dem Entwicklungsrechner gibt es kein Inno Setup. Geprüft ist nur die
   PowerShell-Syntax von `einrichten.ps1`. Vor dem ersten Einsatz braucht es einen Durchlauf auf einem
   frischen Windows: Neuinstallation, erneute Installation als Update und einen Neustart des Rechners
   (startet der Dienst nach CouchDB?).

Die Lehren aus dem Installer der ersten Version stehen als Kommentar oben in `einrichten.ps1`.

## Docker, zum Beispiel für eine Demo

Für einen Rechner, auf dem schon anderes läuft. App und Datenbank laufen in eigenen Containern, eine
vorhandene CouchDB bleibt unberührt. Im selben Linux-Paket liegt dafür ein zweites Skript:

`sudo bash torball-turniere-linux/einrichten-docker.sh --name=torball-demo --demo --adresse=https://demo.example.org`

- `--demo` zeigt auf jeder Seite, dass es eine Demo ist, und hält Suchmaschinen fern. Ohne die Angabe
  entsteht eine normale Installation.
- `--port=3201` nimmt einen anderen Port als 3200.
- Das Skript installiert Docker aus den Paketquellen des Systems, falls es fehlt. Vorher zeigt es, was es
  tut, und fragt.
- Aktualisieren: dasselbe Skript aus dem neuen Paket mit demselben `--name`. Einstellungen und Daten bleiben.
  Einen Rückfall auf die alte Version gibt es hier nicht, auch keine nächtliche Sicherung.
- Danach gibt es einen Befehl mit dem Namen der Installation, zum Beispiel `torball-demo ps` und
  `torball-demo logs app`. Er reicht alles an `docker compose` weiter.
- Eine Sicherung einspielen: die App mit `torball-demo stop app` anhalten, dann
  `torball-demo run --rm -T --user root -v /ORDNER:/daten app node cli.js einspielen --datei=/daten/DATEI --ersetzen --als-kopie`
  und wieder `torball-demo start app`. So geprüft am 16.12.2026, noch ohne `--als-kopie`.
- In einem Proxmox-Container müssen unter „Optionen“, „Funktionen“ die Haken `Nesting` und `keyctl` gesetzt sein.

Die erste Einrichtung lief am 16.12.2026 auf Debian 13 in einem Proxmox-Container. Noch nicht erprobt sind das
Aktualisieren und Ubuntu.

## Öffentlicher Spiegel

`node scripts/export-oeffentlich.mjs <Zielordner>`

Der Zielordner ist ein eigenes Git-Repository, also der Checkout des öffentlichen Spiegels: lokal
`Torball-GitHub` neben diesem Ordner, auf dem internen Git-Server das private Repository `Torball`. Von dort geht
es über einen Push-Spiegel nach GitHub. Commits dort nur mit der noreply-Adresse von GitHub. Das
Skript schreibt den **committeten** Stand dieses Repositories dorthin. Vorher prüft es:

- die Geheimnis-Prüfung dieses Repositories;
- jede exportierte Datei auf private Netzwerkadressen, Adressen mit Passwort und den internen
  Git-Server.

Nicht mit hinaus gehen `CLAUDE.md`, `docs/UEBERGABE.md`, `.claude/` und `.env`-Dateien.

Findet es etwas, schreibt es gar nichts. Es committet und pusht nie. Veröffentlichen bleibt ein
eigener Schritt: das Ergebnis mit `git status` und `git diff` ansehen und dann selbst committen und
pushen.

Warum ein eigenes Repository: Dieses Repository ist privat, und seine Geschichte kann Dinge enthalten,
die später entfernt wurden. Der Spiegel bekommt immer nur saubere Stände.

Geprüft am 15.12.2026 mit einem leeren Test-Repository: Der Export wurde geschrieben, eine veraltete
Datei entfernt, und die Muster greifen.
