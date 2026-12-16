import { useEffect, useState } from "react";
import { withDefaults, type Rules } from "@tt/shared";
import { api, errorText } from "../api.ts";
import { t } from "../i18n.ts";
import { PageHeading } from "./PageHeading.tsx";
import { SaveNotice, useNotice } from "./SaveNotice.tsx";
import { RulesForm } from "./tournament/RulesSection.tsx";

const s = t.standardRules;

/** What a new tournament starts with (server: standardRules.ts). */
export function StandardRules({ canEdit }: { canEdit: boolean }) {
  const [value, setValue] = useState<Partial<Rules>>();
  const [error, setError] = useState<string | null>(null);
  const { message, announce } = useNotice();

  useEffect(() => {
    api<{ value: Partial<Rules> }>("GET", "/standard-rules").then((r) => setValue(r.value), (err) => setError(errorText(err, t.errors)));
  }, []);

  async function reset() {
    if (!window.confirm(s.resetConfirm)) return;
    setError(null);
    try {
      setValue((await api<{ value: Partial<Rules> }>("DELETE", "/standard-rules", {})).value);
      announce(s.resetDone);
    } catch (err) {
      setError(errorText(err, t.errors));
    }
  }

  return (
    <>
      <PageHeading level={2}>{s.title}</PageHeading>
      <p>
        {s.intro} {!canEdit && s.readOnly}
      </p>
      {error && <p role="alert" className="error">{error}</p>}
      {value && (
        <RulesForm
          rules={withDefaults(value)}
          canEdit={canEdit}
          protocol
          onSave={async (change) => setValue((await api<{ value: Partial<Rules> }>("PUT", "/standard-rules", change)).value)}
        />
      )}
      {canEdit && value && (
        <>
          <button type="button" className="button-secondary" onClick={() => void reset()}>
            {s.reset}
          </button>
          <SaveNotice message={message} />
        </>
      )}
    </>
  );
}
