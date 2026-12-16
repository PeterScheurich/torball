# Entscheidungen

Die Grundlage ist die Durchsicht von Torball-Turniere 0.10 gegen die Bauprinzipien (Dezember 2026)
und der Offline-Prototyp. Hier steht, was entschieden ist und warum. Neue Entscheidungen kommen mit
Datum dazu.

## Neuaufbau statt Umbau (15.12.2026)

Die bisherige Version bleibt als Beta stehen. Ihre Daten werden nicht übernommen. Der Neuaufbau soll
offline arbeiten können, aus einer kleinen Basis plus Modulen bestehen und von Anfang an prüfbar sein.

## Technik

Es bleibt bei TypeScript, React mit Vite, Fastify auf dem Server sowie CouchDB und PouchDB. Neu ist,
dass der Code englisch ist. Die Oberfläche ist deutsch, die Texte stehen getrennt vom Code in
`apps/web/src/texts/`.

## Eine Datenbank je Turnier

Ein Turnier ist eine eigene CouchDB-Datenbank. Ein Gerät gleicht genau die Turniere ab, an denen es
arbeitet. Löschen heißt: die Datenbank löschen. Ein lokaler Server bekommt ein Turnier per
Replikation.

## Die Datenbank prüft die Rechte selbst

Die Rechte stehen einmal in `packages/shared/src/permissions.ts`: Rolle, Dokumenttyp und Aktion.
Daraus entsteht die Prüfregel `validate_doc_update`, die der Server in jede Turnier-Datenbank
schreibt. So gilt dieselbe Regel für jeden Weg, auch für die Replikation. Ein Test prüft jede Zeile
gegen eine echte CouchDB.

Festgelegt wurde die Tabelle am 15.12.2026:

- Nur die Turnierleitung vergibt Rechte.
- Der Erfasser darf Ergebnisse anlegen und ändern.
- Der Protokollant darf Ereignisse anlegen sowie Ergebnisse anlegen und ändern.
- „Lesen“ sieht alles, auch Spielernamen.
- Die Bestätigung eines Protokolls (Vier-Augen-Prinzip) gibt nur die Turnierleitung ab.
- Ereignisse werden nie geändert oder gelöscht. Eine Korrektur ist ein neues Ereignis.

## Anmeldung: Proxy-Anmeldung bei CouchDB

Personen haben kein CouchDB-Konto. Sie melden sich beim App-Server an. Der Server leitet
`/db/<turnier-datenbank>` an CouchDB weiter und gibt dabei Name und Rolle als beglaubigte Kopfzeilen
mit, über `X-Auth-CouchDB-*` mit einem HMAC aus dem CouchDB-Geheimnis. Er reicht nur erlaubte Pfade
durch, also keine Design-Dokumente und kein `_security`. Er gibt nie die Rolle `_admin` weiter.

Vorher geprüft und verworfen wurde express-pouchdb als lokaler Server: Es reicht die Rechte beim
Abgleich nicht an die Prüfregel weiter.

## Reihenfolge der Ereignisse

Ereignisse heißen `event:<spiel>:<zeitstempel>`. Der Zeitstempel kommt aus einer hybriden logischen
Uhr (`clock.ts`). So sortieren sich Ereignisse mehrerer Geräte ohne zentralen Zähler, auch wenn sie
offline erfasst wurden.

## Was der Prototyp gelehrt hat

- PouchDB meldet „pausiert, kein Fehler“ auch, wenn das Gerät offline ist. Die App zählt deshalb
  selbst, was noch nicht auf dem Server ist. Ob eine Verbindung besteht, leitet sie aus den
  tatsächlichen Anfragen ab (`apps/web/src/data/tournamentDb.ts`).
- Eine abgelehnte Änderung bleibt auf dem Gerät. Die App muss sie anzeigen, sonst geht sie
  unbemerkt verloren.
- Kleine Dokumente je Thema verhindern Konflikte, wenn mehrere Geräte gleichzeitig schreiben.

## Betrieb

Es gibt drei Betriebsarten: Server im Internet, lokaler Server in der Halle und ein einzelner
Rechner. Für Windows ist ein Installer mit Inno Setup geplant, außerdem ein Docker-Image. Ein Skript
exportiert in ein öffentliches Repository. Das Repository hier ist privat.

## Hallen-Server (15.12.2026)

Ein Hallen-Server ist dasselbe Programm mit eigener CouchDB. Er wird einmalig mit dem zentralen
Server gekoppelt. Die Person erzeugt auf dem zentralen Server einen Kopplungscode, das geht nur mit
ihrem Passwort. Der Code gilt 15 Minuten und nur einmal. Der Hallen-Server tauscht ihn gegen einen
dauerhaften Schlüssel, der zentral nur als Prüfsumme gespeichert ist.

- Der Hallen-Server darf nur Turniere übernehmen, die diese Person leitet.
- Beim Übernehmen sperrt der zentrale Server zuerst die Turnier-Datenbank und vermerkt das erst
  danach. Ein Absturz dazwischen hinterlässt also eine gesperrte Datenbank, nie zwei Stellen, die
  gleichzeitig schreiben.
- Während der Sperre schreibt zentral nur der Hallen-Server, ohne eigene Rolle. Die Prüfregeln für
  Aufbau, Turnier-Kennung und erlaubte Dokumenttypen gelten auch für ihn.
- Der Abgleich läuft im App-Prozess der Halle, in beide Richtungen und laufend, solange eine
  Verbindung besteht. Design-Dokumente reisen nie mit.
- Zurückgeben geht nur mit Verbindung: zuerst die letzten Änderungen senden, dann zentral
  entsperren, dann die Hallen-Kopie schreibschützen.
- Notausgang: Die Turnierleitung kann die Sperre zentral aufheben, etwa wenn der Hallen-Rechner
  ausgefallen ist. Dann gilt der zuletzt übertragene Stand. Der Hallen-Server merkt das beim nächsten
  Zurückgeben und schützt seine Kopie, statt für immer „aktiv“ zu bleiben.

## Die erste Version ist die Vorlage für alles Sichtbare (15.12.2026)

Der Auftraggeber fand an der bisherigen Anwendung vieles gut gelöst. Neu gebaut wird der Aufbau
darunter: eine kleine Basis und klar getrennte Module. Abläufe, Begriffe, Reihenfolgen und
Gestaltung übernehmen wir aus der ersten Version. Abweichungen brauchen einen Grund. Vor jedem neuen
Modul steht deshalb ein Blick in die entsprechende Stelle dort.

## Helfer brauchen kein Konto (15.12.2026)

Erfasser und Protokollanten melden sich mit Link, QR-Code oder Code an. Ein Konto brauchen nur
Personen, die das Turnier mit leiten oder alles ansehen sollen.

- Es gibt je Turnier und Rolle einen Link. In der ersten Version waren Erfassungslink und
  Turnier-Codes zwei getrennte Wege, hier ist es einer.
- Der Code liegt lesbar in der System-Datenbank, damit die Turnierleitung den QR-Code wieder anzeigen
  kann. Er öffnet nur das Erfassen in diesem einen Turnier.
- Im Link steht der Code hinter dem `#`. Der Browser schickt diesen Teil an keinen Server.
- Die Datenbank prüft Helfer mit derselben Rechtetabelle wie Konten. Alle Routen, die ein Konto
  verlangen, weisen Helfer von sich aus ab.

## Ausbau: sieben Entscheidungen (15.12.2026)

- **Module** schaltet die Turnierleitung je Turnier ein. Ein einfaches Turnier zeigt nur das Nötigste.
- **Einstufung der Spieler** (B1, B2, B3, AB) sind Gesundheitsdaten. Normalerweise gibt es nur das
  Häkchen „sehend“. Eine Regel schaltet die genaue Erfassung ein, die Bundesliga braucht sie. Wird
  die Regel ausgeschaltet, werden die Einstufungen gelöscht. Sie stehen nie auf der öffentlichen Seite.
- **Zwei-Faktor-Anmeldung** ist freiwillig. Administratoren eines Servers im Internet sehen einen
  Hinweis, bis sie eingerichtet ist.
- **Wettbewerbe** haben beliebig viele Spieltage und eine gemeinsame Tabelle.
- **PDF** gibt es nur über das Drucken. Nur dieser Weg erzeugt ein PDF, das Screenreader gut lesen.
- **Gelöschte Turniere** liegen 30 Tage im Papierkorb, danach werden sie endgültig gelöscht.
- **Wo fachlich unklar ist, was richtig ist,** bauen wir eine Option mit einfacher Voreinstellung.

## Spielplan von Hand ändern, Turnier abschließen (15.12.2026)

- Zwei Spiele tauschen ihre Plätze (Zeit und Feld). Abgelehnt wird nur, was eine Mannschaft zweimal
  zur selben Zeit spielen ließe. Alles andere ist ein Hinweis.
- Eine neue Uhrzeit verschiebt dieses Spiel und alle späteren, auf allen Feldern. Gespeichert wird
  nur der Abstand je Zeitfenster (`setting:schedule`). So lassen sich auch Pausen eintragen.
- Ein Spiel wechselt auf ein anderes Feld zur selben Zeit. Liegt dort schon eines, tauschen die beiden.
- „Abgeschlossen“ steht im Turnierdokument, damit es auch in der Halle ohne Internet geht. Der Server
  weist danach Änderungen von allen außer der Turnierleitung ab. Ein fertiges Ergebnis
  (`final`) ändert nur noch die Turnierleitung, das prüft die Datenbank.

## Stammdaten und Schiedsrichter (15.12.2026)

- Vereine, Teams und Schiedsrichter liegen im gemeinsamen Bestand. Ein Turnier **kopiert** daraus und
  merkt sich nur die Kennung des Vereins. So erkennt es Vereinsduelle, und alte Turniere bleiben gleich.
- Lesen darf jedes Konto, ändern nur Administratoren und Manager. Telefonnummern und E-Mail-Adressen
  sehen nur diese beiden. In den Browser-Speicher und in die Halle gehen nur Namen.
- Im Turnier stehen Schiedsrichter ohne Telefon und Adresse. Das Turnier liegt auch auf fremden Geräten.
- Die Einteilung ist ein Vorschlag auf Knopfdruck und danach frei änderbar. Den eigenen Verein und zwei
  Spiele gleichzeitig schlägt das Programm nie vor. Von Hand geht es, mit Hinweis.
- „Internationales Turnier“ ist eine Regel: Land statt Bundesland, Nichtantreten 0:5.

## Digitales Protokoll (15.12.2026)

Abläufe, Tasten und Regeln kommen aus der ersten Version. Anders ist der Unterbau:

- Der Spielstand wird nirgends gespeichert. Er ergibt sich überall aus den Ereignissen, auch in
  Spielplan und Tabelle (`packages/shared/src/protocol.ts`). Es gibt nur noch diese eine Berechnung.
- Ein Tor ist ein Ereignis und zählt als Wurf mit. Gehört es zu einem schon erfassten Wurf, verweist
  es darauf.
- Wer ein korrigiertes Ereignis streicht, streicht es ganz. Das ursprüngliche lebt nicht wieder auf.
  Korrigieren zwei Geräte dasselbe Ereignis ohne Verbindung, zählt die neuere Korrektur.
- „Rückgängig“ nimmt den automatischen Uhr-Stopp zusammen mit seinem Auslöser zurück.
- Die Turnierleitung kann ein Protokoll bestätigen, wieder öffnen und ein Ergebnis festlegen (Protest,
  Abbruch, verlorenes Protokoll). Das sind eigene, unveränderliche Dokumente (`confirmation`).
- Eine Mannschaft ohne Kader lässt sich trotzdem protokollieren, dann nur mit Trikotnummern.
- Mit eingeschaltetem Protokoll gibt es im Spielplan keine Ergebnisfelder. Nur „Nicht angetreten“ bleibt.
- Die Schiedsrichter-Anzeige gehört zu einem Feld. Auf demselben Rechner bekommt sie die Ereignisse
  direkt vom Protokollfenster, auf einem anderen Gerät über den Abgleich.

## Öffentliche Seite und Ausdrucke (15.12.2026)

- Ohne Freigabe ist nichts öffentlich. Die Turnierleitung gibt fünf Teile einzeln frei: Angaben,
  Spielplan, Ergebnisse, Regeln und Torschützen. Namen von Spielern gibt es nur über den letzten.
- Was nach außen geht, baut **eine** Funktion aus einer Liste erlaubter Felder (`publicView` in
  `packages/shared`). Ein neues Feld ist damit erst öffentlich, wenn es dort steht. Schiedsrichter,
  Einstufungen, Betreuer und Protokollanten sind es nie; ein Test hält das fest.
- Der Server rechnet die Seite höchstens alle fünf Sekunden neu, egal wie viele Handys sie ansehen.
- Läuft das Turnier in einer Halle, zeigt der QR-Code auf den zentralen Server. Im Netz der Halle geht
  zusätzlich die Adresse des Hallen-Rechners.
- Ausdrucke sind normale Seiten mit Überschriften und Tabellen. „Als PDF speichern“ im Druckfenster
  ergibt daraus ein PDF, das Screenreader gut lesen.

## Gruppen und Endrunde (15.12.2026)

- Die Spiele der Endrunde stehen **von Anfang an im Spielplan**. Wer darin spielt, rechnet jedes Gerät
  aus den Ergebnissen aus (`resolveGames` in `packages/shared/src/finals.ts`). Einen Schritt „Endrunde
  erzeugen“ wie in der ersten Version gibt es nicht. So geht nichts doppelt, und es klappt ohne Netz.
- Ein Platz steht fest, wenn die Gruppe fertig gespielt ist und kein Gleichstand darauf liegt. Über
  einen Gleichstand und über ein Unentschieden in der Endrunde entscheidet die Turnierleitung.
- Ein gespieltes Endrundenspiel behält seine Mannschaften, auch wenn später ein Gruppenergebnis
  korrigiert wird. Passt beides nicht mehr zusammen, steht ein Hinweis am Spiel.
- Fertige Vorschläge gibt es für eine oder zwei Gruppen. Alles andere legt die Turnierleitung mit
  eigenen Paarungen fest. Eigene Modi lassen sich als Vorlage speichern (Administratoren und Manager);
  ein Turnier bekommt davon eine Kopie.
- Auf der öffentlichen Seite stehen die Mannschaften der Endrunde nur, wenn die Ergebnisse freigegeben
  sind. Sonst würden die Namen die Platzierungen verraten.

## Wettbewerbe über mehrere Spieltage (15.12.2026)

- Jeder Spieltag ist ein eigenes Turnier. Der nächste entsteht aus einem abgeschlossenen und übernimmt
  Mannschaften, Kader, Schiedsrichter, Regeln und auf Wunsch den Spielplan mit getauschten Seiten.
- Der neue Spieltag **trägt die Ergebnisse der früheren mit** (`setting:competition`). Die Gesamttabelle
  braucht damit keine zweite Datenbank und stimmt auch in der Halle und ohne Netz. Wird ein früherer
  Spieltag doch noch korrigiert, holt die Turnierleitung die Ergebnisse per Knopf neu.
- Mannschaften und Spieler behalten ihre Kennung. Mehr verbindet die Spieltage nicht.
- Die Regeln sind am zweiten Spieltag bis zu seinem ersten Ergebnis frei (anders als in der ersten Version). Ein Hinweis
  sagt, dass eine geänderte Wertung auch für die Gesamttabelle gilt.
- Endrundenspiele zählen nicht in der Gesamttabelle. Öffentlich wird sie nur mit eigenem Haken, denn
  sie zeigt auch Ergebnisse früherer Spieltage.

## Zwei-Faktor-Anmeldung und Kontohinweise (15.12.2026)

- Freiwillig für jedes Konto. Ein Administrator ohne zweiten Faktor sieht auf einem über https
  erreichbaren Server eine Empfehlung; in der Halle und auf einem einzelnen Rechner nicht.
- Das Verfahren (TOTP) steht in `apps/server/src/totp.ts` und ist gegen die Prüfwerte des RFC getestet,
  daher keine zusätzliche Bibliothek.
- Falsche Codes zählen auf denselben Zähler wie falsche Passwörter. Jeder Code gilt nur einmal.
- Ein- und Ausschalten verlangt das Passwort. Ein Reset-Link umgeht den zweiten Faktor nicht. Wer die
  App verloren hat, braucht einen anderen Administrator.
- Änderungen am Konto stehen in „Mein Konto“. Hat sie jemand anderes ausgelöst, bleibt oben ein Hinweis
  stehen, bis er bestätigt ist. Eine Mail geht zusätzlich hinaus, wenn der Versand eingerichtet ist.

## Sprachen und Hilfe (15.12.2026)

- Deutsch, Englisch, Französisch und Italienisch. Je Sprache eine Datei in `apps/web/src/texts/`. Deutsch
  gibt die Schlüssel vor, der Compiler meldet jeden fehlenden Text.
- Die Wahl gehört zum Konto, ohne Konto zum Gerät (siehe „Darstellung“). Ohne Wahl zählt die Sprache des Browsers, sonst Englisch. Ein Wechsel lädt die
  Seite neu, dadurch bleibt `t` im ganzen Programm eine einfache Konstante.
- Englisch, Französisch und Italienisch sind **maschinell übersetzt und nicht geprüft**. Das steht auch
  unten auf jeder Seite. Vor einer Veröffentlichung liest sie jemand mit Muttersprache. Zuerst die Fachbegriffe in
  `protocol.actions` prüfen (Strafwurf, Penalty, Freiwurf). Danach `language.unreviewed` leeren.
- Auf Englisch heißt der Strafwurf „Penalty throw“ und das Penalty nach drei Fouls „Team penalty“.
- Die Hilfe ist eine einzige Seite (`/hilfe`), damit die Suche des Browsers alles findet. Das Fragezeichen
  oben öffnet das Thema zur aktuellen Seite.
- Adressen, Tasten und die Mails des Servers bleiben vorerst deutsch.

## Nachbesserungen nach Peters erstem Durchgang (15.12.2026)

- Der nächste Spieltag steht beim Anlegen eines Turniers immer zur Auswahl. Ist noch kein Turnier
  abgeschlossen, steht dort der Grund. Vorher fehlte die Auswahl ohne Hinweis.
- Ein neuer Spieltag übernimmt den Spielort nicht mehr, er wird gleich mit abgefragt.
- Vereine und Schiedsrichter in den Stammdaten stehen in einer Tabelle zum Lesen. „Bearbeiten“ klappt die
  Felder unter der Zeile auf, dort stehen auch die Teams des Vereins.

## Darstellung (15.12.2026)

- Farben, Schriftgröße, Abstand, Breite und Sprache wählt jede Person selbst. Die Wahl liegt am Konto
  (`look` am Benutzer, `PUT /api/me/look`) und gilt auf jedem Gerät. Gäste und Helfer haben kein Konto,
  bei ihnen bleibt sie auf dem Gerät.
- Hat ein Konto noch nichts gewählt, gilt die Wahl des Geräts. Nach dem Abmelden gilt wieder die des Geräts.
  Ohne Verbindung wirkt eine Änderung sofort und geht beim nächsten Start an den Server.
- Kopfzeile (16.12.2026): „Turniere“ als Link, „Verwaltung“ als Menü, dazu Symbole für Darstellung, Hilfe und Konto.
  Symbole nur, wo jeder sie kennt, immer mit Namen für Screenreader, Maus und Tastatur. Höchstens eine Menüebene.
  Menüs liegen über der Seite und verschieben nichts. Die frühere feste Leiste unten war zu voll und ist entfallen,
  die Fußzeile trägt nur noch Impressum und Datenschutz. Im Protokoll, auf der Schiedsrichter-Anzeige und im Druck
  fehlen beide.
- Eigene Farben bestehen aus Hintergrund, Text und Akzent (`shared/look.ts`). Alles andere wird daraus
  berechnet und nötigenfalls nachgezogen. Text unter 4,5:1 lässt sich nicht speichern.
- Die Schiedsrichter-Anzeige behält ihre eigene Wahl, Ausdrucke bleiben schwarz auf weiß.
- Hier ist Schluss: keine weiteren Einstellungen zur Darstellung ohne konkreten Bedarf aus dem Praxistest.

## Standardregeln (15.12.2026)

- Die Vorgabe für neue Turniere steht in den Stammdaten, Reiter „Standardregeln“ (`standardRules.ts`,
  Dokument `standard:rules`). Alle mit Konto sehen sie, nur Administratoren ändern sie.
- Ein neues Turnier bekommt beim Anlegen eine vollständige Kopie. Spätere Änderungen an der Vorgabe
  berühren es nicht. Ein weiterer Spieltag übernimmt die Regeln des vorigen Spieltags.
- „Standardregeln übernehmen“ in den Regeln eines Turniers ersetzt dort alles durch die aktuelle Vorgabe,
  nach Rückfrage. Der Spielmodus bleibt dabei stehen.
- „Begegnungen“ (einmal oder Hin- und Rückspiel) ist seit dem 16.12.2026 keine Standardregel mehr, sondern gehört
  allein zum Spielmodus des Turniers. Der Server nimmt den Wert nicht an und übergeht alte Einträge.
- **Mit dem ersten Ergebnis oder Spielprotokoll sind alle Regeln eines Turniers gesperrt**, auch dieser
  Knopf. Ausnahme ist, was die Schiedsrichter-Anzeige zeigt, denn das ändert nur die Darstellung. Die
  Sperre sitzt in der Oberfläche: Ein Gerät ohne Verbindung weiß nichts vom ersten Ergebnis der anderen.
- Keine Versionen wie in der ersten Anwendung, die haben verwirrt. Dafür gibt es einen Knopf zurück zu
  den Vorgaben des Programms.
- Ein Hallen-Server hat seine eigene Vorgabe. Übernommene Turniere bringen ihre Regeln ohnehin mit.

## Ruhige Anzeige (15.12.2026)

- **Regel: Eine Eingabe verschiebt nichts auf dem Bildschirm.** Wer stark vergrößert, verliert sonst die
  Stelle. Tabellen mit Eingaben haben feste Spalten (`.form-table`, `.schedule`, `.data-table.even`), der
  Platz für den Rollbalken bleibt immer frei, und eine Fehlermeldung steht neben dem Feld.
- Ein Regelfeld, das gerade nichts bewirkt (Silbernes Tor ohne Verlängerung), wird gesperrt statt
  ausgeblendet. Ein Hinweistext hat nach dem Umschalten denselben Wortlaut.
- Ausnahme: Was jemand ausdrücklich aufklappt oder als Modul einschaltet, darf Platz nehmen.
- Reihenfolge bei Gleichstand: vier Kriterien, mit Pfeilen geordnet, je Turnier und als Vorgabe. Freiwürfe
  sind kein fünftes Kriterium, denn das Programm kennt ihr Ergebnis nicht. In der ersten Anwendung standen
  sie in der Liste, ohne etwas zu bewirken. Danach entscheidet die Turnierleitung in der Tabelle.
- Hilfe und eigene Farben stehen zusätzlich als Symbole oben, mit Namen für Screenreader und als Tooltip.

## Turnierliste (15.12.2026)

- Drei Abschnitte, der Status steht in der Überschrift: „Aktuell“ (heute, Termin vorbei oder schon
  Ergebnisse, nicht abgeschlossen), „Geplant“ (nächster Termin zuerst), „Abgeschlossen“ (nach Jahren aufklappbar, das
  neueste offen). Niemand pflegt einen Status von Hand, nur das Abschließen ist ein bewusster Schritt.
- Offene Turniere mit vergangenem Termin tragen einen Hinweis. Ab neun Turnieren gibt es ein Suchfeld.
- Dieselbe Liste dient der Startseite ohne Anmeldung, dort ohne den Hinweis.

## Abgleich mit der ersten Anwendung (16.12.2026)

- **Begonnen ist ein Spiel mit dem ersten Ergebnis oder Protokoll-Ereignis**, auch bei 0:0
  (`begunGames()` in `protocol.ts`). Davon hängen alle Sperren ab: Regeln, Anzahl der Gruppen und
  Einteilung, Endrunde und digitales Protokoll als Bausteine, neuer Spielplan, Platz und Uhrzeit des
  Spiels, Entfernen der Mannschaft. Wer noch in keiner Gruppe ist, lässt sich weiterhin einteilen.
- Größe und Paarungen der Endrunde bleiben offen, bis ihr erstes Spiel begonnen hat.
- Wer in einem Protokoll steht, lässt sich nicht mehr aus dem Kader entfernen. Sonst fehlte der Name im
  Spielbericht und bei den Torschützen.
- Tragen zwei Geräte ohne Verbindung für dasselbe Spiel Verschiedenes ein, gewinnt nicht still eines:
  Der Spielplan zeigt beide, die Turnierleitung wählt.
- Passwörter: Länge zählt, dazu eine kurze Sperrliste echter Klassiker. Sie bleibt absichtlich kurz.
- Die Anmeldung bremst je Konto, nicht je Adresse: In einer Halle teilen sich alle eine Adresse.
- „Angemeldet bleiben“ steuert nur, ob das Schließen des Browsers abmeldet. Nach 12 Stunden ohne Nutzung
  endet die Anmeldung immer.
- Nachmeldungen und neue Einstufungen nach dem ersten Spiel einer Mannschaft (Spezifikation 5.3): Der Kader
  weist darauf hin, gesperrt wird nichts. Ausnahmen entscheidet die Turnierleitung.

## Nach Peters Durchgang (16.12.2026)

- **Rechte an einem Turnier: Auswahlliste statt E-Mail-Adresse.** Administratoren sehen alle Konten. Alle
  anderen sehen nur, wen sie eingeladen haben oder wer schon Rechte in einem von ihnen geleiteten Turnier
  hat. Damit bleibt es dabei, dass niemand über diesen Weg alle Konten sieht. Der Server prüft die Auswahl.
- QR-Codes auf der Seite „Zugriff“ sind zugeklappt, und es ist höchstens einer offen (`FoldedQrCode`).
- Gesperrte Felder sind grau mit gestricheltem Rand, der Text behält den vollen Kontrast.
- Fertige Ergebnisse ändert jede Turnierleitung des Turniers, nicht nur ein Administrator. Erfasser und
  Protokollant können es nicht, das prüft die Datenbank.
- **Fertige Turniermodi sind reine Daten** (`modePresets.ts`), im selben Format wie selbst gespeicherte
  Vorlagen. Ein weiterer Modus ist ein Eintrag dort und ein Name in den Texten. Ein späterer Editor
  muss nur ein `ModeSettings` schreiben. Jeder Modus wird im Test bis zum Ende durchgespielt.
- Drei Gruppen gibt es nicht als fertigen Modus: Dafür müsste man Zweite verschiedener Gruppen miteinander
  vergleichen. Dieses Kriterium („bester Zweiter“) kennt `Source` noch nicht.
- Impressum und Datenschutzerklärung gibt es nur auf Deutsch. Wer die Installation betreibt, trägt ein
  Administrator in der App ein, es steht nicht im Programm. Die Datenschutzerklärung beschreibt, was die
  Anwendung wirklich tut, und wird mit jeder Änderung daran angepasst.
- **Felder (16.12.2026):** Eine Gruppe kann ein festes Spielfeld bekommen (`groupFields` im Modus, nur bei mehreren
  Feldern). Voreinstellung ist die freie Verteilung, weil sie mehr Pausen lässt. Passt der Spielplan nicht mehr zur
  Zahl der Felder oder zur Zuordnung, sagt das der Spielplan. Neu erzeugt wird er nie von selbst.
- **Eine Seite „Spielmodus“ (16.12.2026):** Wer gegen wen spielt, steht an einer Stelle: Begegnungen, Gruppen und
  Endrunde. Das Modul „Gruppen und Endrunde“ gibt es nicht mehr, voreingestellt ist jeder gegen jeden. „Begegnungen“
  liegt technisch weiter bei den Regeln (`rules.mode`), gehört aber nicht zu den Standardregeln. Felder und Beginn
  bleiben in den Regeln.
- **Finale zuletzt:** Bei mehreren Feldern folgen Spiel um Platz 3 und Finale nacheinander auf demselben Feld.
  Die Turnierleitung wählt das Feld oder lässt beide gleichzeitig spielen (`finalField`).
- **Einstellungen in der App statt in einer Datei (16.12.2026):** Betreiber, E-Mail-Versand und Adresse pflegt ein
  Administrator unter „Einstellungen“. Wer die App selbst installiert, muss dafür keine Datei bearbeiten.
- **Eigener Rechner für die App (16.12.2026):** Sie teilt sich keine CouchDB mit der ersten Anwendung. Der App-Server
  hat dort alle Rechte und könnte sonst auch die alten Daten verändern.
- **Demo (16.12.2026):** Eine eigene Installation mit `DEMO=true`, vorerst ohne nächtliches Zurücksetzen. Zugang nur
  auf Einladung. Auf jeder Seite steht, dass man nur erfundene Namen nehmen soll.
