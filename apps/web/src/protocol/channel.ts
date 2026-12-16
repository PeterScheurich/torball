// The referee display usually hangs on the recording computer as a second screen. The recording page
// hands it the events directly, window to window: an eight-second deadline cannot wait for a server.
// Without a recording window on this device the display lives on its own synchronised data.
import type { EventDoc } from "@tt/shared";

export type ChannelMessage =
  | { kind: "events"; tournamentId: string; gameId: string; events: EventDoc[] }
  /** A display has just opened and wants the current state. */
  | { kind: "ask"; tournamentId: string };

/** Sent regularly even if nothing happens, so the display can tell a quiet phase from a closed window. */
export const HEARTBEAT_MS = 3000;
export const SILENT_AFTER_MS = 10_000;

export const openChannel = () => (typeof BroadcastChannel === "undefined" ? undefined : new BroadcastChannel("tt-protocol"));
