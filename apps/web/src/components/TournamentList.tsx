import { useId, useState } from "react";
import { Link } from "react-router-dom";
import { formatDate } from "../format.ts";
import { t } from "../i18n.ts";

export interface ListEntry {
  id: string;
  name: string;
  date?: string;
  venue?: string;
  closed?: boolean;
  started?: boolean;
  to: string;
  /** Shown after the venue. */
  notes: string[];
}

/** From this many tournaments on there is a search field. */
const SEARCH_FROM = 9;

/** What matters now comes first; closed tournaments are folded by year, the latest year is open.
 * `below` is the heading this list belongs to when it is not the only one on the page. */
export function TournamentList({ entries, overdue, below }: { entries: ListEntry[]; overdue?: boolean; below?: string }) {
  const searchId = useId();
  const Heading = below ? "h3" : "h2";
  const [query, setQuery] = useState("");
  const x = t.tournaments;
  const today = new Date().toLocaleDateString("sv");
  const words = query.toLocaleLowerCase().split(/\s+/).filter(Boolean);
  const found = entries.filter((e) => {
    const text = [e.name, formatDate(e.date), e.date, e.venue, ...e.notes].join(" ").toLocaleLowerCase();
    return words.every((w) => text.includes(w));
  });
  // No date yet: last.
  const soonest = (a: ListEntry, b: ListEntry) => (a.date || "9").localeCompare(b.date || "9") || a.name.localeCompare(b.name);
  // A date that has passed without being closed belongs to the top as well: there is something left to do.
  const isNow = (e: ListEntry) => !!e.started || (!!e.date && e.date <= today);
  const open = found.filter((e) => !e.closed).sort(soonest);
  const closed = found.filter((e) => e.closed).sort((a, b) => (b.date ?? "").localeCompare(a.date ?? "") || a.name.localeCompare(b.name));
  const years = [...new Set(closed.map((e) => e.date?.slice(0, 4) ?? ""))];

  const rows = (list: ListEntry[]) => (
    <ul className="card-list">
      {list.map((e) => (
        <li key={e.id}>
          <Link to={e.to}>{e.name}</Link>
          {/* Always there: the columns must line up, also without a date or venue. */}
          <span className="when">{formatDate(e.date)}</span>
          <span className="where">{e.venue}</span>
          {e.notes.map((n) => (
            <span key={n}>{n}</span>
          ))}
          {overdue && !e.closed && e.date && e.date < today && <span>{x.overdue}</span>}
        </li>
      ))}
    </ul>
  );
  const part = (heading: string, list: ListEntry[]) =>
    list.length > 0 && (
      <section>
        <Heading>{heading}</Heading>
        {rows(list)}
      </section>
    );

  return (
    <>
      {entries.length >= SEARCH_FROM && (
        <div className="list-search">
          <label htmlFor={searchId}>{below ? x.searchIn(below) : x.search}</label>
          <input id={searchId} type="search" value={query} onChange={(e) => setQuery(e.target.value)} />
          <span role="status">{words.length > 0 && x.found(found.length)}</span>
        </div>
      )}
      {part(x.now, open.filter(isNow))}
      {part(x.planned, open.filter((e) => !isNow(e)))}
      {closed.length > 0 && (
        <section>
          <Heading>{x.closed}</Heading>
          {years.map((year, i) => {
            const list = closed.filter((e) => (e.date?.slice(0, 4) ?? "") === year);
            return (
              <details key={`${year}-${words.length > 0}`} open={words.length > 0 || i === 0}>
                <summary>{x.year(year, list.length)}</summary>
                {rows(list)}
              </details>
            );
          })}
        </section>
      )}
    </>
  );
}
