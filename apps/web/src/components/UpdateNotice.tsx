import { useEffect, useState } from "react";
import { useLocation } from "react-router-dom";
import { t } from "../i18n.ts";

const EVERY = 10 * 60_000;

/** The files of the app on the server, if they are not the ones running here; undefined: nothing new, or no answer. */
async function newerFiles() {
  try {
    const res = await fetch("/", { cache: "no-store" });
    // The names contain a hash of the content. None at all: a proxy or a Wi-Fi sign-in page answered.
    const files = res.ok ? ((await res.text()).match(/\/assets\/[\w.-]+/g) ?? []) : [];
    return files.every((f) => document.querySelector(`[src="${f}"], [href="${f}"]`)) ? undefined : files.join();
  } catch {
    return undefined;
  }
}

/**
 * A tab that stays open keeps the old version of the app. This says so, but never reloads by itself:
 * somebody may be typing. Not while a game is recorded, nor on the referees' display.
 */
export function UpdateNotice() {
  const busy = /^\/t\/[^/]+\/(game|anzeige)\//.test(useLocation().pathname);
  const [newer, setNewer] = useState<string>();
  const [later, setLater] = useState<string>();
  useEffect(() => {
    const check = () => {
      if (document.visibilityState === "visible") void newerFiles().then((f) => f && setNewer(f));
    };
    const timer = setInterval(check, EVERY);
    document.addEventListener("visibilitychange", check);
    window.addEventListener("online", check);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", check);
      window.removeEventListener("online", check);
    };
  }, []);
  const show = !!newer && newer !== later && !busy;
  return (
    <div className={show ? "update-notice no-print" : "no-print"}>
      <p role="status">{show && t.update.text}</p>
      {show && (
        <>
          <button type="button" onClick={() => window.location.reload()}>
            {t.update.reload}
          </button>
          <button
            type="button"
            className="button-secondary"
            onClick={() => {
              setLater(newer);
              document.getElementById("main")?.focus({ preventScroll: true });
            }}
          >
            {t.update.later}
          </button>
        </>
      )}
    </div>
  );
}
