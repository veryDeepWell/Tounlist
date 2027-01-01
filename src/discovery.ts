import { searchAudius, type Lookup, type Candidate } from "./audius";
import { lookup, type Hit } from "./providers";

export function spotifyID(raw: string) {
  const url = new URL(raw.trim());
  const id = url.pathname.match(
    /^\/(?:intl-[a-z]{2}\/)?track\/([a-zA-Z0-9]{22})\/?$/,
  )?.[1];
  if (
    !id ||
    url.origin !== "https://open.spotify.com" ||
    url.username ||
    url.password
  )
    throw Error();
  return id;
}
export function durationMs(input: string) {
  if (!input.trim()) return 0;
  const m = input.trim().match(/^(\d{1,4}):([0-5]\d)$/);
  if (!m || !(+m[1] || +m[2])) throw Error();
  return (+m[1] * 60 + +m[2]) * 1000;
}
async function json(url: URL, signal: AbortSignal) {
  const r = await fetch(url, {
    signal,
    credentials: "omit",
    referrerPolicy: "no-referrer",
  });
  if (!r.ok) throw Error("HTTP " + r.status);
  return r.json();
}
export async function spotifyInfo(id: string, signal: AbortSignal) {
  const u = new URL("https://open.spotify.com/oembed");
  u.searchParams.set("url", "https://open.spotify.com/track/" + id);
  const data = await json(u, signal);
  if (typeof data.title !== "string" || !data.title.trim()) throw Error();
  const cover =
    /^https:\/\/(?:i\.scdn\.co|image-cdn-[a-z]+\.spotifycdn\.com)\/image\/[a-zA-Z0-9]+$/.test(
      data.thumbnail_url,
    )
      ? String(data.thumbnail_url)
      : null;
  return { title: data.title as string, cover };
}
type Page = { title: string; href: string };
async function archivePages(s: Lookup, signal: AbortSignal): Promise<Page[]> {
  const clean = (v: string) =>
    v
      .replace(/[^\p{L}\p{N} ]/gu, " ")
      .replace(/\s+/g, " ")
      .trim();
  const title = clean(s.title),
    artist = clean(s.artists[0]);
  if (!title || !artist) return [];
  const url = new URL("https://archive.org/advancedsearch.php");
  url.searchParams.set(
    "q",
    'mediatype:audio AND licenseurl:* AND title:"' +
      title +
      '" AND (creator:"' +
      artist +
      '" OR title:"' +
      artist +
      '")',
  );
  for (const field of ["title", "identifier"])
    url.searchParams.append("fl[]", field);
  url.searchParams.set("rows", "5");
  url.searchParams.set("output", "json");
  const { response } = await json(url, signal);
  return response.docs
    .filter((r: { identifier: string }) =>
      /^[a-zA-Z0-9_-][a-zA-Z0-9_.-]*$/.test(r.identifier),
    )
    .map((r: { title: string; identifier: string }) => ({
      title: String(r.title),
      href: "https://archive.org/details/" + r.identifier,
    }));
}
export type Discovery = {
  audius: Candidate[];
  archive: Page[];
  jamendo: Hit[];
  errors: string[];
  jamEnabled: boolean;
  limited?: boolean;
};
export async function discover(
  s: Lookup,
  signal: AbortSignal,
): Promise<Discovery> {
  const client = localStorage.getItem("jamendoClient")?.trim();
  const results = await Promise.allSettled([
    searchAudius(s, signal),
    searchAudius(s, signal, true),
    archivePages(s, signal),
    client ? lookup(s.title, client, signal) : Promise.resolve([]),
  ]);
  const [one, two, archive, jam] = results;
  const errors = results.flatMap((r, i) =>
    r.status === "rejected"
      ? [["Audius", "Audius по названию", "Internet Archive", "Jamendo"][i]]
      : [],
  );
  const merged = [
    ...new Map(
      [
        ...(one.status === "fulfilled" ? one.value : []),
        ...(two.status === "fulfilled" ? two.value : []),
      ].map((c) => [c.id, c]),
    ).values(),
  ].sort((a, b) => b.score - a.score);
  return {
    audius: merged.slice(0, 12),
    archive: archive.status === "fulfilled" ? archive.value : [],
    jamendo: jam.status === "fulfilled" ? jam.value : [],
    errors,
    jamEnabled: !!client,
    limited: results.some(
      (r) => r.status === "rejected" && r.reason?.message === "HTTP 429",
    ),
  };
}
