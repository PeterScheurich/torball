import { useRef, useState, type CSSProperties, type FormEvent } from "react";
import { BASE, colour, coloursOf, isDark, MAX_OWN_THEMES, MIN_TEXT, newId, textContrast, type BaseColours, type OwnTheme } from "@tt/shared";
import { errorText } from "../api.ts";
import { useAuth } from "../auth.tsx";
import { PageHeading } from "../components/PageHeading.tsx";
import { SaveNotice, useNotice } from "../components/SaveNotice.tsx";
import { language, t } from "../i18n.ts";

const l = t.look;
const PARTS = ["bg", "text", "accent"] as const;
/** Rounded down: 4.49 must not read as 4.5. */
const ratio = (n: number) => `${(Math.floor(n * 10) / 10).toLocaleString(language, { minimumFractionDigits: 1 })}:1`;

/** Own colours: three base colours, the rest follows from them (shared/look.ts). */
export function LookPage() {
  const { me, look, changeLook } = useAuth();
  const { message, announce } = useNotice();
  const [error, setError] = useState<string | null>(null);
  const [id, setId] = useState("");
  const [name, setName] = useState("");
  const [start, setStart] = useState("light");
  /** As typed, `shown` are the last valid ones: a half-typed code does not disturb the preview. */
  const [typed, setTyped] = useState<BaseColours>(BASE.light);
  const [shown, setShown] = useState<BaseColours>(BASE.light);
  const nameField = useRef<HTMLInputElement>(null);

  const valid = (p: (typeof PARTS)[number]) => colour(typed[p]);
  const measured = textContrast(shown);
  const colours = coloursOf(shown);
  const preview = { ...colours, colorScheme: isDark(shown.bg) ? "dark" : "light" } as CSSProperties;

  function setColours(c: BaseColours) {
    setTyped(c);
    const [bg, text, accent] = PARTS.map((p) => colour(c[p]));
    setShown({ bg: bg ?? shown.bg, text: text ?? shown.text, accent: accent ?? shown.accent });
  }

  function fill(theme?: OwnTheme) {
    setId(theme?.id ?? "");
    setName(theme?.name ?? "");
    setStart("light");
    const { bg, text, accent } = theme ?? BASE.light;
    setColours({ bg, text, accent });
    setError(null);
  }

  async function keep(themes: OwnTheme[], theme: string, done: string) {
    try {
      await changeLook({ themes, theme });
      announce(done);
      return true;
    } catch (err) {
      setError(errorText(err, t.errors));
      return false;
    }
  }

  async function save(e: FormEvent) {
    e.preventDefault();
    setError(null);
    const clean = name.trim();
    if (!clean) return setError(l.nameMissing);
    if (look.themes.some((x) => x.name === clean && x.id !== id)) return setError(l.nameTaken(clean));
    if (!PARTS.every(valid)) return setError(l.codeInvalid);
    if (measured < MIN_TEXT) return setError(l.tooWeak(ratio(measured)));
    const theme: OwnTheme = { id: id || `own-${newId()}`, name: clean, ...shown };
    const themes = id ? look.themes.map((x) => (x.id === id ? theme : x)) : [...look.themes, theme];
    if (await keep(themes, theme.id, l.saved(clean))) fill();
  }

  async function remove(x: OwnTheme) {
    if (!window.confirm(l.removeConfirm(x.name))) return;
    if (id === x.id) fill();
    await keep(look.themes.filter((y) => y.id !== x.id), look.theme === x.id ? "auto" : look.theme, l.removed(x.name));
    nameField.current?.focus();
  }

  const starts = [...Object.entries(BASE).map(([key, c]) => ({ id: key, name: l.themes[key as keyof typeof BASE], ...c })), ...look.themes];
  const full = !id && look.themes.length >= MAX_OWN_THEMES;

  return (
    <>
      <PageHeading>{l.ownTitle}</PageHeading>
      <p>
        {l.ownIntro} {(!me || me.helper) && l.onDevice}
      </p>
      <SaveNotice message={message} />
      {look.themes.length > 0 && (
        <ul className="team-list plain">
          {look.themes.map((x) => (
            <li key={x.id} className="own-theme">
              <span className="swatches" aria-hidden="true">
                {PARTS.map((p) => (
                  <span key={p} style={{ background: x[p] }} />
                ))}
              </span>
              <strong>{x.name}</strong>
              {look.theme === x.id ? (
                <span>✓ {l.inUse}</span>
              ) : (
                <button type="button" className="button-secondary" aria-label={l.useOne(x.name)} onClick={() => void keep(look.themes, x.id, l.applied)}>
                  {l.use}
                </button>
              )}
              <button
                type="button"
                className="button-secondary"
                aria-label={l.change(x.name)}
                onClick={() => {
                  fill(x);
                  // After the next paint: with ten themes the form was not there before.
                  window.setTimeout(() => nameField.current?.focus(), 0);
                }}
              >
                {t.master.edit}
              </button>
              <button type="button" className="button-delete" aria-label={t.master.remove(x.name)} onClick={() => void remove(x)}>
                ✕
              </button>
            </li>
          ))}
        </ul>
      )}
      <h2>{id ? l.change(look.themes.find((x) => x.id === id)?.name ?? "") : l.create}</h2>
      {full ? (
        <p>{l.full(MAX_OWN_THEMES)}</p>
      ) : (
        <form onSubmit={save} noValidate className="look-form">
          <div>
            <div className="field">
              <label htmlFor="look-name">{l.name}</label>
              <input id="look-name" ref={nameField} value={name} required maxLength={60} onChange={(e) => setName(e.currentTarget.value)} />
            </div>
            {!id && (
              <div className="field">
                <label htmlFor="look-start">{l.startFrom}</label>
                <select
                  id="look-start"
                  value={start}
                  onChange={(e) => {
                    const { id: from, bg, text, accent } = starts.find((x) => x.id === e.currentTarget.value)!;
                    setStart(from);
                    setColours({ bg, text, accent });
                  }}
                >
                  {starts.map((x) => (
                    <option key={x.id} value={x.id}>{x.name}</option>
                  ))}
                </select>
              </div>
            )}
            {PARTS.map((p) => (
              <fieldset key={p} className="plain-fieldset colour">
                <legend>{l.parts[p]}</legend>
                <input type="color" aria-label={l.pick(l.parts[p])} value={shown[p]} onChange={(e) => setColours({ ...typed, [p]: e.currentTarget.value })} />
                <input
                  aria-label={l.code(l.parts[p])}
                  aria-describedby="look-code"
                  aria-invalid={valid(p) ? undefined : true}
                  value={typed[p]}
                  maxLength={7}
                  spellCheck={false}
                  autoComplete="off"
                  onChange={(e) => setColours({ ...typed, [p]: e.currentTarget.value })}
                />
              </fieldset>
            ))}
            <p id="look-code">{l.codeHint}</p>
          </div>
          <div>
            <div className="look-preview" style={preview} aria-hidden="true" inert>
              <h3>{l.preview}</h3>
              <p>
                {l.sampleText} <a href="#main">{l.sampleLink}</a>
              </p>
              <p className="error">{l.sampleError}</p>
              <div className="panel">
                <p>{l.samplePanel}</p>
                <input defaultValue={l.sampleField} size={12} tabIndex={-1} />{" "}
                <button type="button" tabIndex={-1}>{l.sampleButton}</button>
              </div>
            </div>
            <p role="status">
              {measured >= MIN_TEXT ? "✓ " : "⚠ "}
              {l.contrast(ratio(measured), ratio(MIN_TEXT))} {measured < MIN_TEXT ? l.contrastLow : colours["--accent"] !== shown.accent && l.adapted}
            </p>
          </div>
          <div className="wide">
            {error && <p role="alert" className="error">{error}</p>}
            <button type="submit">{l.save}</button>{" "}
            {id && (
              <button type="button" className="button-secondary" onClick={() => fill()}>
                {t.wizard.cancel}
              </button>
            )}
          </div>
        </form>
      )}
    </>
  );
}
