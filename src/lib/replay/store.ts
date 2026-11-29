/**
 * Bundled replay files (`data/replays/{presetId}.json`), validated on first load
 * and cached per instance. Read-only in production (ARCHITECTURE §9).
 */
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { validateReplay, type ReplayFile } from "./schema";

const REPLAY_DIR = join(process.cwd(), "data", "replays");
const PRESET_ID = /^[a-z0-9-]{1,64}$/;

type Entry = { ok: true; replay: ReplayFile } | { ok: false; reason: string };
const cache = new Map<string, Entry>();

export function isValidPresetId(id: string): boolean {
  return PRESET_ID.test(id);
}

export function loadReplay(presetId: string): Entry {
  if (!isValidPresetId(presetId)) return { ok: false, reason: "invalid preset id" };
  const hit = cache.get(presetId);
  if (hit) return hit;
  const path = join(REPLAY_DIR, `${presetId}.json`);
  let entry: Entry;
  if (!existsSync(path)) entry = { ok: false, reason: "no replay for this preset" };
  else {
    try {
      entry = validateReplay(JSON.parse(readFileSync(path, "utf8")), presetId);
    } catch {
      entry = { ok: false, reason: "replay file is not valid JSON" };
    }
  }
  cache.set(presetId, entry);
  return entry;
}

export function hasValidReplay(presetId: string): boolean {
  return loadReplay(presetId).ok;
}
