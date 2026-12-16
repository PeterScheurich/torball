import { useEffect, useState } from "react";

/** The time, refreshed often enough for a clock. Use it in small components: each refresh renders them. */
export function useNow(ms = 250): number {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), ms);
    return () => window.clearInterval(timer);
  }, [ms]);
  return now;
}

/** Only this page is on the screen: no header of the app. */
export function useBarePage(active = true) {
  useEffect(() => {
    document.body.classList.toggle("bare", active);
    return () => document.body.classList.remove("bare");
  }, [active]);
}

/** Keeps the screen on. Browsers only offer that on https or localhost; elsewhere nothing happens. */
export function useWakeLock() {
  useEffect(() => {
    let lock: { release(): Promise<void> } | undefined;
    let gone = false;
    const ask = async () => {
      if (document.visibilityState !== "visible") return;
      try {
        lock = await navigator.wakeLock?.request("screen");
        if (gone) void lock?.release();
      } catch {
        /* not possible here, e.g. low battery */
      }
    };
    void ask();
    document.addEventListener("visibilitychange", ask);
    return () => {
      gone = true;
      document.removeEventListener("visibilitychange", ask);
      void lock?.release().catch(() => {});
    };
  }, []);
}

export function useFullscreen() {
  const [full, setFull] = useState(() => !!document.fullscreenElement);
  useEffect(() => {
    const changed = () => setFull(!!document.fullscreenElement);
    document.addEventListener("fullscreenchange", changed);
    return () => document.removeEventListener("fullscreenchange", changed);
  }, []);
  const toggle = () => void (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen()).catch(() => {});
  return { full, toggle };
}
