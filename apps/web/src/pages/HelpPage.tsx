import { useEffect } from "react";
import { useLocation } from "react-router-dom";
import { PageHeading } from "../components/PageHeading.tsx";
import { language } from "../i18n.ts";
import { help, TOPICS } from "../texts/help.ts";

/** One page with everything, so the browser's search finds it. /hilfe#spielplan opens at that topic. */
export function HelpPage() {
  const { hash } = useLocation();
  const h = help[language];
  useEffect(() => {
    if (!hash) return;
    const heading = document.getElementById(hash.slice(1));
    heading?.focus();
    heading?.scrollIntoView();
  }, [hash]);
  return (
    <article className="help">
      <PageHeading>{h.title}</PageHeading>
      <p>{h.intro}</p>
      <nav aria-label={h.contents}>
        <ul>
          {TOPICS.map((id) => (
            <li key={id}>
              <a href={`#${id}`}>{h.topics[id].title}</a>
            </li>
          ))}
        </ul>
      </nav>
      {TOPICS.map((id) => (
        <section key={id}>
          <h2 id={id} tabIndex={-1}>{h.topics[id].title}</h2>
          {h.topics[id].text.map((p) => (
            <p key={p}>{p.split(/(https:\S+)/).map((x) => (x.startsWith("https:") ? <a key={x} href={x}>{x}</a> : x))}</p>
          ))}
        </section>
      ))}
    </article>
  );
}
