// Legal notice and privacy page. Both exist in German only: a translated legal text nobody checked
// would be worse than none. Who runs the installation is set by an admin in the app (SettingsPage), so nobody
// who installs the app themselves shows somebody else's name.
//
// The privacy page describes what the app REALLY does. Whoever changes stored data, cookies, browser
// storage, connections to other servers or mails changes it here as well.
import { useEffect, useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { api, errorText } from "../api.ts";
import { PageHeading } from "../components/PageHeading.tsx";
import { t } from "../i18n.ts";

interface Operator {
  name?: string;
  address: string[];
  email?: string;
  phone?: string;
  logDays?: number;
  authority?: string;
  checked: boolean;
  mail: boolean;
  https: boolean;
}

function LegalPage({ title, children }: { title: string; children: (o: Operator) => ReactNode }) {
  const [operator, setOperator] = useState<Operator | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    api<Operator>("GET", "/operator").then(setOperator, (err) => setError(errorText(err, t.errors)));
  }, []);
  return (
    <article className="help">
      <PageHeading>{title}</PageHeading>
      {t.legal.onlyGerman && <p>{t.legal.onlyGerman}</p>}
      {error && <p role="alert" className="error">{error}</p>}
      {!operator ? (
        !error && <p>{t.loading}</p>
      ) : (
        <div lang="de">
          {!operator.checked && (
            <p className="hint-box">Entwurf: Dieser Text ist noch nicht rechtlich geprüft und gilt erst, wenn er freigegeben ist.</p>
          )}
          {children(operator)}
        </div>
      )}
    </article>
  );
}

function Address({ o, contact }: { o: Operator; contact?: boolean }) {
  if (!o.name) return <p>Der Betreiber dieser Installation hat hier noch keine Angaben hinterlegt.</p>;
  return (
    <p>
      {o.name}
      {(o.address.length ? o.address : ["Die Anschrift fehlt noch."]).map((line) => (
        <span key={line}>
          <br />
          {line}
        </span>
      ))}
      {contact && o.email && (
        <>
          <br />
          E-Mail: <a href={`mailto:${o.email}`}>{o.email}</a>
        </>
      )}
    </p>
  );
}

/** Angaben nach § 5 DDG. */
export function ImprintPage() {
  return (
    <LegalPage title={t.legal.imprint}>
      {(o) => (
        <>
          <h2>Angaben nach § 5 DDG</h2>
          <Address o={o} />
          {(o.email || o.phone) && (
            <>
              <h2>Kontakt</h2>
              {o.email && (
                <p>
                  E-Mail: <a href={`mailto:${o.email}`}>{o.email}</a>
                </p>
              )}
              {o.phone && <p>Telefon: {o.phone}</p>}
            </>
          )}
          <h2>Verantwortlich für Inhalte</h2>
          <p>
            {o.name ? `${o.name}, Anschrift wie oben.` : "Der Betreiber dieser Installation."} Die Inhalte der einzelnen Turnierseiten stellen die jeweiligen
            Turnierleitungen ein.
          </p>
          <h2>Über diese Anwendung</h2>
          <p>Torball-Turniere ist eine kostenlose, nicht kommerzielle Anwendung.</p>
          <p>
            <Link to="/datenschutz">Datenschutzerklärung</Link>
          </p>
        </>
      )}
    </LegalPage>
  );
}

export function PrivacyPage() {
  return (
    <LegalPage title={t.legal.privacy}>
      {(o) => (
        <>
          <h2>Verantwortlicher</h2>
          <Address o={o} contact />
          <p>
            Diese Erklärung gilt für die Installation unter {window.location.host}. Wer die Anwendung selbst installiert, ist für die dort gespeicherten Daten selbst
            verantwortlich.
          </p>

          <h2>Das Wichtigste in Kürze</h2>
          <ul>
            <li>Keine Werbung, kein Tracking, keine Analysewerkzeuge.</li>
            <li>Die Seiten laden keine Schriften, Skripte, Bilder oder Videos von fremden Servern.</li>
            <li>Es wird nur ein technisch nötiges Cookie für die Anmeldung gesetzt.</li>
            <li>Turniere werden zusätzlich auf dem Gerät gespeichert, damit sie auch ohne Verbindung funktionieren.</li>
          </ul>

          <h2>Server-Protokolle</h2>
          <p>
            Bei jedem Aufruf werden technische Daten übermittelt: die IP-Adresse, Datum und Uhrzeit und die aufgerufene Adresse, je nach Einrichtung des Servers auch die
            Browserkennung. Sie werden zur Sicherheit und zur Fehlersuche in Server-Protokollen gespeichert (Rechtsgrundlage: berechtigtes Interesse, Art. 6 Abs. 1
            Buchst. f DSGVO).{" "}
            {o.logDays ? `Sie werden höchstens ${o.logDays} Tage aufbewahrt.` : "Wie lange sie aufbewahrt werden, hat der Betreiber hier noch nicht angegeben."}
          </p>

          <h2>Benutzerkonto</h2>
          <p>
            Für ein Konto speichern wir den Namen, die E-Mail-Adresse, die Rolle, wann es angelegt wurde und wer dazu eingeladen hat. Dazu kommen das Passwort (nur als
            nicht umkehrbarer Hash), die Angaben für die Zwei-Faktor-Anmeldung, wenn du sie einschaltest, deine Einstellungen zur Darstellung, die letzten Änderungen an
            deinem Konto und die Zahl fehlgeschlagener Anmeldungen. Zweck ist die Nutzung der Anwendung (Rechtsgrundlage: Art. 6 Abs. 1 Buchst. b DSGVO). Dein Konto bleibt
            bestehen, bis du seine Löschung verlangst.
          </p>
          <p>
            Administratoren sehen alle Konten. Andere sehen deinen Namen und deine E-Mail-Adresse nur, wenn sie dich eingeladen haben oder ein Turnier leiten, in dem du
            Rechte hast.
          </p>

          <h2>Helfer ohne Konto</h2>
          <p>
            Wer mit einem Link oder Code Ergebnisse oder Protokolle erfasst, braucht kein Konto und gibt keinen Namen an. Gespeichert wird nur die Anmeldung mit Turnier und
            Rolle.
          </p>

          <h2>Anmeldung, Cookie und Browser-Speicher</h2>
          <p>
            Nach der Anmeldung setzt die Anwendung ein Cookie mit dem Namen tt_session (bei verschlüsselter Verbindung __Host-tt_session). Es ist für die Anmeldung technisch
            nötig. Ohne die Option „Angemeldet bleiben“ löscht der Browser es beim Schließen. Mit der Option und bei Helfern bleibt es bis zu sieben Tage im Browser. Die
            Anmeldung selbst endet in jedem Fall nach zwölf Stunden ohne Nutzung.
          </p>
          <p>
            Nach einer erfolgreichen Anmeldung mit einem Konto setzt die Anwendung außerdem das Cookie tt_device (bei verschlüsselter Verbindung __Secure-tt_device). Es
            enthält eine zufällige Kennung und wird nur beim Anmelden an den Server geschickt. Daran erkennt die Anwendung ein Gerät wieder, mit dem du dich schon einmal
            angemeldet hast: Sperren Fremde dein Konto durch falsche Passwörter vorübergehend, kannst du dich auf diesem Gerät trotzdem anmelden. Am Konto gespeichert wird
            dafür nur eine Prüfsumme (Hash) der Kennung, aus der sie sich nicht zurückrechnen lässt, mit dem Zeitpunkt der letzten Anmeldung, höchstens für zehn Geräte. Das Cookie bleibt ein Jahr im Browser.
            Wer ein neues Passwort über einen Link setzt, macht alle gemerkten Geräte ungültig. Das Cookie dient der Sicherheit des Kontos und ist dafür erforderlich (§ 25
            Abs. 2 TDDDG).
          </p>
          <p>
            Damit die Anwendung ohne Verbindung funktioniert, speichert sie im Browser deinen Namen und deine E-Mail-Adresse, deine Turnierliste und von jedem geöffneten
            Turnier eine vollständige Kopie, auch mit den Kadern. Hinzu kommen Einstellungen zur Darstellung, deine letzte Wahl bei „Angemeldet bleiben“, eine zufällige
            Kennung des Geräts und noch nicht gesendete Eingaben. Die Gerätekennung steht auch in den Spielprotokollen, damit Eingaben mehrerer Geräte eindeutig bleiben.
          </p>
          <p>
            Die Kopien der Turniere bleiben auch nach dem Abmelden auf dem Gerät, bis du in deinem Browser die Daten dieser Website löschst. Bitte tu das, wenn du ein fremdes
            oder gemeinsam benutztes Gerät verwendet hast. Die Speicherung ist für die gewünschte Funktion erforderlich (§ 25 Abs. 2 TDDDG).
          </p>

          <h2>Turnierdaten</h2>
          <p>
            Turnierleitungen erfassen Mannschaften, Spielerinnen und Spieler (Name, Vorname, Trikotnummer, sehend oder nicht), Trainer und Betreuer, Schiedsrichter (Name,
            Vorname, Verein, Lizenz), Spielpläne und Ergebnisse, beim digitalen Protokoll auch Spielereignisse wie Tore und Fouls. Auf Wunsch kommt ein Kontakt für Fragen
            zum Turnier hinzu.
          </p>
          <p>
            Die Angabe, ob jemand sehend ist, und die genaue Einstufung (B1, B2, B3 oder ärztliches Attest) sagen etwas über die Gesundheit aus. Die genaue Einstufung wird nur
            erfasst, wenn die Turnierleitung das in den Regeln einschaltet. Diese Angaben erscheinen nicht auf öffentlichen Seiten. Die genaue Einstufung kommt nur auf
            Geräte der Turnierleitung; für alle anderen, die das Turnier mit Konto oder Helfer-Link öffnen, entfernt der Server sie, bevor die Daten das Gerät erreichen.
            Die Angabe, ob jemand sehend ist, ist dagegen auf allen diesen Geräten Teil der Turnierkopie, weil die Spielregeln davon abhängen.
          </p>
          <p>
            Die Turnierleitung entscheidet, welche Daten sie erfasst und freigibt. Sie ist dafür verantwortlich, dass sie diese Daten verarbeiten darf, etwa weil die
            betroffenen Personen eingewilligt haben, und dass diese darüber informiert sind. Der Betreiber stellt dafür die technische Plattform bereit.
          </p>
          <p>
            Öffentliche Turnierseiten zeigen nur, was die Turnierleitung freigibt: Angaben zum Turnier mit Kontakt, Mannschaften, Spielplan, Ergebnisse, Tabellen und Regeln.
            Namen von Spielerinnen und Spielern erscheinen nur, wenn die Liste der Torschützen eigens freigegeben ist. Schiedsrichter erscheinen dort nie.
          </p>
          <p>Ein gelöschtes Turnier liegt 30 Tage im Papierkorb und wird dann endgültig vom Server gelöscht.</p>
          <p>
            Ein Turnier kann für den Spieltag auf einen Hallen-Server übertragen werden. Dort liegt dann eine Kopie, für die verantwortlich ist, wer diesen Server betreibt.
          </p>

          <h2>Stammdaten</h2>
          <p>
            Zu Vereinen kann eine Kontaktperson mit Telefon und E-Mail-Adresse gespeichert werden, zu Schiedsrichtern Name, Verein, Lizenz, Telefon und E-Mail-Adresse. Die
            Kontaktdaten sehen nur Administratoren und Manager.
          </p>

          {o.mail && (
            <>
              <h2>E-Mails</h2>
              <p>
                Die Anwendung versendet E-Mails für Einladungen, das Zurücksetzen von Passwörtern und Hinweise zu Änderungen an deinem Konto. Dafür werden deine E-Mail-Adresse
                und dein Name an den Mail-Server des Betreibers übergeben.
              </p>
            </>
          )}

          <h2>Sicherungskopien</h2>
          <p>
            Der Betreiber kann Sicherungskopien aller Daten anlegen, damit nach einem Ausfall nichts verloren geht. Gelöschte Daten können darin enthalten sein, bis die Kopie
            gelöscht wird.
          </p>

          <h2>Weitergabe von Daten</h2>
          <p>
            Wir geben deine Daten nicht an Dritte weiter, außer an technische Dienstleister, die für den Betrieb nötig sind. Die Anwendung selbst übermittelt keine Daten in
            Länder außerhalb der EU.
          </p>

          <h2>Sicherheit</h2>
          <p>
            {o.https && "Die Verbindung zur Anwendung ist verschlüsselt (HTTPS). "}Passwörter werden nur als Hash gespeichert, du kannst eine Zwei-Faktor-Anmeldung einschalten,
            und der Zugriff auf Daten ist nach Rollen beschränkt.
          </p>

          <h2>Deine Rechte</h2>
          <p>
            Du hast das Recht auf Auskunft, Berichtigung, Löschung, Einschränkung der Verarbeitung, Widerspruch und Datenübertragbarkeit (Art. 15 bis 21 DSGVO). Eine erteilte
            Einwilligung kannst du jederzeit widerrufen. Wende dich dafür an den oben genannten Verantwortlichen. Du kannst dich außerdem bei einer
            Datenschutz-Aufsichtsbehörde beschweren{o.authority ? `. Zuständig ist: ${o.authority}.` : "."}
          </p>
          <p>
            <Link to="/impressum">Impressum</Link>
          </p>
        </>
      )}
    </LegalPage>
  );
}
