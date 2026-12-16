# CouchDB einrichten

Die App braucht CouchDB 3.4 oder neuer mit eingeschalteter Proxy-Anmeldung. Ohne sie bricht der
Server beim Start mit einer Erklärung ab.

## Einstellungen

Diese Einstellungen gehören in eine Datei unter `etc/local.d/`. Für Docker liegt eine fertige Datei
in `docker/couchdb-local.ini`.

```ini
[chttpd_auth]
proxy_use_secret = true

[chttpd]
authentication_handlers = {chttpd_auth, cookie_authentication_handler}, {chttpd_auth, proxy_authentication_handler}, {chttpd_auth, default_authentication_handler}
```

Wichtig ist dabei:

- `proxy_use_secret` muss an sein. Sonst könnte sich jeder, der CouchDB erreicht, per Kopfzeile als
  beliebige Person mit beliebiger Rolle ausgeben.
- CouchDB liest die Liste der Anmeldeverfahren nur beim Start. Nach einer Änderung über
  `/_node/_local/_config` braucht es deshalb einen Neustart (`POST /_node/_local/_restart`).
- Das Geheimnis (`chttpd_auth/secret`) liest der App-Server beim Start selbst. Wer es kennt, kann
  jede Rolle vergeben, auch `_admin`. Deshalb sollte CouchDB nur für den App-Server erreichbar sein.
- Ohne gültige Beglaubigung antwortet CouchDB 3.5 mit 500 (`badarg`) statt 401. Geschrieben wird
  dabei nichts.

## Was der Server anlegt

- Beim Start legt er `_users`, `_replicator` und `<präfix>system` an, falls sie fehlen. Die
  Systemdatenbank ist nur für Admins lesbar.
- Je Turnier legt er `<präfix>t_<id>` an, mit `_security` (Rollen `t_<id>_<rolle>` sowie dem Feld
  `torball`) und dem Design-Dokument `_design/torball` mit der Prüfregel.
- Bei jedem Start schreibt er die Prüfregel aller Turniere neu. Eine geänderte Rechtetabelle wirkt
  also nach einem Neustart überall.

## Präfixe

Das Präfix steht in `DB_PREFIX` (Standard `tt_`). Die Integrationstests benutzen `tttest_` und
löschen alles mit diesem Präfix vor und nach dem Lauf. Auf einer geteilten Entwicklungs-CouchDB
werden andere Datenbanken nie angefasst.
