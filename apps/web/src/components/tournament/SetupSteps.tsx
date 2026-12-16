import { useRef, useState, type ReactNode } from "react";
import { Link, useNavigate } from "react-router-dom";
import { t } from "../../i18n.ts";
import { PageHeading } from "../PageHeading.tsx";

export type SetupStep = keyof typeof t.wizard.steps;
export const SETUP_STEPS: readonly SetupStep[] = ["angaben", "regeln", "mannschaften", "modus", "spielplan"];

/** One step of setting up a tournament. Every entry is saved at once, so leaving is always safe. */
export function SetupFrame({ base, step, steps, children }: { base: string; step: SetupStep; steps: readonly SetupStep[]; children: ReactNode }) {
  const navigate = useNavigate();
  const box = useRef<HTMLDivElement>(null);
  const [error, setError] = useState<string | null>(null);
  const index = steps.indexOf(step);
  const previous = steps[index - 1];
  const next = steps[index + 1];

  /** Do not walk away from a value that was refused or a team that was typed but not added. */
  function go(to: string) {
    const refused = box.current?.querySelector<HTMLElement>('[aria-invalid="true"]');
    const unsaved = [...(box.current?.querySelectorAll<HTMLInputElement>("input[data-unsaved]") ?? [])].find((x) => x.value.trim());
    const stop = refused ?? unsaved;
    if (stop) {
      setError(refused ? t.wizard.fixFirst : (unsaved!.dataset.unsaved ?? null));
      stop.focus();
      return;
    }
    navigate(to);
  }

  return (
    <>
      <PageHeading level={2}>{t.wizard.step(index + 1, steps.length, t.wizard.steps[step])}</PageHeading>
      <div ref={box} onInput={() => setError(null)} onSubmit={() => setError(null)}>
        {children}
      </div>
      {error && <p role="alert" className="error">{error}</p>}
      <div className="wizard-actions">
        {previous && (
          <button type="button" className="button-secondary" onClick={() => go(`${base}/einrichten/${previous}`)}>
            {t.wizard.back}
          </button>
        )}
        <button type="button" onClick={() => go(next ? `${base}/einrichten/${next}` : `${base}/uebersicht`)}>
          {next ? t.wizard.next : t.wizard.finish}
        </button>
      </div>
      {next && (
        <p>
          {t.wizard.saved} <Link to={`${base}/uebersicht`}>{t.wizard.later}</Link>
        </p>
      )}
    </>
  );
}
