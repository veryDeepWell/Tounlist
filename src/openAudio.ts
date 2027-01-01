import type { Lookup } from "./audius";
import { catalogJSON } from "./catalogRequest";
import { validOpen, type OpenTrack } from "./openCatalog";

type Recording = {
  id: number;
  title: string;
  is_local: boolean;
  is_playable: boolean;
  license: string;
  content_category: string;
  listen_url: string;
  artist_credit?: { credit: string }[];
  uploads?: { duration: number; mimetype: string; is_local: boolean }[];
};
const normalize = (s: string) =>
  s
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, "");
export function matchOpenAudio(rows: Recording[], song: Lookup): OpenTrack[] {
  const title = normalize(song.title);
  if (!title) return [];
  const ranked = rows
    .flatMap((row) => {
      if (
        row?.is_local !== true ||
        row.is_playable !== true ||
        row.license !== "cc0-1.0" ||
        row.content_category !== "music" ||
        !Number.isSafeInteger(row.id) ||
        typeof row.title !== "string" ||
        !Array.isArray(row.uploads)
      )
        return [];
      const upload = row.uploads.find(
        (u) =>
          u?.is_local === true &&
          /^audio\/(mpeg|mp3|ogg|opus|flac|wav|mp4|aac)$/.test(u.mimetype) &&
          Number.isFinite(u.duration) &&
          u.duration > 0,
      );
      if (!upload) return [];
      const name = normalize(row.title);
      if (!name.includes(title)) return [];
      const artist = (Array.isArray(row.artist_credit) ? row.artist_credit : [])
        .map((c) => c?.credit)
        .filter((v) => typeof v === "string")
        .join(", ");
      const sameArtist = song.artists.some(
        (a) =>
          normalize(a) &&
          normalize(artist + " " + row.title).includes(normalize(a)),
      );
      const delta = song.duration_ms
        ? Math.abs(upload.duration - song.duration_ms / 1000)
        : Infinity;
      if (name !== title && !sameArtist && (title.length < 4 || delta > 5))
        return [];
      const track: OpenTrack = {
        source: "open.audio",
        license: "CC0",
        title: row.title,
        artist,
        seconds: upload.duration,
        page: "https://open.audio/library/tracks/" + row.id,
        url: "https://open.audio" + row.listen_url,
      };
      const score =
        Number(sameArtist) * 4 +
        Number(name === title) * 2 +
        Number(delta <= 5);
      return validOpen(track) ? [{ track, score, delta }] : [];
    })
    .sort((a, b) => b.score - a.score || a.delta - b.delta);
  const unique = new Map<string, OpenTrack>();
  for (const { track } of ranked)
    if (!unique.has(track.url)) unique.set(track.url, track);
  return [...unique.values()].slice(0, 6);
}
export async function searchOpenAudio(song: Lookup, signal: AbortSignal) {
  const url = new URL("https://open.audio/api/v2/tracks/");
  const q = song.title.trim();
  if (!normalize(q)) return [];
  url.search = new URLSearchParams({
    q,
    license: "cc0-1.0",
    playable: "true",
    page_size: "20",
  }).toString();
  const data = await catalogJSON("open.audio", url, signal);
  if (!Array.isArray(data.results)) throw Error("Invalid results");
  return matchOpenAudio(data.results, song);
}
