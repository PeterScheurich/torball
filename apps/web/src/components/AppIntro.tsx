import { t } from "../i18n.ts";
import { INTRO_URL } from "../links.ts";

/** One line for guests who do not know the app yet. Small on purpose: most come for the schedule. */
export function AppIntro() {
  return (
    <div className="app-intro">
      <img src="/images/intro.svg" alt="" width="96" height="72" />
      <p>
        {t.about.intro} <a href={INTRO_URL}>{t.about.link}</a>
      </p>
    </div>
  );
}
