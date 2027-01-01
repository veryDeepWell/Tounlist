import { catalogJSON, delayCatalog } from "./catalogRequest";
import type { Lookup } from "./audius";

export type HearHit = {
  id: string;
  title: string;
  artist: string;
  seconds: number;
};
type Raw = {
  id: string | number;
  title: string;
  user?: { username: string };
  private: unknown;
  fan_exclusive_play: unknown;
  is_live: unknown;
  duration: string | number;
};
export function validHear(h: HearHit) {
  return (
    typeof h?.id === "string" &&
    /^[1-9]\d{0,14}$/.test(h.id) &&
    typeof h.title === "string" &&
    typeof h.artist === "string" &&
    Number.isFinite(h.seconds) &&
    h.seconds > 0
  );
}
export function parseHear(data: unknown, song: Lookup) {
  if (!Array.isArray(data)) {
    const msg = (data as { message?: string })?.message;
    if (msg === "No results found") return [];
    if (msg && /limit reached|rate.limit/i.test(msg)) throw Error("HTTP 429");
    throw Error("Unexpected response");
  }
  const no = (flag: unknown) => flag === 0 || flag === "0" || flag === false;
  const list: HearHit[] = data.flatMap((r: Raw) => {
    if (!r || !no(r.private) || !no(r.fan_exclusive_play) || !no(r.is_live))
      return [];
    const hit = {
      id: String(r.id),
      title: r.title,
      artist: r.user?.username ?? "",
      seconds: Number(r.duration),
    };
    return validHear(hit) ? [hit] : [];
  });
  const delta = (h: HearHit) => Math.abs(h.seconds - song.duration_ms / 1000);
  return (
    song.duration_ms ? list.sort((a, b) => delta(a) - delta(b)) : list
  ).slice(0, 5);
}
export async function searchHear(song: Lookup, signal: AbortSignal) {
  const url = new URL("https://api-v2.hearthis.at/search/");
  url.search = new URLSearchParams({
    type: "tracks",
    t: song.artists[0] + " " + song.title,
    count: "8",
  }).toString();
  const data = await catalogJSON("hearthis.at", url, signal);
  try {
    return parseHear(data, song);
  } catch (e) {
    if (e instanceof Error && e.message === "HTTP 429")
      delayCatalog("hearthis.at", null);
    throw e;
  }
}
