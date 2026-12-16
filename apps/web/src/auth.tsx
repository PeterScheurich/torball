import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import type { Look } from "@tt/shared";
import { api, ApiError, NetworkError, type Me } from "./api.ts";
import { chosen, pick } from "./i18n.ts";
import { applyLook, keepOnDevice, lookOf, storedMe } from "./look.ts";

interface Auth {
  me: Me | null;
  /** True while the first /me request runs. */
  loading: boolean;
  setMe(me: Me | null): void;
  /** Asks the server again who is signed in. */
  reload(): Promise<void>;
  logout(): Promise<void>;
  look: Look;
  /** Takes effect at once. Saved with the account, for guests and helpers on this device. */
  changeLook(part: Partial<Look>): Promise<void>;
}

/** Settings changed without a connection; the value is the account they belong to. */
const UNSENT = "tt-look-unsent";
let saving: Promise<unknown> = Promise.resolve();

/** One after the other and always the latest state, so a slow answer never wins over a newer choice. */
const saveLook = () =>
  (saving = saving
    .catch(() => {})
    .then(() => api("PUT", "/me/look", lookOf(storedMe())))
    .then(() => localStorage.removeItem(UNSENT)));

/** The texts are loaded once per page, so another language needs a new one. */
const followLanguage = () => {
  if (pick() !== chosen) location.reload();
};

const Ctx = createContext<Auth | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [me, setMe] = useState<Me | null>(() => {
    // Remembered for offline use: without a connection the app still opens the local tournaments.
    return storedMe();
  });
  const [look, setLook] = useState(() => lookOf(storedMe()));
  const [loading, setLoading] = useState(true);

  const remember = (m: Me | null) => {
    if (m) localStorage.setItem("tt-me", JSON.stringify(m));
    else localStorage.removeItem("tt-me");
    setMe(m);
    const now = lookOf(m);
    setLook(now);
    applyLook(now);
  };

  const reload = async () => {
    const waiting = localStorage.getItem(UNSENT);
    if (waiting && waiting === storedMe()?.id) await saveLook().catch(() => {});
    await api<Me>("GET", "/me")
      .then((m) => {
        // Still not sent: the choice made here stays.
        remember(localStorage.getItem(UNSENT) === m.id ? { ...m, look: lookOf(storedMe()) } : m);
        followLanguage();
      })
      .catch((e) => {
        if (e instanceof ApiError && e.status === 401) remember(null);
      });
  };
  useEffect(() => {
    void reload().finally(() => setLoading(false));
  }, []);

  const logout = async () => {
    await api("POST", "/logout").catch(() => {});
    remember(null);
    followLanguage();
  };

  const changeLook = async (part: Partial<Look>) => {
    const current = storedMe();
    const next = { ...lookOf(current), ...part };
    if (!current || current.helper) {
      keepOnDevice(next);
      remember(current);
    } else {
      localStorage.setItem(UNSENT, current.id);
      remember({ ...current, look: next });
      await saveLook().catch((e) => {
        // Without a connection it is sent at the next start.
        if (!(e instanceof NetworkError)) throw e;
      });
    }
    followLanguage();
  };

  return <Ctx.Provider value={{ me, loading, setMe: (m) => (remember(m), followLanguage()), reload, logout, look, changeLook }}>{children}</Ctx.Provider>;
}

export function useAuth(): Auth {
  const a = useContext(Ctx);
  if (!a) throw new Error("useAuth outside AuthProvider");
  return a;
}
