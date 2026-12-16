import { Fragment, useRef, useState, type FormEvent } from "react";
import { Navigate, NavLink, useParams } from "react-router-dom";
import type { Club, ClubTeam, MasterKind, MasterReferee } from "@tt/shared";
import { api, errorText } from "../api.ts";
import { useAuth } from "../auth.tsx";
import { PageHeading } from "../components/PageHeading.tsx";
import { PlaceSuggestions } from "../components/PlaceSuggestions.tsx";
import { SaveNotice, useNotice } from "../components/SaveNotice.tsx";
import { StandardRules } from "../components/StandardRules.tsx";
import { useMasterData } from "../data/masterData.ts";
import { t } from "../i18n.ts";

const m = t.master;
type Field = { key: string; label: string; required?: boolean; type?: string; list?: string };
const CLUB_FIELDS: Field[] = [
  { key: "name", label: m.clubName, required: true },
  { key: "state", label: m.state, list: "states" },
  { key: "country", label: m.country, list: "countries" },
  { key: "contactName", label: m.contactName },
  { key: "contactPhone", label: m.phone, type: "tel" },
  { key: "contactEmail", label: m.email, type: "email" },
];
const REFEREE_FIELDS: Field[] = [
  { key: "firstName", label: m.firstName },
  { key: "lastName", label: m.lastName, required: true },
  { key: "phone", label: m.phone, type: "tel" },
  { key: "email", label: m.email, type: "email" },
];

/** Clubs with their teams, and referees - copied into tournaments, never linked. */
export function MasterDataPage() {
  const { area } = useParams();
  const { me } = useAuth();
  if (area === "regeln")
    return (
      <>
        <h1>{m.title}</h1>
        <MasterTabs />
        <StandardRules canEdit={me?.globalRole === "admin"} />
      </>
    );
  if (area !== "vereine" && area !== "schiedsrichter") return <Navigate to="/stammdaten/vereine" replace />;
  // The key: messages and open rows of one area do not belong to the other.
  return <MasterArea key={area} area={area} />;
}

const MasterTabs = () => (
  <nav className="tabs" aria-label={m.title}>
    <NavLink to="/stammdaten/vereine">{m.clubs}</NavLink>
    <NavLink to="/stammdaten/schiedsrichter">{m.referees}</NavLink>
    <NavLink to="/stammdaten/regeln">{t.standardRules.title}</NavLink>
  </nav>
);

function MasterArea({ area }: { area: "vereine" | "schiedsrichter" }) {
  const { me } = useAuth();
  const { master, reload } = useMasterData();
  const { message, announce } = useNotice();
  const [error, setError] = useState<string | null>(null);
  const newButton = useRef<HTMLButtonElement>(null);
  /** The row that is open for changes. */
  const [openId, setOpenId] = useState("");
  /** Whether the form for a new entry is open. Until somebody decides: only while the list is empty. */
  const [adding, setAdding] = useState<boolean>();
  const canEdit = me?.globalRole !== "user";

  async function run(action: () => Promise<unknown>, done: string) {
    setError(null);
    try {
      await action();
      await reload();
      announce(done);
      return true;
    } catch (err) {
      setError(errorText(err, t.errors));
      return false;
    }
  }

  async function add(e: FormEvent<HTMLFormElement>, kind: MasterKind, extra: object = {}) {
    e.preventDefault();
    const form = e.currentTarget;
    const f = { ...Object.fromEntries(new FormData(form)), ...extra } as Record<string, unknown>;
    if (kind === "masterReferee") f.licence = f.licence === "on";
    const name = String(f.name ?? f.lastName);
    if (await run(() => api("POST", `/master/${kind}`, f), m.added(name))) {
      if (kind !== "clubTeam") setAdding(true);
      form.reset();
      form.querySelector<HTMLElement>("input")?.focus();
    }
  }

  /** Saves one field when it is left. */
  function change(kind: MasterKind, item: { id: string }, key: string, value: string | boolean, name: string, input?: HTMLInputElement) {
    const old = (item as Record<string, unknown>)[key] ?? (typeof value === "boolean" ? false : "");
    if (old === (typeof value === "string" ? value.trim() : value)) return;
    if (input?.required && !String(value).trim()) {
      input.value = String(old);
      return setError(m.nameMissing);
    }
    void run(() => api("PUT", `/master/${kind}/${encodeURIComponent(item.id)}`, { [key]: value }), m.saved(name));
  }

  async function remove(kind: MasterKind, id: string, name: string) {
    if (!window.confirm(m.removeConfirm(name))) return;
    if (await run(() => api("DELETE", `/master/${kind}/${encodeURIComponent(id)}`), m.removed(name))) newButton.current?.focus();
  }

  const addForm = (kind: MasterKind, list: Field[], rest?: React.ReactNode) => (
    <form onSubmit={(e) => void add(e, kind)} className="wide-form">
      <table className="form-table">
        <tbody>
          {list.map((f) => (
            <tr key={f.key}>
              <th scope="row">
                <label htmlFor={`new-${f.key}`}>{f.label}</label>
              </th>
              <td>
                <input id={`new-${f.key}`} name={f.key} type={f.type ?? "text"} list={f.list} required={f.required} maxLength={120} data-unsaved={f.required ? t.teams.notAdded : undefined} />
              </td>
            </tr>
          ))}
          {rest}
        </tbody>
      </table>
      <button type="submit">{m.add}</button>
    </form>
  );

  const editFields = (kind: MasterKind, item: Club | MasterReferee, list: Field[], name: string) =>
    list.map((f) => {
      const value = (item as unknown as Record<string, string | undefined>)[f.key] ?? "";
      return (
        <div className="field" key={f.key}>
          <label htmlFor={`${item.id}-${f.key}`}>{f.label}</label>
          <input
            id={`${item.id}-${f.key}`}
            type={f.type ?? "text"}
            list={f.list}
            required={f.required}
            maxLength={120}
            defaultValue={value}
            key={value}
            onBlur={(e) => change(kind, item, f.key, e.currentTarget.value, name, e.currentTarget)}
          />
        </div>
      );
    });

  const clubOptions = (
    <>
      <option value="">{m.noClub}</option>
      {master.club.map((c) => (
        <option key={c.id} value={c.id}>
          {c.name}
        </option>
      ))}
    </>
  );

  /** One entry: the row to read, and below it the fields when it is open for changes. */
  const row = (item: { id: string }, name: string, cells: React.ReactNode[], edit: React.ReactNode) => (
    <Fragment key={item.id}>
      <tr>
        <th scope="row">{name}</th>
        {cells.map((c, i) => (
          <td key={i}>{c}</td>
        ))}
        {canEdit && (
          <td>
            <button type="button" className="button-secondary" aria-label={m.editOne(name)} aria-expanded={openId === item.id} aria-controls={`${item.id}-edit`} onClick={() => setOpenId(openId === item.id ? "" : item.id)}>
              {openId === item.id ? m.close : m.edit}
            </button>
          </td>
        )}
      </tr>
      {canEdit && openId === item.id && (
        <tr className="edit-row" id={`${item.id}-edit`}>
          <td colSpan={cells.length + 2}>{edit}</td>
        </tr>
      )}
    </Fragment>
  );

  const table = (heads: string[], rows: React.ReactNode) => (
    <div className="table-wrapper">
      <table className="data-table even">
        <thead>
          <tr>
            {heads.map((h) => (
              <th scope="col" key={h}>{h}</th>
            ))}
            {canEdit && <th scope="col">{m.actions}</th>}
          </tr>
        </thead>
        <tbody>{rows}</tbody>
      </table>
    </div>
  );

  function clubRow(c: Club) {
    const teams: ClubTeam[] = master.clubTeam.filter((x) => x.clubId === c.id);
    const names = teams.length ? <ul className="cell-list">{teams.map((x) => <li key={x.id}>{x.name}</li>)}</ul> : m.noTeams;
    const cells = [names, c.state, c.country, ...(canEdit ? [c.contactName] : [])];
    return row(c, c.name, cells, (
      <>
        <div className="inline-form">{editFields("club", c, CLUB_FIELDS, c.name)}</div>
        <h3>{m.teamsOf(c.name)}</h3>
        <ul className="list">
          {teams.map((x) => (
            <li key={x.id} className="inline-form">
              <div className="field">
                <label htmlFor={x.id}>{m.teamName}</label>
                <input id={x.id} required maxLength={80} defaultValue={x.name} key={x.name} onBlur={(e) => change("clubTeam", x, "name", e.currentTarget.value, x.name, e.currentTarget)} />
              </div>
              <button type="button" className="button-delete" aria-label={m.remove(x.name)} onClick={() => void remove("clubTeam", x.id, x.name)}>
                ✕
              </button>
            </li>
          ))}
        </ul>
        <form onSubmit={(e) => void add(e, "clubTeam", { clubId: c.id })} className="inline-form">
          <div className="field">
            <label htmlFor={`${c.id}-team`}>{m.newTeam}</label>
            <input id={`${c.id}-team`} name="name" required maxLength={80} data-unsaved={t.teams.notAdded} />
          </div>
          <button type="submit">{m.addTeam}</button>
        </form>
        <p>
          <button type="button" className="button-delete" onClick={() => void remove("club", c.id, c.name)}>
            {m.remove(c.name)}
          </button>
        </p>
      </>
    ));
  }

  function refereeRow(r: MasterReferee) {
    const name = [r.firstName, r.lastName].filter(Boolean).join(" ");
    const cells = [master.club.find((c) => c.id === r.clubId)?.name ?? m.noClub, t.yesNo(r.licence === true), ...(canEdit ? [r.phone, r.email] : [])];
    return row(r, name, cells, (
      <>
        <div className="inline-form">
          {editFields("masterReferee", r, REFEREE_FIELDS, name)}
          <div className="field">
            <label htmlFor={`${r.id}-club`}>{m.club}</label>
            <select id={`${r.id}-club`} value={r.clubId ?? ""} onChange={(e) => change("masterReferee", r, "clubId", e.currentTarget.value, name)}>
              {clubOptions}
            </select>
          </div>
          <label className="check">
            <input type="checkbox" checked={r.licence === true} onChange={(e) => change("masterReferee", r, "licence", e.currentTarget.checked, name)} /> {m.licence}
          </label>
        </div>
        <p>
          <button type="button" className="button-delete" onClick={() => void remove("masterReferee", r.id, name)}>
            {m.remove(name)}
          </button>
        </p>
      </>
    ));
  }

  const empty = (area === "vereine" ? master.club : master.masterReferee).length === 0;
  const formOpen = adding ?? empty;
  return (
    <>
      <h1>{m.title}</h1>
      <p>{canEdit ? m.intro : m.introReadOnly}</p>
      <MasterTabs />
      <PageHeading level={2}>
        {area === "vereine" ? m.clubs : m.referees}
      </PageHeading>
      {error && <p role="alert" className="error">{error}</p>}
      <SaveNotice message={message} />
      {canEdit && area === "vereine" && (
        <>
          <PlaceSuggestions id="states" kind="state" used={master.club.map((c) => c.state)} />
          <PlaceSuggestions id="countries" kind="country" used={master.club.map((c) => c.country)} />
        </>
      )}
      {canEdit && (
        <section className={formOpen ? "panel" : undefined}>
          <button ref={newButton} type="button" className="button-secondary panel-toggle" aria-expanded={formOpen} aria-controls="new-entry" onClick={() => setAdding(!formOpen)}>
            {area === "vereine" ? m.newClub : m.newReferee}
          </button>
          <div id="new-entry" hidden={!formOpen}>
            {area === "vereine"
              ? addForm("club", CLUB_FIELDS)
              : addForm(
                  "masterReferee",
                  REFEREE_FIELDS,
                  <>
                    <tr>
                      <th scope="row">
                        <label htmlFor="new-clubId">{m.club}</label>
                      </th>
                      <td>
                        <select id="new-clubId" name="clubId">{clubOptions}</select>
                      </td>
                    </tr>
                    <tr>
                      <th scope="row">
                        <label htmlFor="new-licence">{m.licence}</label>
                      </th>
                      <td>
                        <input id="new-licence" name="licence" type="checkbox" />
                      </td>
                    </tr>
                  </>,
                )}
          </div>
        </section>
      )}
      {area === "vereine"
        ? empty
          ? <p>{m.noClubs}</p>
          : table([m.club, m.teams, m.state, m.country, ...(canEdit ? [m.contactName] : [])], master.club.map(clubRow))
        : empty
          ? <p>{m.noReferees}</p>
          : table([m.name, m.club, m.licenceHead, ...(canEdit ? [m.phone, m.email] : [])], master.masterReferee.map(refereeRow))}
    </>
  );
}
