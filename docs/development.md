# Entwickeln

Warum etwas so gebaut ist, steht in [decisions.md](decisions.md).

## Aufbau

- `packages/shared` enthält die Rechtetabelle, die Uhr, die Dokumenttypen und die Protokoll-Logik.
  Das sind reine Funktionen ohne Node und ohne DOM. Das Paket wird als Quelltext eingebunden, einen
  eigenen Build gibt es nicht.
- `apps/server` ist Fastify. Er kümmert sich um Konten, Sitzungen, das Anlegen von Turnieren und das
  Vergeben von Rechten. Unter `/db/*` reicht er die Turnier-Daten an CouchDB weiter. Gebaut wird er
  mit esbuild zu `dist/main.js`.
- `apps/web` ist React mit Vite. Die Turnier-Daten liest und schreibt die App nur in der lokalen
  PouchDB, die per Live-Replikation abgeglichen wird.

## Erste Schritte

Du brauchst Node.js ab Version 24 und eine CouchDB ab 3.4. Wie du sie einstellst, steht in
[couchdb.md](couchdb.md).

```
npm install
```

Lege `apps/server/.env` an, mit `apps/server/.env.example` als Vorlage. Darin stehen die CouchDB-Adresse und
das Admin-Passwort. Die Datei wird nicht versioniert.

```
npm run dev:server
```

```
npm run dev:web
```

Die Web-App läuft dann auf Port 5273 und reicht `/api` und `/db` an den Server auf Port 3200 weiter. Beim
ersten Aufruf legst du das erste Konto an.

## Prüfen vor jedem Commit

```
npm run build
```

```
npm run lint
```

```
npm test
```

```
npm run test:integration --workspace=apps/server
```

`lint` umfasst oxlint, die Barrierefreiheits-Prüfung und die Geheimnis-Prüfung. Der Integrationstest
braucht `apps/server/.env.test`, aufgebaut wie `.env`, mit `DB_PREFIX=tttest_`. Ohne die Datei überspringt er
sich. Er löscht vor und nach dem Lauf alle Datenbanken mit diesem Präfix, andere fasst er nicht an.

## Regeln

- Code und Bezeichner sind englisch, Texte der Oberfläche liegen je Sprache in `apps/web/src/texts/`. Ein
  neuer Text kommt in alle vier Dateien. Ändert sich ein Ablauf, gehört `texts/help.ts` dazu.
- Jede Eingabe, die ohne Knopf speichert, meldet sich über `SaveNotice` (`role="status"`). Jede
  Fehlermeldung hat `role="alert"`. Die Prüfung in `scripts/pruefe-barrierefreiheit.mjs` hält das nach.
- Eine Änderung an der Rechtetabelle braucht keinen weiteren Code. Der Integrationstest prüft jede
  Zeile.
- „spec 9.2“ in einem Kommentar meint die fachliche Spezifikation der Turnierregeln. Sie ist nicht Teil dieses
  Repositories. Was davon gilt, steht jeweils im Kommentar daneben.
- Keine Zugangsdaten und keine internen Adressen in versionierten Dateien. Der Commit-Hook prüft das.
