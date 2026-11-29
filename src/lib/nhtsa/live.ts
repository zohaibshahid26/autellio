import "server-only";
import { LiveNhtsa } from "./live-core";

const USER_AGENT = "autellio/1.0 (public NHTSA data, research demo)";

/** The per-instance live NHTSA client (server only). */
export const liveNhtsa = new LiveNhtsa(async (url, signal) => {
  const res = await fetch(url, { headers: { "user-agent": USER_AGENT, accept: "application/json" }, signal, cache: "no-store" });
  if (!res.ok) throw new Error(`NHTSA HTTP ${res.status}`);
  return res.json();
});
