# Torball-Turniere

Torball-Turniere plant Turniere und begleitet sie am Spieltag: Mannschaften, Spielplan, Ergebnisse,
Tabelle, Einteilung der Schiedsrichter und auf Wunsch ein digitales Spielprotokoll. Torball ist ein
Ballspiel für blinde und sehbehinderte Menschen. Deshalb gehört Barrierefreiheit hier zu jeder Änderung.

Die App läuft im Browser. Sie arbeitet weiter, wenn die Verbindung abbricht, und gleicht später ab. Es
gibt sie auf Deutsch, Englisch, Französisch und Italienisch.

## Stand

Die App ist im Dezember 2026 von Grund auf neu gebaut worden und wird gerade getestet. Nutze sie noch
nicht als einziges Werkzeug bei einem echten Turnier. Das ist noch offen:

- Das digitale Protokoll war noch nicht in einer echten Halle im Einsatz und ist noch nicht mit einem
  Screenreader geprüft.
- Die englischen, französischen und italienischen Texte hat noch niemand mit dieser Muttersprache gelesen.
- Einen Installer für Windows gibt es erst als Entwurf.

Eine Vorgängerversion (0.10 Beta) ist abgelöst und nicht mehr verfügbar. Ihre Daten wurden nicht übernommen.

## Selbst betreiben

Du brauchst einen eigenen kleinen Rechner mit Debian 12/13 oder Ubuntu LTS, zum Beispiel einen Container
oder einen gemieteten Server. Für den Betrieb im Internet kommen eine eigene Adresse und ein Reverse-Proxy
mit HTTPS dazu.

Das Installationspaket baust du auf einem Rechner mit [Node.js](https://nodejs.org) ab Version 24:

```
git clone https://github.com/PeterScheurich/Torball.git
cd Torball
npm ci
node scripts/baue-linux-paket.mjs
```

Kopiere `dist-paket/torball-turniere-linux.tar.gz` auf den Server und führ dort aus:

```
tar -xzf torball-turniere-linux.tar.gz
sudo bash torball-turniere-linux/einrichten.sh --adresse=https://turniere.example.org
```

Das Skript richtet die App und ihre Datenbank ein und zeigt am Ende, wie du das erste Konto anlegst.
Aktualisieren, Sichern und der Weg mit Docker stehen in [docs/betrieb.md](docs/betrieb.md).

## Mitmachen

Rückmeldungen und Fehler gern per E-Mail an software@blindentorball.de. Schick bitte keine Passwörter oder
Einladungslinks mit.

- [Entwickeln](docs/development.md)
- [Entscheidungen und ihre Gründe](docs/decisions.md)
- [CouchDB einrichten](docs/couchdb.md)

## Lizenz

[GNU AGPL 3.0](LICENSE). Wer eine veränderte Fassung im Netz anbietet, muss deren Quellcode ebenfalls
zugänglich machen.
