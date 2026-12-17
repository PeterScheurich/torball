// The help page in all languages. One entry per topic, each text is one paragraph. The ids of topics
// about one area of a tournament are the name of that area in the address, so the help link can open
// the right one. German first; the others are not yet proofread by native speakers.
// Whoever changes a limit, a role or a way to recover something: search here too.
import type { Language } from "../i18n.ts";

export const TOPICS = ["zuschauer", "start", "regeln", "mannschaften", "modus", "schiedsrichter", "spielplan", "protokoll", "tabelle", "zugriff", "drucken", "abschluss", "stammdaten", "halle", "offline", "darstellung", "konto", "benutzer", "einstellungen", "eigene"] as const;
export type Topic = (typeof TOPICS)[number];
interface Help {
  title: string;
  intro: string;
  contents: string;
  topics: Record<Topic, { title: string; text: string[] }>;
}

const de: Help = {
  title: "Hilfe",
  intro: "Hier steht kurz, wie die einzelnen Teile funktionieren. Fast alles wird sofort gespeichert, einen Speichern-Knopf gibt es deshalb nur selten.",
  contents: "Themen",
  topics: {
    zuschauer: {
      title: "Für Zuschauer",
      text: [
        "Die Seite eines Turniers zeigt, was die Turnierleitung freigegeben hat: Infos, Spielplan, Tabelle und Regeln. Anmelden musst du dich dafür nicht. Die Seite holt alle 15 Sekunden den neuesten Stand.",
        "Ganz oben im Spielplan steht am Turniertag, welches Spiel läuft und welches als Nächstes kommt. Unter „Spiele auswählen“ zeigst du nur die Spiele einer Mannschaft an.",
        "Mit einem Screenreader springst du am schnellsten mit der Taste für Überschriften zum gewählten Bereich und mit der Taste für Tabellen zum Spielplan. In der Tabelle stehen die Punkte gleich nach der Mannschaft.",
        "Magst du keine Tabellen, setz im Spielplan oder in der Tabelle das Häkchen „Als Liste statt als Tabelle“. Dann steht jedes Spiel und jeder Platz als eigener Satz da. Das Gerät merkt sich diese Wahl.",
        "Über „Darstellung“ oben auf der Seite änderst du Schriftgröße, Farben, Kontrast und Sprache. Der Name „Torball-Turniere“ führt zur Liste aller öffentlichen Turniere.",
      ],
    },
    start: {
      title: "Ein Turnier anlegen",
      text: [
        "Wähle auf der Seite „Turniere“ den Knopf „Neues Turnier anlegen“. Das Programm führt dich durch Name und Datum, Regeln, Mannschaften und Spielplan. Du kannst jederzeit aufhören und später weitermachen.",
        "Am Anfang entscheidest du, was dieses Turnier nutzt: die Einteilung der Schiedsrichter und das digitale Protokoll. Was du nicht brauchst, erscheint auch nicht. In der Übersicht lässt sich das später ändern.",
        "Die Übersicht zeigt immer, was als Nächstes zu tun ist. „Turnier prüfen“ sucht nach Auffälligkeiten, zum Beispiel doppelten Trikotnummern. Das sind nur Hinweise, entscheiden kannst du selbst.",
        "Die Liste zeigt zuerst, was heute stattfindet, schon Ergebnisse hat oder noch abgeschlossen werden muss, dann geplante Turniere. Abgeschlossene stehen darunter nach Jahren. Ein Turnier wandert dorthin, sobald die Turnierleitung es in der Übersicht abschließt. Unter „Weitere öffentliche Turniere“ findest du, was andere veröffentlicht haben. Ändern kann ein Turnier nur, wer dafür freigegeben ist, das gilt auch für Manager.",
      ],
    },
    regeln: {
      title: "Regeln",
      text: [
        "Hier stehen Spielzeit, Pausen, Anzahl der Felder, Punkte und Kadergröße. Aus Spielzeit und Pausen ergibt sich, wie lange ein Spiel das Feld belegt.",
        "Änderst du die Zeiten nach dem Erzeugen des Spielplans, bietet der Spielplan an, die Uhrzeiten anzupassen.",
        "Die genaue Einstufung (B1, B2, B3) wird nur erfasst, wenn du sie einschaltest. Das sind Gesundheitsdaten. Sie erscheinen nie auf der öffentlichen Seite und kommen nur auf Geräte der Turnierleitung. Helfer-Geräte und Personen mit Leserechten sehen Namen und Nummern, aber keine Einstufung.",
        "Neue Turniere beginnen mit den Standardregeln. Die stehen in den Stammdaten, ändern können sie Administratoren.",
        "Die Reihenfolge bei Gleichstand legst du mit den Pfeilen fest.",
        "Sobald es ein Ergebnis oder ein Spielprotokoll gibt, sind die Regeln gesperrt. Vorher kannst du sie frei ändern oder mit „Standardregeln übernehmen“ auf die aktuelle Vorgabe setzen. War ein Ergebnis nur ein Versehen, gib die Regeln frei, indem du es wieder löschst. Ab demselben Zeitpunkt stehen auch die Gruppen, das digitale Protokoll und die begonnenen Spiele im Spielplan fest. Die Endrunde bleibt offen, bis ihr erstes Spiel beginnt.",
      ],
    },
    mannschaften: {
      title: "Mannschaften und Kader",
      text: [
        "Trag die Mannschaften ein oder übernimm sie aus den Stammdaten. Unter jeder Mannschaft kannst du den Kader und bis zu drei Trainer oder Betreuer aufklappen.",
        "Der Kader ist nur nötig, wenn du das digitale Protokoll nutzt oder einen Spielbericht drucken möchtest.",
        "Nach dem ersten Spiel einer Mannschaft sind Nachmeldungen nach den Regeln nicht mehr vorgesehen. Das Programm weist dann im Kader darauf hin, sperrt aber nichts.",
        "Eine Mannschaft mit Ergebnissen oder einem begonnenen Protokoll lässt sich nicht mehr entfernen.",
      ],
    },
    modus: {
      title: "Spielmodus",
      text: [
        "Unter „Spielmodus“ steht, wer gegen wen spielt. Voreingestellt ist jeder gegen jeden. Wenn dir das reicht, musst du dort nichts ändern. Für Hin- und Rückspiele stellst du „Begegnungen“ um.",
        "Du kannst bis zu vier Gruppen bilden und die Mannschaften auslosen oder von Hand verteilen. Danach folgen je nach Einstellung Viertelfinale, Halbfinale, Finale und Platzierungsspiele. Am schnellsten geht es mit einem fertigen Modus: auswählen, übernehmen, Gruppen auslosen.",
        "Stehen in den Regeln mehrere Spielfelder, kannst du jeder Gruppe ein festes Feld geben. Das Spiel um Platz 3 und das Finale kommen dann zuletzt, nacheinander auf demselben Feld. Auch das lässt sich umstellen.",
        "Die Spiele nach der Gruppenphase stehen von Anfang an im Spielplan. Wer dort spielt, ergibt sich von selbst aus den Ergebnissen.",
        "Bei Gleichstand, den die Regeln nicht entscheiden, und bei einem Unentschieden in der Endrunde fragt das Programm die Turnierleitung.",
        "Passt der Vorschlag nicht, lege die Paarungen selbst fest. Einen eigenen Modus kannst du als Vorlage für andere Turniere speichern.",
      ],
    },
    schiedsrichter: {
      title: "Schiedsrichter",
      text: [
        "Trag ein, wer pfeifen kann und zu welchem Verein die Person gehört. Auf Wunsch schlägt das Programm eine Einteilung vor. Es vermeidet Spiele des eigenen Vereins.",
        "Jedes Spiel lässt sich von Hand ändern. Passt etwas nicht, steht ein Hinweis dabei. Für jede Person gibt es eine eigene Seite zum Ausdrucken.",
      ],
    },
    spielplan: {
      title: "Spielplan und Ergebnisse",
      text: [
        "„Spielplan erzeugen“ verteilt die Spiele so, dass möglichst niemand ohne Pause zweimal spielt. Danach kannst du Spiele mit den Pfeilen tauschen oder am Anfasser ziehen, ihnen eine andere Nummer geben, mit ⇄ die Seiten der beiden Mannschaften wechseln, Uhrzeiten ändern und bei mehreren Feldern das Feld wechseln.",
        "Unter „Spiele auswählen“ zeigst du nur die Spiele einer Mannschaft, einer Gruppe oder eines Feldes, oder nur die ohne Endergebnis. Beim Ändern von Hand tauschen die Pfeile dann mit dem nächsten Spiel, das zu sehen ist.",
        "Ergebnisse trägst du direkt beim Spiel ein. Gespeichert wird, sobald beide Zahlen da sind und du das Spiel verlässt. „Nicht angetreten“ wertet das Spiel für die andere Mannschaft.",
        "Mit „Fertig“ wird ein Ergebnis endgültig. Danach kann es nur noch die Turnierleitung ändern.",
        "Sobald es Ergebnisse gibt, lässt sich der Spielplan nicht mehr neu erzeugen.",
        "Nutzt das Turnier das digitale Protokoll, kommen die Ergebnisse von dort. Im Spielplan bleibt dann nur „Nicht angetreten“.",
      ],
    },
    protokoll: {
      title: "Digitales Protokoll",
      text: [
        "Das Protokoll erfasst Würfe, Tore, Fouls, Auszeiten und Wechsel während des Spiels. Öffne es im Spielplan beim jeweiligen Spiel. Es lässt sich mit Knöpfen oder ganz mit der Tastatur bedienen. Alle Tasten stehen auf der Seite mit dem Verlauf.",
        "Wähle zuerst die Aufstellung und starte dann die Uhr. Bei Tor, Foul, Strafwurf, Penalty und Auszeit hält die Uhr von selbst an. Weiter geht es erst, wenn du sie wieder startest.",
        "Nichts wird wirklich gelöscht: Ein falscher Eintrag wird gestrichen und bleibt im Verlauf sichtbar. Am Ende unterschreibt, wer das Protokoll geführt hat.",
        "Für die Schiedsrichter gibt es eine eigene Anzeige. Öffne sie auf demselben Rechner in einem zweiten Fenster und schieb es auf den zweiten Bildschirm.",
        "Bitte lass immer nur ein Gerät schreiben. Schreibt ein zweites mit, warnt das Programm.",
        "Bist du fertig, schließt du das Protokoll unter „Verlauf und Abschluss“ ab. Wieder öffnen kann es nur die Turnierleitung. Auf Wunsch muss sie jedes Protokoll bestätigen, das stellst du in den Regeln ein. Im Verlauf lässt sich auch vermerken, dass jemand anderes weiterschreibt oder dass eine Mannschaft protestiert. Nach einem Protest oder Abbruch kann die Turnierleitung ein Ergebnis festlegen.",
      ],
    },
    tabelle: {
      title: "Tabelle und Wettbewerbe",
      text: [
        "Die Tabelle rechnet sich aus den Ergebnissen. Bei Punktgleichheit zählt zuerst, was die Regeln vorsehen. Bleibt es gleich, legt die Turnierleitung die Reihenfolge fest.",
        "Geht ein Wettbewerb über mehrere Spieltage, schließe den ersten ab. Wähle dann beim Anlegen eines neuen Turniers, auf welchen Spieltag es folgt. Datum und Ort sind eigene Angaben. Mannschaften und Kader werden übernommen, auf Wunsch auch der Spielplan mit getauschten Seiten. Die Gesamttabelle zählt alle Spieltage zusammen.",
        "Spiele der Endrunde zählen nicht in die Gesamttabelle.",
      ],
    },
    zugriff: {
      title: "Helfer, Rechte und öffentliche Seite",
      text: [
        "Wer Ergebnisse oder das Protokoll erfasst, braucht kein Konto. Erzeuge einen Link und gib ihn weiter, am einfachsten als QR-Code. Mit einem neuen Link werden alle Geräte abgemeldet, die den alten benutzt haben.",
        "Wer das Turnier mit leiten soll, braucht ein Konto. Wähle die Person in der Liste aus. Dort steht, wen du eingeladen hast oder wer schon in einem deiner Turniere Rechte hat. Fehlt jemand, kann ein Administrator helfen. Wer nur zusehen soll, bekommt die Rolle „Lesen“. Es ist immer nur ein QR-Code zu sehen, damit niemand den falschen scannt.",
        "Auf der öffentlichen Seite ist zunächst nichts zu sehen. Du gibst jeden Teil einzeln frei. Namen von Torschützen erscheinen nur, wenn du das ausdrücklich einschaltest.",
        "Im öffentlichen Spielplan lassen sich die Spiele auswählen: nach Mannschaft, Gruppe und Feld, und auf Wunsch nur die ohne Endergebnis. Die Auswahl steht in der Adresse. So kannst du zum Beispiel einen Link zu den Spielen einer Mannschaft weitergeben.",
      ],
    },
    drucken: {
      title: "Ausdrucke und PDF",
      text: [
        "In der Übersicht findest du Ausdrucke für Turnierinformationen, Spielplan, Ergebnisse und die Einteilung der Schiedsrichter. Den Spielbericht gibt es beim Protokoll des Spiels.",
        "Für ein PDF wähle im Druckfenster „Als PDF speichern“. Überschriften und Tabellen bleiben darin für Screenreader erkennbar.",
      ],
    },
    abschluss: {
      title: "Abschließen und löschen",
      text: [
        "Sind alle Ergebnisse da, kannst du das Turnier in der Übersicht abschließen. Danach ist es nur noch lesbar. Die Turnierleitung kann es wieder öffnen.",
        "Ein gelöschtes Turnier liegt 30 Tage im Papierkorb und lässt sich so lange wiederherstellen. Ein Konto kann höchstens 100 Turniere haben, der Papierkorb zählt mit. Wer mehr braucht, leert den Papierkorb oder fragt einen Administrator.",
      ],
    },
    stammdaten: {
      title: "Stammdaten",
      text: ["Vereine, Teams und Schiedsrichter, die immer wieder dabei sind, kannst du einmal in den Stammdaten anlegen. Ein Turnier bekommt davon eine Kopie. Spätere Änderungen an den Stammdaten verändern kein bestehendes Turnier.", "Ändern können die Stammdaten Administratoren und Manager, ansehen kann sie jeder mit Konto. Ein neuer Verein bekommt seine Teams über „Bearbeiten“ in der Tabelle."],
    },
    halle: {
      title: "In der Halle ohne Internet",
      text: [
        "Ein Rechner in der Halle kann das Turnier für den Spieltag übernehmen. Er braucht dafür eine eigene Installation und einmal eine Verbindung zum zentralen Server. Den Kopplungscode erzeugst du auf dem zentralen Server unter „Verwaltung“, „Hallen-Server“. Ein Konto kann bis zu 10 Hallen-Server gekoppelt haben.",
        "Solange die Halle das Turnier hat, ist es auf dem zentralen Server gesperrt. Besteht eine Verbindung, gehen alle Änderungen von selbst dorthin. Nach dem Spieltag gibst du das Turnier zurück.",
        "Die Geräte der Helfer müssen im selben Netzwerk sein wie der Rechner in der Halle.",
        "Fällt der Rechner in der Halle aus, kann die Turnierleitung die Sperre auf dem zentralen Server aufheben. Es gilt dann der Stand, der zuletzt dort angekommen ist.",
      ],
    },
    offline: {
      title: "Wenn die Verbindung abbricht",
      text: [
        "Arbeite einfach weiter. Alle Eingaben bleiben auf deinem Gerät und werden übertragen, sobald der Server wieder erreichbar ist. Im Turnier steht, ob noch etwas aussteht.",
        "Lösche in dieser Zeit nicht die Browserdaten. Anmelden kannst du dich nur mit Verbindung.",
      ],
    },
    darstellung: {
      title: "Schrift, Farben und Abstände",
      text: [
        "Oben auf jeder Seite öffnet das Symbol mit der Farbpalette das Menü „Darstellung“. Dort wählst du Farben, Schriftgröße, Abstand, Breite und Sprache. Jede Änderung wirkt sofort.",
        "Die Einstellungen gehören zu deinem Konto und gelten auf jedem Gerät, auf dem du dich anmeldest. Ohne Konto und als Helfer gelten sie nur auf dem Gerät.",
        "Unter „Eigene Farben“ machst du dir aus drei Grundfarben eine eigene Zusammenstellung. Ist der Text darauf zu schlecht lesbar, lässt sie sich nicht speichern.",
        "Ausdrucke sind immer schwarz auf weiß. Die Anzeige für die Schiedsrichter hat eine eigene Einstellung für hell und dunkel.",
      ],
    },
    konto: {
      title: "Konto und Passwort",
      text: [
        "Unter „Mein Konto“ änderst du deinen Namen, deine E-Mail-Adresse und dein Passwort und schaltest die Zwei-Faktor-Anmeldung ein. Ein langer Satz aus mehreren Wörtern ist ein gutes Passwort, Sonderzeichen sind nicht nötig. Verschickt der Server E-Mails, gilt eine neue Adresse erst, wenn du den Link in der Mail an diese Adresse öffnest.",
        "Nach fünf falschen Versuchen ist die Anmeldung kurz gesperrt, bei weiteren Versuchen länger, höchstens 30 Minuten. Die Sperre endet von selbst. Auf einem Gerät, mit dem du dich schon einmal angemeldet hast, gilt sie nicht: Fremde, die dein Passwort raten, sperren dich so nicht aus.",
        "Passwort vergessen? Auf der Anmeldeseite kannst du einen Link anfordern. Verschickt der Server keine Mails, kann dir ein Administrator einen Link geben. Er kann auch die Zwei-Faktor-Anmeldung ausschalten, wenn du keinen Zugriff mehr auf die App hast.",
        "Ändert jemand anderes etwas an deinem Konto, siehst du beim nächsten Besuch einen Hinweis.",
      ],
    },
    benutzer: {
      title: "Benutzer und Rollen",
      text: [
        "Wer ein Konto braucht, bekommt eine Einladung. Einladen können Administratoren und Manager unter „Verwaltung“, „Benutzer“. Der Link darin gilt sieben Tage, danach lässt sich die Einladung erneut senden.",
        "Ein Benutzer legt eigene Turniere an und arbeitet in denen mit, die ihm freigegeben sind. Ein Manager darf außerdem Personen einladen, die Stammdaten ändern und Vorlagen für den Spielmodus speichern. Ein Administrator sieht alle Turniere und alle Konten und pflegt die Einstellungen.",
        "Auch ein Manager sieht fremde Turniere nur, wenn sie öffentlich sind oder ihm freigegeben wurden. In der Benutzerliste stehen bei ihm nur er selbst und die Personen, die er eingeladen hat.",
        "Administratoren können die Rolle einer Person ändern, einen Link für ein neues Passwort erzeugen und ein Konto sperren. Wer gesperrt wird, ist sofort auf allen Geräten abgemeldet.",
        "Solche Änderungen an anderen Konten und Einladungen als Manager oder Administrator bestätigst du mit deinem eigenen Passwort. Das Feld dafür steht oben auf der Seite. So kann niemand, der kurz an deinem Gerät sitzt, Rechte verteilen.",
      ],
    },
    einstellungen: {
      title: "Einstellungen der Installation",
      text: [
        "Diese Seite sehen nur Administratoren. Du findest sie unter „Verwaltung“, „Einstellungen“.",
        "Wer die App selbst installiert, trägt dort zuerst seine Angaben für Impressum und Datenschutz ein. Beides ist öffentlich.",
        "Für den E-Mail-Versand brauchst du die Zugangsdaten deines Mail-Anbieters und die Adresse der App. Schick zuerst eine Testmail an dich selbst und schalte den Versand danach ein. Änderst du Server, Anschluss, Verschlüsselung oder Benutzer, gibst du das Passwort des Mail-Servers neu ein.",
        "Mit „Sicherung herunterladen“ bekommst du eine Datei mit allen Daten. Zurückspielen lässt sie sich auf dem Server mit dem Befehl „einspielen“.",
        "Kommt kein Administrator mehr in sein Konto, hilft auf dem Server der Befehl „notzugang“. Er zeigt einen Link für ein neues Passwort.",
      ],
    },
    eigene: {
      title: "Eine eigene Installation",
      text: [
        "Du kannst Torball-Turniere auch selbst betreiben, für deinen Verein oder deinen Verband. Die Anwendung ist kostenlos und quelloffen (Lizenz AGPL 3.0). Deine Daten liegen dann nur auf deinem eigenen Server.",
        "Du brauchst einen kleinen Server mit Debian oder Ubuntu und jemanden, der sich damit auskennt. Ein Skript richtet alles ein. Eine einfache Installation für Windows ist in Arbeit.",
        "Programm und Anleitung: https://github.com/PeterScheurich/Torball",
      ],
    },
  },
};

const en: Help = {
  title: "Help",
  intro: "This page briefly explains how the parts work. Almost everything is saved immediately, so there are few save buttons.",
  contents: "Topics",
  topics: {
    zuschauer: {
      title: "For spectators",
      text: [
        "The page of a tournament shows what its management has released: information, schedule, standings and rules. You do not need to log in. The page fetches the latest state every 15 seconds.",
        "On the day of the tournament, the top of the schedule says which game is being played and which comes next. Under “Choose games” you can show only the games of one team.",
        "With a screen reader, the quickest way is the key for headings to reach the chosen section and the key for tables to reach the schedule. In the standings, the points come right after the team.",
        "If you do not like tables, tick “As a list instead of a table” in the schedule or the standings. Every game and every place is then a sentence of its own. The device remembers this choice.",
        "Under “Display” at the top of the page you change text size, colours, contrast and language. The name “Torball-Turniere” leads to the list of all public tournaments.",
      ],
    },
    start: {
      title: "Creating a tournament",
      text: [
        "On the page “Tournaments”, choose “Create new tournament”. The program guides you through name and date, rules, teams and schedule. You can stop at any time and continue later.",
        "At the start you decide what this tournament uses: referee assignments and the digital match record. What you do not need does not appear. You can change this later in the overview.",
        "The overview always shows what to do next. “Check tournament” looks for anything unusual, such as duplicate shirt numbers. These are only hints, the decision is yours.",
        "The list first shows what takes place today, already has results or still has to be closed, then planned tournaments. Closed ones follow below by year. A tournament moves there as soon as its management closes it in the overview. Under “Other public tournaments” you find what others have published. Only people with access to a tournament can change it, and that goes for managers too.",
      ],
    },
    regeln: {
      title: "Rules",
      text: [
        "This is where you set playing time, breaks, number of fields, points and squad size. Playing time and breaks determine how long a game occupies the field.",
        "If you change the times after creating the schedule, the schedule offers to update its times.",
        "The exact classification (B1, B2, B3) is only recorded if you switch it on. This is health data. It never appears on the public page and only reaches devices of the tournament lead. Helper devices and people with read rights see names and numbers, but no classification.",
        "New tournaments start with the standard rules. You find them in the master data, administrators can change them.",
        "You set the order after a tie with the arrows.",
        "As soon as there is a result or a match record, the rules are locked. Before that you can change them freely or use “Apply standard rules” to set the current defaults. If a result was only a mistake, delete it to unlock the rules. From the same moment the groups, the digital match record and the games that have begun are fixed too. The finals stay open until their first game begins.",
      ],
    },
    mannschaften: {
      title: "Teams and squads",
      text: [
        "Enter the teams or copy them from the master data. Below each team you can open the squad and up to three coaches or assistants.",
        "The squad is only needed if you use the digital match record or want to print a match report.",
        "After a team's first game, the rules no longer provide for late entries. The program then points this out in the squad but locks nothing.",
        "A team with results or a match record that has begun can no longer be removed.",
      ],
    },
    modus: {
      title: "Format",
      text: [
        "“Format” says who plays whom. Everyone against everyone is preset. If that is enough for you, there is nothing to change. For home and away matches, change “Matches”.",
        "You can form up to four groups and draw the teams or assign them by hand. Depending on your settings, quarterfinals, semifinals, a final and placement games follow. The quickest way is a ready-made mode: pick it, copy it, draw the groups.",
        "If the rules have more than one field, you can give each group its own field. The game for place 3 and the final then come last, one after the other on the same field. You can change that too.",
        "The games after the group stage are in the schedule from the beginning. Who plays in them follows from the results by itself.",
        "If teams are tied and the rules do not decide, or if a game in the finals ends in a draw, the program asks the tournament management.",
        "If the suggestion does not suit you, set up the games yourself. You can save your own format as a template for other tournaments.",
      ],
    },
    schiedsrichter: {
      title: "Referees",
      text: [
        "Enter who can referee and which club they belong to. If you like, the program suggests assignments. It avoids games of the referee's own club.",
        "Every game can be changed by hand. If something does not fit, a note is shown. There is a page to print for each person.",
      ],
    },
    spielplan: {
      title: "Schedule and results",
      text: [
        "“Create schedule” arranges the games so that, if possible, nobody plays twice without a break. After that you can swap games with the arrows or drag them by the handle, give them another number, swap the sides of the two teams with ⇄, change times and, with several fields, change the field.",
        "Under “Choose games” you can show only the games of one team, group or field, or only those without a final result. When editing by hand, the arrows then swap with the next game that is shown.",
        "Enter results directly next to the game. They are saved once both numbers are there and you leave the game. “Did not appear” scores the game for the other team.",
        "“Final” makes a result final. After that only the tournament management can change it.",
        "Once there are results, the schedule can no longer be created again.",
        "If the tournament uses the digital match record, the results come from there. In the schedule only “Did not appear” remains.",
      ],
    },
    protokoll: {
      title: "Digital match record",
      text: [
        "The record captures throws, goals, fouls, time-outs and substitutions during the game. Open it in the schedule next to the game. You can use buttons or only the keyboard. All keys are listed on the page with the event list.",
        "First choose the line-up, then start the clock. The clock stops by itself for a goal, foul, penalty throw, team penalty or time-out. It only continues when you start it again.",
        "Nothing is really deleted: a wrong entry is struck and stays visible in the event list. At the end, the person who kept the record signs it.",
        "There is a separate display for the referees. Open it in a second window on the same computer and move it to the second screen.",
        "Please let only one device record at a time. If a second one does so too, the program warns you.",
        "When you are done, close the record on the page with the event list. Only the tournament management can open it again. If you like, the management has to confirm every record, you set this in the rules. On the same page you can note that somebody else continues the record or that a team protests. After a protest or an abandoned game, the management can set a result.",
      ],
    },
    tabelle: {
      title: "Standings and competitions",
      text: [
        "The standings are calculated from the results. If teams have the same points, the rules decide first. If they are still tied, the tournament management sets the order.",
        "If a competition has several matchdays, close the first one. Then, when creating a new tournament, choose the matchday it follows. Date and venue are its own. Teams and squads are copied, and the schedule with swapped sides too if you like. The overall standings add up all matchdays.",
        "Games of the finals do not count towards the overall standings.",
      ],
    },
    zugriff: {
      title: "Helpers, rights and public page",
      text: [
        "People who enter results or keep the match record do not need an account. Create a link and pass it on, most easily as a QR code. A new link signs out all devices that used the old one.",
        "Anyone who helps to manage the tournament needs an account. Choose the person from the list. It shows people you invited or who already have access to one of your tournaments. If somebody is missing, an administrator can help. People who should only look get the role “Read only”. Only one QR code is shown at a time, so that nobody scans the wrong one.",
        "At first nothing is shown on the public page. You release each part separately. Names of goal scorers only appear if you explicitly switch that on.",
        "In the public schedule, games can be filtered by team, group and field, or limited to those without a final result. The choice is part of the address, so you can share a link to the games of one team.",
      ],
    },
    drucken: {
      title: "Printouts and PDF",
      text: [
        "In the overview you find printouts for tournament information, schedule, results and referee assignments. The match report is available with the record of the game.",
        "For a PDF, choose “Save as PDF” in the print window. Headings and tables remain recognisable for screen readers.",
      ],
    },
    abschluss: {
      title: "Closing and deleting",
      text: [
        "Once all results are in, you can close the tournament in the overview. After that it can only be read. The tournament management can open it again.",
        "A deleted tournament stays in the trash for 30 days and can be restored during that time. An account can have up to 100 tournaments, the trash included. If you need more, empty the trash or ask an admin.",
      ],
    },
    stammdaten: {
      title: "Master data",
      text: ["You can enter clubs, teams and referees that take part again and again once in the master data. A tournament receives a copy. Later changes to the master data do not affect existing tournaments.", "Administrators and managers can change the master data, everybody with an account can look at it. You add the teams of a club with “Edit” in the table."],
    },
    halle: {
      title: "At the venue without internet",
      text: [
        "A computer at the venue can take over the tournament for the matchday. It needs its own installation and, once, a connection to the central server. You create the pairing code on the central server under “Administration”, “Venue server”. An account can have up to 10 hall servers linked.",
        "While the venue holds the tournament, it is locked on the central server. Whenever there is a connection, all changes go there by themselves. After the matchday you return the tournament.",
        "The helpers' devices must be on the same network as the computer at the venue.",
        "If the computer at the venue breaks down, the tournament management can remove the lock on the central server. What arrived there last then counts.",
      ],
    },
    offline: {
      title: "If the connection is lost",
      text: [
        "Just keep working. All entries stay on your device and are transferred once the server can be reached again. The tournament shows whether anything is still waiting.",
        "Do not delete your browser data during this time. You can only sign in with a connection.",
      ],
    },
    darstellung: {
      title: "Text size, colours and spacing",
      text: [
        "At the top of every page, the symbol with the palette opens the menu “Display”. There you choose colours, text size, spacing, width and language. Every change takes effect immediately.",
        "The settings belong to your account and apply on every device you sign in on. Without an account and as a helper they only apply on the device.",
        "Under “Own colours” you make your own set from three basic colours. If the text on it is too hard to read, it cannot be saved.",
        "Printouts are always black on white. The display for the referees has its own setting for light and dark.",
      ],
    },
    konto: {
      title: "Account and password",
      text: [
        "Under “My account” you change your name, email address and password and switch on two-factor sign-in. A long phrase made of several words is a good password, special characters are not needed. If the server sends e-mails, a new address counts only once you open the link in the mail to that address.",
        "After five wrong attempts, signing in is blocked briefly, and longer after further attempts, at most 30 minutes. The block ends by itself. It does not apply on a device you have signed in with before: strangers guessing your password cannot lock you out this way.",
        "Forgot your password? You can request a link on the sign-in page. If the server does not send email, an administrator can give you a link. They can also switch off two-factor sign-in if you no longer have access to the app.",
        "If somebody else changes something about your account, you will see a notice on your next visit.",
      ],
    },
    benutzer: {
      title: "Users and roles",
      text: [
        "People who need an account receive an invitation. Administrators and managers can invite under “Administration”, “Users”. The link in it is valid for seven days, after that the invitation can be sent again.",
        "A user creates tournaments of their own and works on those they have been given access to. A manager can also invite people, change the master data and save templates for the format. An administrator sees all tournaments and all accounts and looks after the settings.",
        "Managers too see other people's tournaments only if these are public or they have been given access. Their list of users shows only themselves and the people they invited.",
        "Administrators can change a person's role, create a link for a new password and lock an account. Whoever is locked is signed out on all devices immediately.",
        "You confirm such changes to other accounts, and invitations as manager or administrator, with your own password. The field for it is at the top of the page. This way nobody who briefly uses your device can hand out rights.",
      ],
    },
    einstellungen: {
      title: "Settings of the installation",
      text: [
        "Only administrators see this page. You find it under “Administration”, “Settings”.",
        "Whoever installs the app themselves first enters their details for the legal notice and the privacy page there. Both are public.",
        "To send e-mails you need the access data from your mail provider and the address of the app. First send a test e-mail to yourself, then switch sending on. If you change the server, port, encryption or user, enter the mail server's password again.",
        "“Download backup” gives you a file with all data. It can be put back on the server with the command “einspielen”.",
        "If no administrator can get into their account any more, the command “notzugang” on the server helps. It shows a link for a new password.",
      ],
    },
    eigene: {
      title: "Your own installation",
      text: [
        "You can also run Torball-Turniere yourself, for your club or association. The application is free and open source (licence AGPL 3.0). Your data is then only on your own server.",
        "You need a small server with Debian or Ubuntu and somebody who knows their way around it. A script sets everything up. A simple installation for Windows is in progress.",
        "Program and instructions (in German): https://github.com/PeterScheurich/Torball",
      ],
    },
  },
};

const fr: Help = {
  title: "Aide",
  intro: "Cette page explique brièvement le fonctionnement des différentes parties. Presque tout est enregistré immédiatement, il y a donc peu de boutons d'enregistrement.",
  contents: "Sujets",
  topics: {
    zuschauer: {
      title: "Pour les spectateurs",
      text: [
        "La page d'un tournoi montre ce que la direction du tournoi a publié : informations, calendrier, classement et règles. Aucune connexion n'est nécessaire. La page récupère les dernières données toutes les 15 secondes.",
        "Le jour du tournoi, le haut du calendrier indique quel match est en cours et lequel vient ensuite. Sous « Choisir les matchs », vous affichez seulement les matchs d'une équipe.",
        "Avec un lecteur d'écran, le plus rapide est la touche des titres pour atteindre la section choisie et la touche des tableaux pour atteindre le calendrier. Dans le classement, les points viennent juste après l'équipe.",
        "Si vous n'aimez pas les tableaux, cochez « En liste plutôt qu'en tableau » dans le calendrier ou le classement. Chaque match et chaque place devient alors une phrase. L'appareil retient ce choix.",
        "Sous « Affichage », en haut de la page, vous changez la taille du texte, les couleurs, le contraste et la langue. Le nom « Torball-Turniere » mène à la liste de tous les tournois publics.",
      ],
    },
    start: {
      title: "Créer un tournoi",
      text: [
        "Sur la page « Tournois », choisissez « Créer un nouveau tournoi ». Le programme vous guide : nom et date, règles, équipes et calendrier. Vous pouvez vous arrêter à tout moment et continuer plus tard.",
        "Au début, vous décidez de ce que ce tournoi utilise : désignation des arbitres et feuille de match numérique. Ce dont vous n'avez pas besoin n'apparaît pas. Vous pouvez le changer plus tard dans l'aperçu.",
        "L'aperçu montre toujours la prochaine étape. « Vérifier le tournoi » cherche des anomalies, par exemple des numéros de maillot en double. Ce ne sont que des indications, c'est vous qui décidez.",
        "La liste montre d'abord ce qui a lieu aujourd'hui, a déjà des résultats ou doit encore être clôturé, puis les tournois prévus. Les tournois clôturés suivent par année. Un tournoi y passe dès que sa direction le clôture dans l'aperçu. Sous « Autres tournois publics », vous trouvez ce que d'autres ont publié. Seules les personnes ayant accès à un tournoi peuvent le modifier, cela vaut aussi pour les gestionnaires.",
      ],
    },
    regeln: {
      title: "Règles",
      text: [
        "Vous fixez ici le temps de jeu, les pauses, le nombre de terrains, les points et la taille des effectifs. Le temps de jeu et les pauses déterminent combien de temps un match occupe le terrain.",
        "Si vous modifiez les durées après la création du calendrier, celui-ci propose d'adapter les horaires.",
        "La classification exacte (B1, B2, B3) n'est saisie que si vous l'activez. Ce sont des données de santé. Elles n'apparaissent jamais sur la page publique et n'arrivent que sur les appareils de la direction du tournoi. Les appareils des aides et les personnes en lecture voient les noms et les numéros, mais pas la classification.",
        "Les nouveaux tournois commencent avec les règles standard. Elles se trouvent dans les données de base, les administrateurs peuvent les modifier.",
        "Vous fixez l'ordre en cas d'égalité avec les flèches.",
        "Dès qu'il y a un résultat ou une feuille de match, les règles sont verrouillées. Avant cela, vous pouvez les modifier librement ou reprendre les valeurs actuelles avec « Reprendre les règles standard ». Si un résultat était une erreur, supprimez-le pour déverrouiller les règles. À partir de ce moment, les groupes, la feuille de match numérique et les matchs commencés sont eux aussi fixés. La phase finale reste modifiable jusqu'au début de son premier match.",
      ],
    },
    mannschaften: {
      title: "Équipes et effectifs",
      text: [
        "Saisissez les équipes ou reprenez-les des données de base. Sous chaque équipe, vous pouvez ouvrir l'effectif et jusqu'à trois entraîneurs ou accompagnateurs.",
        "L'effectif n'est nécessaire que si vous utilisez la feuille de match numérique ou voulez imprimer une feuille de match.",
        "Après le premier match d'une équipe, les règles ne prévoient plus d'inscriptions tardives. Le programme le signale alors dans l'effectif, mais ne bloque rien.",
        "Une équipe qui a des résultats ou une feuille de match commencée ne peut plus être retirée.",
      ],
    },
    modus: {
      title: "Formule",
      text: [
        "« Formule » indique qui joue contre qui. Par défaut, chacun joue contre chacun. Si cela vous suffit, vous n'avez rien à changer. Pour des matchs aller et retour, modifiez « Rencontres ».",
        "Vous pouvez former jusqu'à quatre groupes et tirer les équipes au sort ou les répartir à la main. Selon vos réglages, il y a ensuite des quarts de finale, des demi-finales, une finale et des matchs de classement. Le plus rapide est une formule prête à l'emploi : choisissez-la, reprenez-la et tirez les groupes au sort.",
        "S'il y a plusieurs terrains dans les règles, vous pouvez attribuer un terrain fixe à chaque groupe. Le match pour la place 3 et la finale viennent alors en dernier, l'un après l'autre sur le même terrain. Cela aussi se règle.",
        "Les matchs après la phase de groupes figurent dès le début dans le calendrier. Les équipes qui y jouent découlent automatiquement des résultats.",
        "En cas d'égalité que les règles ne tranchent pas, ou de match nul en phase finale, le programme demande à la direction du tournoi.",
        "Si la proposition ne convient pas, définissez les matchs vous-même. Vous pouvez enregistrer votre formule comme modèle pour d'autres tournois.",
      ],
    },
    schiedsrichter: {
      title: "Arbitres",
      text: [
        "Indiquez qui peut arbitrer et à quel club appartient chaque personne. Si vous le souhaitez, le programme propose des désignations. Il évite les matchs du propre club.",
        "Chaque match peut être modifié à la main. Si quelque chose ne convient pas, une remarque s'affiche. Il y a une page à imprimer pour chaque personne.",
      ],
    },
    spielplan: {
      title: "Calendrier et résultats",
      text: [
        "« Créer le calendrier » répartit les matchs pour que, si possible, personne ne joue deux fois sans pause. Vous pouvez ensuite échanger des matchs avec les flèches ou les faire glisser par la poignée, leur donner un autre numéro, inverser les côtés des deux équipes avec ⇄, modifier les horaires et, s'il y a plusieurs terrains, changer de terrain.",
        "Sous « Choisir les matchs », vous affichez seulement les matchs d'une équipe, d'un groupe ou d'un terrain, ou seulement ceux sans résultat final. Lors des modifications à la main, les flèches échangent alors avec le match visible suivant.",
        "Saisissez les résultats directement près du match. Ils sont enregistrés dès que les deux nombres sont là et que vous quittez le match. « Forfait » compte le match pour l'autre équipe.",
        "« Définitif » rend un résultat définitif. Seule la direction du tournoi peut ensuite le modifier.",
        "Dès qu'il y a des résultats, le calendrier ne peut plus être recréé.",
        "Si le tournoi utilise la feuille de match numérique, les résultats en proviennent. Dans le calendrier, il ne reste alors que « Forfait ».",
      ],
    },
    protokoll: {
      title: "Feuille de match numérique",
      text: [
        "La feuille enregistre les lancers, les buts, les fautes, les temps morts et les remplacements pendant le match. Ouvrez-la dans le calendrier, près du match. Elle s'utilise avec des boutons ou entièrement au clavier. Toutes les touches sont indiquées sur la page du déroulement.",
        "Choisissez d'abord la composition, puis démarrez le chronomètre. Il s'arrête tout seul en cas de but, de faute, de tir de pénalité, de pénalité d'équipe ou de temps mort. Il ne repart que lorsque vous le redémarrez.",
        "Rien n'est vraiment supprimé : une saisie erronée est barrée et reste visible dans le déroulement. À la fin, la personne qui a tenu la feuille la signe.",
        "Il existe un affichage séparé pour les arbitres. Ouvrez-le dans une deuxième fenêtre sur le même ordinateur et déplacez-la sur le deuxième écran.",
        "Un seul appareil doit écrire à la fois. Si un deuxième écrit aussi, le programme vous avertit.",
        "Quand vous avez terminé, clôturez la feuille sur la page du déroulement. Seule la direction du tournoi peut la rouvrir. Si vous le souhaitez, elle doit confirmer chaque feuille, cela se règle dans les règles. Sur la même page, vous pouvez noter qu'une autre personne continue la feuille ou qu'une équipe dépose une réclamation. Après une réclamation ou un match interrompu, la direction peut fixer un résultat.",
      ],
    },
    tabelle: {
      title: "Classement et compétitions",
      text: [
        "Le classement est calculé à partir des résultats. À égalité de points, les règles décident d'abord. Si l'égalité persiste, la direction du tournoi fixe l'ordre.",
        "Si une compétition comporte plusieurs journées, clôturez la première. En créant un nouveau tournoi, choisissez ensuite la journée qu'il suit. La date et le lieu lui sont propres. Les équipes et les effectifs sont repris, et si vous le souhaitez le calendrier avec les côtés inversés. Le classement général additionne toutes les journées.",
        "Les matchs de la phase finale ne comptent pas pour le classement général.",
      ],
    },
    zugriff: {
      title: "Aides, droits et page publique",
      text: [
        "Pour saisir des résultats ou tenir la feuille de match, aucun compte n'est nécessaire. Créez un lien et transmettez-le, le plus simple étant le code QR. Un nouveau lien déconnecte tous les appareils qui ont utilisé l'ancien.",
        "Pour participer à la direction du tournoi, il faut un compte. Choisissez la personne dans la liste. Elle contient les personnes que vous avez invitées ou qui ont déjà accès à l'un de vos tournois. S'il manque quelqu'un, un administrateur peut aider. Pour seulement consulter, il y a le rôle « Lecture seule ». Un seul code QR est affiché à la fois, pour que personne ne scanne le mauvais.",
        "Au départ, rien n'est visible sur la page publique. Vous publiez chaque partie séparément. Les noms des buteurs n'apparaissent que si vous l'activez expressément.",
        "Dans le calendrier public, on peut choisir les matchs par équipe, groupe et terrain, ou seulement ceux sans résultat final. Le choix figure dans l'adresse : vous pouvez donc partager un lien vers les matchs d'une équipe.",
      ],
    },
    drucken: {
      title: "Impressions et PDF",
      text: [
        "Dans l'aperçu, vous trouvez les impressions pour les informations, le calendrier, les résultats et la désignation des arbitres. La feuille de match imprimable se trouve avec la feuille numérique du match.",
        "Pour un PDF, choisissez « Enregistrer au format PDF » dans la fenêtre d'impression. Les titres et les tableaux y restent reconnaissables pour les lecteurs d'écran.",
      ],
    },
    abschluss: {
      title: "Clôturer et supprimer",
      text: [
        "Quand tous les résultats sont là, vous pouvez clôturer le tournoi dans l'aperçu. Il est ensuite en lecture seule. La direction du tournoi peut le rouvrir.",
        "Un tournoi supprimé reste 30 jours dans la corbeille et peut être restauré pendant ce temps. Un compte peut avoir au plus 100 tournois, corbeille comprise. Pour en avoir plus, videz la corbeille ou demandez à un administrateur.",
      ],
    },
    stammdaten: {
      title: "Données de base",
      text: ["Vous pouvez saisir une fois pour toutes dans les données de base les clubs, équipes et arbitres qui reviennent régulièrement. Un tournoi en reçoit une copie. Les modifications ultérieures des données de base ne changent aucun tournoi existant.", "Les administrateurs et les gestionnaires peuvent modifier les données de base, toute personne ayant un compte peut les consulter. Vous ajoutez les équipes d'un club avec « Modifier » dans le tableau."],
    },
    halle: {
      title: "Dans la salle sans Internet",
      text: [
        "Un ordinateur dans la salle peut reprendre le tournoi pour la journée. Il lui faut sa propre installation et, une fois, une connexion au serveur central. Vous créez le code d'association sur le serveur central sous « Gestion », « Serveur de salle ». Un compte peut avoir jusqu'à 10 serveurs de salle couplés.",
        "Tant que la salle détient le tournoi, il est verrouillé sur le serveur central. Dès qu'il y a une connexion, toutes les modifications y sont envoyées automatiquement. Après la journée, vous rendez le tournoi.",
        "Les appareils des aides doivent être sur le même réseau que l'ordinateur de la salle.",
        "Si l'ordinateur de la salle tombe en panne, la direction du tournoi peut lever le verrou sur le serveur central. Les dernières données reçues font alors foi.",
      ],
    },
    offline: {
      title: "En cas de coupure de connexion",
      text: [
        "Continuez simplement à travailler. Toutes les saisies restent sur votre appareil et sont transmises dès que le serveur est de nouveau joignable. Le tournoi indique s'il reste quelque chose à transmettre.",
        "N'effacez pas les données du navigateur pendant ce temps. La connexion au compte n'est possible qu'avec le réseau.",
      ],
    },
    darstellung: {
      title: "Texte, couleurs et espacement",
      text: [
        "En haut de chaque page, le symbole avec la palette ouvre le menu « Affichage ». Vous y choisissez les couleurs, la taille du texte, l'espacement, la largeur et la langue. Chaque changement agit immédiatement.",
        "Les réglages font partie de votre compte et valent sur chaque appareil où vous vous connectez. Sans compte et comme aide, ils ne valent que sur l'appareil.",
        "Sous « Couleurs personnelles », vous composez un ensemble à partir de trois couleurs de base. Si le texte y est trop peu lisible, il ne peut pas être enregistré.",
        "Les impressions sont toujours en noir sur blanc. L'affichage pour les arbitres a son propre réglage clair ou sombre.",
      ],
    },
    konto: {
      title: "Compte et mot de passe",
      text: [
        "Sous « Mon compte », vous changez votre nom, votre adresse e-mail et votre mot de passe et activez la connexion à deux facteurs. Une longue phrase de plusieurs mots est un bon mot de passe, les caractères spéciaux ne sont pas nécessaires. Si le serveur envoie des e-mails, une nouvelle adresse ne compte qu'une fois le lien ouvert dans le courriel envoyé à cette adresse.",
        "Après cinq échecs, la connexion est bloquée brièvement, puis plus longtemps en cas de nouveaux échecs, au maximum 30 minutes. Le blocage se termine tout seul. Il ne s'applique pas sur un appareil avec lequel vous vous êtes déjà connecté : des inconnus qui devinent votre mot de passe ne peuvent pas vous bloquer ainsi.",
        "Mot de passe oublié ? Vous pouvez demander un lien sur la page de connexion. Si le serveur n'envoie pas d'e-mails, un administrateur peut vous donner un lien. Il peut aussi désactiver la connexion à deux facteurs si vous n'avez plus accès à l'application.",
        "Si quelqu'un d'autre modifie votre compte, un avis s'affiche à votre prochaine visite.",
      ],
    },
    benutzer: {
      title: "Utilisateurs et rôles",
      text: [
        "Les personnes qui ont besoin d'un compte reçoivent une invitation. Les administrateurs et les gestionnaires peuvent inviter sous « Gestion », « Utilisateurs ». Le lien est valable sept jours, ensuite l'invitation peut être renvoyée.",
        "Un utilisateur crée ses propres tournois et travaille dans ceux auxquels il a accès. Un gestionnaire peut aussi inviter des personnes, modifier les données de base et enregistrer des modèles de formule. Un administrateur voit tous les tournois et tous les comptes et gère les paramètres.",
        "Un gestionnaire aussi ne voit les tournois des autres que s'ils sont publics ou s'il y a accès. Sa liste d'utilisateurs ne contient que lui-même et les personnes qu'il a invitées.",
        "Les administrateurs peuvent changer le rôle d'une personne, créer un lien pour un nouveau mot de passe et bloquer un compte. Une personne bloquée est aussitôt déconnectée sur tous les appareils.",
        "Vous confirmez ces modifications d'autres comptes, ainsi que les invitations en tant que gestionnaire ou administrateur, avec votre propre mot de passe. Le champ se trouve en haut de la page. Ainsi, personne qui utilise brièvement votre appareil ne peut distribuer des droits.",
      ],
    },
    einstellungen: {
      title: "Paramètres de l'installation",
      text: [
        "Seuls les administrateurs voient cette page. Elle se trouve sous « Gestion », « Paramètres ».",
        "La personne qui installe elle-même l'application y saisit d'abord ses informations pour les mentions légales et la protection des données. Les deux sont publiques.",
        "Pour envoyer des e-mails, il faut les données d'accès de votre fournisseur de messagerie et l'adresse de l'application. Envoyez d'abord un e-mail de test à vous-même, puis activez l'envoi. Si vous changez le serveur, le port, le chiffrement ou l'utilisateur, saisissez à nouveau le mot de passe du serveur de messagerie.",
        "« Télécharger la sauvegarde » vous donne un fichier avec toutes les données. Il se restaure sur le serveur avec la commande « einspielen ».",
        "Si aucun administrateur n'accède plus à son compte, la commande « notzugang » sur le serveur aide. Elle affiche un lien pour un nouveau mot de passe.",
      ],
    },
    eigene: {
      title: "Votre propre installation",
      text: [
        "Vous pouvez aussi héberger Torball-Turniere vous-même, pour votre club ou votre fédération. L'application est gratuite et son code est ouvert (licence AGPL 3.0). Vos données se trouvent alors uniquement sur votre propre serveur.",
        "Il faut un petit serveur sous Debian ou Ubuntu et une personne qui s'y connaît. Un script installe tout. Une installation simple pour Windows est en préparation.",
        "Programme et instructions (en allemand) : https://github.com/PeterScheurich/Torball",
      ],
    },
  },
};

const it: Help = {
  title: "Aiuto",
  intro: "Qui trovi in breve come funzionano le varie parti. Quasi tutto viene salvato subito, per questo ci sono pochi pulsanti per salvare.",
  contents: "Argomenti",
  topics: {
    zuschauer: {
      title: "Per gli spettatori",
      text: [
        "La pagina di un torneo mostra ciò che la direzione ha reso pubblico: informazioni, calendario, classifica e regole. Non serve accedere. La pagina si aggiorna ogni 15 secondi.",
        "Il giorno del torneo, in cima al calendario c'è scritto quale partita è in corso e quale viene dopo. In «Scegliere le partite» mostri solo le partite di una squadra.",
        "Con uno screen reader il modo più rapido è il tasto dei titoli per raggiungere la sezione scelta e il tasto delle tabelle per raggiungere il calendario. In classifica i punti vengono subito dopo la squadra.",
        "Se non ami le tabelle, spunta «Come elenco invece che come tabella» nel calendario o nella classifica. Ogni partita e ogni posto diventa una frase. Il dispositivo ricorda la scelta.",
        "In «Aspetto», in alto nella pagina, cambi dimensione del testo, colori, contrasto e lingua. Il nome «Torball-Turniere» porta all'elenco di tutti i tornei pubblici.",
      ],
    },
    start: {
      title: "Creare un torneo",
      text: [
        "Nella pagina «Tornei» scegli «Crea un nuovo torneo». Il programma ti guida attraverso nome e data, regole, squadre e calendario. Puoi fermarti in qualsiasi momento e continuare più tardi.",
        "All'inizio decidi che cosa usa questo torneo: designazione degli arbitri e referto digitale. Quello che non ti serve non compare. Puoi cambiarlo più tardi nella panoramica.",
        "La panoramica mostra sempre il prossimo passo. «Controlla il torneo» cerca particolarità, per esempio numeri di maglia doppi. Sono solo indicazioni, decidi tu.",
        "L'elenco mostra prima ciò che si svolge oggi, ha già risultati o va ancora chiuso, poi i tornei in programma. Quelli chiusi seguono divisi per anno. Un torneo passa lì quando la direzione lo chiude nella panoramica. In «Altri tornei pubblici» trovi quelli pubblicati da altri. Può modificare un torneo solo chi ha accesso, e questo vale anche per i gestori.",
      ],
    },
    regeln: {
      title: "Regole",
      text: [
        "Qui imposti tempo di gioco, pause, numero di campi, punti e numero di giocatori. Dal tempo di gioco e dalle pause risulta per quanto tempo una partita occupa il campo.",
        "Se cambi i tempi dopo aver creato il calendario, il calendario propone di adeguare gli orari.",
        "La classificazione esatta (B1, B2, B3) viene registrata solo se la attivi. Sono dati sulla salute. Non compaiono mai nella pagina pubblica e arrivano solo sui dispositivi della direzione del torneo. I dispositivi degli aiutanti e chi ha solo diritti di lettura vedono nomi e numeri, ma nessuna classificazione.",
        "I nuovi tornei iniziano con le regole standard. Si trovano nei dati di base, gli amministratori possono modificarle.",
        "L'ordine in caso di parità si imposta con le frecce.",
        "Appena c'è un risultato o un referto, le regole sono bloccate. Prima puoi cambiarle liberamente o impostare i valori attuali con «Applica le regole standard». Se un risultato era solo un errore, eliminalo per sbloccare le regole. Dallo stesso momento sono fissi anche i gironi, il referto digitale e le partite iniziate. La fase finale resta modificabile fino all'inizio della sua prima partita.",
      ],
    },
    mannschaften: {
      title: "Squadre e rose",
      text: [
        "Inserisci le squadre o prendile dai dati di base. Sotto ogni squadra puoi aprire la rosa e fino a tre allenatori o accompagnatori.",
        "La rosa serve solo se usi il referto digitale o vuoi stampare un referto di gara.",
        "Dopo la prima partita di una squadra, le regole non prevedono più iscrizioni tardive. Il programma lo segnala nella rosa, ma non blocca nulla.",
        "Una squadra con risultati o con un referto iniziato non può più essere rimossa.",
      ],
    },
    modus: {
      title: "Formula",
      text: [
        "«Formula» indica chi gioca contro chi. Di base giocano tutti contro tutti. Se ti basta, non devi cambiare nulla. Per andata e ritorno cambia «Incontri».",
        "Puoi formare fino a quattro gironi e sorteggiare le squadre o distribuirle a mano. Secondo le impostazioni seguono quarti di finale, semifinali, finale e partite di piazzamento. Il modo più rapido è una formula pronta: sceglila, applicala e sorteggia i gironi.",
        "Se nelle regole ci sono più campi, puoi dare a ogni girone un campo fisso. La partita per il 3º posto e la finale vengono allora per ultime, una dopo l'altra sullo stesso campo. Anche questo si può cambiare.",
        "Le partite dopo i gironi sono nel calendario fin dall'inizio. Chi vi gioca risulta da solo dai risultati.",
        "In caso di pari merito che le regole non decidono, o di pareggio nella fase finale, il programma chiede alla direzione del torneo.",
        "Se la proposta non va bene, definisci tu le partite. Puoi salvare la tua formula come modello per altri tornei.",
      ],
    },
    schiedsrichter: {
      title: "Arbitri",
      text: [
        "Inserisci chi può arbitrare e a quale società appartiene. Se vuoi, il programma propone le designazioni. Evita le partite della propria società.",
        "Ogni partita può essere modificata a mano. Se qualcosa non va bene, compare una nota. Per ogni persona c'è una pagina da stampare.",
      ],
    },
    spielplan: {
      title: "Calendario e risultati",
      text: [
        "«Crea il calendario» distribuisce le partite in modo che, se possibile, nessuno giochi due volte senza pausa. Poi puoi scambiare le partite con le frecce o trascinarle dalla maniglia, dare loro un altro numero, invertire i lati delle due squadre con ⇄, cambiare gli orari e, con più campi, cambiare campo.",
        "In «Scegliere le partite» mostri solo le partite di una squadra, di un girone o di un campo, oppure solo quelle senza risultato finale. Nelle modifiche a mano le frecce scambiano con la partita visibile successiva.",
        "Inserisci i risultati direttamente accanto alla partita. Vengono salvati quando ci sono entrambi i numeri e lasci la partita. «Assente» assegna la partita all'altra squadra.",
        "«Definitivo» rende definitivo un risultato. Dopo può modificarlo solo la direzione del torneo.",
        "Appena ci sono risultati, il calendario non può più essere creato di nuovo.",
        "Se il torneo usa il referto digitale, i risultati arrivano da lì. Nel calendario resta solo «Assente».",
      ],
    },
    protokoll: {
      title: "Referto digitale",
      text: [
        "Il referto registra tiri, reti, falli, time-out e sostituzioni durante la partita. Aprilo nel calendario accanto alla partita. Si usa con i pulsanti o interamente con la tastiera. Tutti i tasti sono elencati nella pagina con la cronologia.",
        "Scegli prima la formazione, poi avvia il cronometro. Si ferma da solo in caso di rete, fallo, tiro di rigore, rigore di squadra o time-out. Riparte solo quando lo avvii di nuovo.",
        "Niente viene davvero eliminato: un inserimento sbagliato viene cancellato e resta visibile nella cronologia. Alla fine firma chi ha tenuto il referto.",
        "Per gli arbitri c'è uno schermo separato. Aprilo in una seconda finestra sullo stesso computer e spostala sul secondo schermo.",
        "Fai scrivere un solo dispositivo alla volta. Se ne scrive anche un secondo, il programma ti avvisa.",
        "Quando hai finito, chiudi il referto nella pagina con la cronologia. Può riaprirlo solo la direzione del torneo. Se vuoi, la direzione deve confermare ogni referto, lo imposti nelle regole. Nella stessa pagina puoi annotare che un'altra persona continua il referto o che una squadra fa reclamo. Dopo un reclamo o una partita interrotta, la direzione può stabilire un risultato.",
      ],
    },
    tabelle: {
      title: "Classifica e competizioni",
      text: [
        "La classifica si calcola dai risultati. A parità di punti decidono prima le regole. Se la parità resta, l'ordine lo stabilisce la direzione del torneo.",
        "Se una competizione ha più giornate, chiudi la prima. Poi, creando un nuovo torneo, scegli la giornata a cui segue. Data e luogo sono propri. Squadre e rose vengono riprese, e se vuoi anche il calendario con i lati scambiati. La classifica generale somma tutte le giornate.",
        "Le partite della fase finale non contano per la classifica generale.",
      ],
    },
    zugriff: {
      title: "Aiutanti, diritti e pagina pubblica",
      text: [
        "Chi inserisce risultati o tiene il referto non ha bisogno di un account. Crea un link e passalo, il modo più semplice è il codice QR. Un nuovo link disconnette tutti i dispositivi che hanno usato quello vecchio.",
        "Chi aiuta a dirigere il torneo ha bisogno di un account. Scegli la persona dall'elenco. Contiene chi hai invitato o chi ha già accesso a uno dei tuoi tornei. Se manca qualcuno, può aiutare un amministratore. Per chi deve solo guardare c'è il ruolo «Sola lettura». Si vede un solo codice QR alla volta, così nessuno scansiona quello sbagliato.",
        "All'inizio nella pagina pubblica non si vede nulla. Rendi visibile ogni parte separatamente. I nomi dei marcatori compaiono solo se lo attivi espressamente.",
        "Nel calendario pubblico si possono scegliere le partite per squadra, girone e campo, oppure solo quelle senza risultato finale. La scelta è nell'indirizzo: puoi quindi condividere un link alle partite di una squadra.",
      ],
    },
    drucken: {
      title: "Stampe e PDF",
      text: [
        "Nella panoramica trovi le stampe per informazioni, calendario, risultati e designazione degli arbitri. Il referto di gara da stampare si trova nel referto digitale della partita.",
        "Per un PDF scegli «Salva come PDF» nella finestra di stampa. Titoli e tabelle restano riconoscibili per gli screen reader.",
      ],
    },
    abschluss: {
      title: "Chiudere ed eliminare",
      text: [
        "Quando ci sono tutti i risultati puoi chiudere il torneo nella panoramica. Dopo si può solo leggere. La direzione del torneo può riaprirlo.",
        "Un torneo eliminato resta 30 giorni nel cestino e in questo periodo può essere ripristinato. Un account può avere al massimo 100 tornei, cestino compreso. Se ne servono di più, svuota il cestino o chiedi a un amministratore.",
      ],
    },
    stammdaten: {
      title: "Dati di base",
      text: ["Puoi inserire una volta sola nei dati di base le società, le squadre e gli arbitri che partecipano regolarmente. Un torneo ne riceve una copia. Le modifiche successive ai dati di base non cambiano i tornei esistenti.", "Amministratori e gestori possono modificare i dati di base, chiunque abbia un account può guardarli. Le squadre di una società si aggiungono con «Modifica» nella tabella."],
    },
    halle: {
      title: "In palestra senza Internet",
      text: [
        "Un computer in palestra può prendere in carico il torneo per la giornata di gara. Ha bisogno di una propria installazione e, una volta, di una connessione al server centrale. Il codice di associazione lo crei sul server centrale sotto «Gestione», «Server di palestra». Un account può avere fino a 10 server di palestra collegati.",
        "Finché il torneo è in palestra, sul server centrale è bloccato. Quando c'è una connessione, tutte le modifiche vi arrivano da sole. Dopo la giornata restituisci il torneo.",
        "I dispositivi degli aiutanti devono essere nella stessa rete del computer in palestra.",
        "Se il computer in palestra si guasta, la direzione del torneo può togliere il blocco sul server centrale. Vale allora l'ultimo stato arrivato lì.",
      ],
    },
    offline: {
      title: "Se la connessione si interrompe",
      text: [
        "Continua semplicemente a lavorare. Tutti gli inserimenti restano sul tuo dispositivo e vengono trasmessi appena il server è di nuovo raggiungibile. Il torneo indica se c'è ancora qualcosa in sospeso.",
        "In questo periodo non cancellare i dati del browser. L'accesso è possibile solo con una connessione.",
      ],
    },
    darstellung: {
      title: "Testo, colori e spaziatura",
      text: [
        "In alto in ogni pagina il simbolo con la tavolozza apre il menu «Aspetto». Lì scegli colori, dimensione del testo, spaziatura, larghezza e lingua. Ogni modifica vale subito.",
        "Le impostazioni fanno parte del tuo account e valgono su ogni dispositivo in cui accedi. Senza account e come aiutante valgono solo sul dispositivo.",
        "Sotto «Colori personali» componi un insieme da tre colori di base. Se il testo è troppo poco leggibile, non si può salvare.",
        "Le stampe sono sempre in nero su bianco. Lo schermo per gli arbitri ha una propria impostazione chiaro o scuro.",
      ],
    },
    konto: {
      title: "Account e password",
      text: [
        "Sotto «Il mio account» cambi il nome, l'indirizzo e-mail e la password e attivi l'accesso a due fattori. Una frase lunga di più parole è una buona password, i caratteri speciali non servono. Se il server invia e-mail, un nuovo indirizzo vale solo dopo aver aperto il link nella mail inviata a quell'indirizzo.",
        "Dopo cinque tentativi sbagliati l'accesso è bloccato per poco, con altri tentativi più a lungo, al massimo 30 minuti. Il blocco finisce da solo. Non vale su un dispositivo con cui hai già fatto l'accesso: chi prova a indovinare la tua password non può bloccarti così.",
        "Password dimenticata? Nella pagina di accesso puoi richiedere un link. Se il server non invia e-mail, un amministratore può darti un link. Può anche disattivare l'accesso a due fattori, se non hai più accesso all'app.",
        "Se qualcun altro cambia qualcosa nel tuo account, alla prossima visita vedi un avviso.",
      ],
    },
    benutzer: {
      title: "Utenti e ruoli",
      text: [
        "Chi ha bisogno di un account riceve un invito. Possono invitare amministratori e gestori sotto «Gestione», «Utenti». Il link vale sette giorni, poi l'invito si può inviare di nuovo.",
        "Un utente crea i propri tornei e lavora in quelli a cui ha accesso. Un gestore può inoltre invitare persone, modificare i dati di base e salvare modelli di formula. Un amministratore vede tutti i tornei e tutti gli account e cura le impostazioni.",
        "Anche un gestore vede i tornei altrui solo se sono pubblici o se ha ricevuto l'accesso. Nel suo elenco degli utenti ci sono solo lui e le persone che ha invitato.",
        "Gli amministratori possono cambiare il ruolo di una persona, creare un link per una nuova password e bloccare un account. Chi viene bloccato è subito disconnesso da tutti i dispositivi.",
        "Confermi queste modifiche ad altri account, e gli inviti come gestore o amministratore, con la tua password. Il campo si trova in alto nella pagina. Così nessuno che usa per poco il tuo dispositivo può distribuire diritti.",
      ],
    },
    einstellungen: {
      title: "Impostazioni dell'installazione",
      text: [
        "Solo gli amministratori vedono questa pagina. La trovi sotto «Gestione», «Impostazioni».",
        "Chi installa l'app da sé inserisce prima i propri dati per le note legali e la protezione dei dati. Entrambe sono pubbliche.",
        "Per inviare e-mail servono i dati di accesso del tuo fornitore di posta e l'indirizzo dell'app. Invia prima un'e-mail di prova a te stesso, poi attiva l'invio. Se cambi server, porta, cifratura o utente, inserisci di nuovo la password del server di posta.",
        "«Scaricare la copia di sicurezza» ti dà un file con tutti i dati. Si ripristina sul server con il comando «einspielen».",
        "Se nessun amministratore riesce più ad accedere al proprio account, sul server aiuta il comando «notzugang». Mostra un link per una nuova password.",
      ],
    },
    eigene: {
      title: "Un'installazione propria",
      text: [
        "Puoi anche gestire Torball-Turniere in proprio, per la tua società o federazione. L'applicazione è gratuita e a codice aperto (licenza AGPL 3.0). I tuoi dati si trovano allora solo sul tuo server.",
        "Servono un piccolo server con Debian o Ubuntu e una persona che se ne intenda. Uno script installa tutto. Un'installazione semplice per Windows è in preparazione.",
        "Programma e istruzioni (in tedesco): https://github.com/PeterScheurich/Torball",
      ],
    },
  },
};

export const help: Record<Language, Help> = { de, en, fr, it };
