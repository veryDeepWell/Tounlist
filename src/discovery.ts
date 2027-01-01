import { searchOpenAudio } from "./openAudio";
import { failure } from "./catalogRequest";
import { searchHear, type HearHit } from "./hearthis";
import { searchAudius, type Lookup, type Candidate } from "./audius";
import { lookup, type Hit } from "./providers";
import { openverse, type OpenResult } from "./moreSources";
import { recommended, searchYouTube, type Video } from "./videoSearch";
import {
  commons,
  archiveLicense,
  archiveTracks,
  getJSON as json,
  type OpenTrack,
} from "./openCatalog";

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
type Page = { title: string; href: string; publicId?: string };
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
  for (const field of ["title", "identifier", "licenseurl"])
    url.searchParams.append("fl[]", field);
  url.searchParams.set("rows", "5");
  url.searchParams.set("output", "json");
  const { response } = await json(url, signal);
  return response.docs
    .filter((r: { identifier: string }) =>
      /^[a-zA-Z0-9_-][a-zA-Z0-9_.-]*$/.test(r.identifier),
    )
    .map((r: { title: string; identifier: string; licenseurl?: string }) => ({
      publicId: archiveLicense(r.licenseurl) ? r.identifier : undefined,
      title: String(r.title),
      href: "https://archive.org/details/" + r.identifier,
    }));
}
export type Discovery = {
  hear?: HearHit[];
  voca?: Hit[];
  openverse?: OpenResult[];
  youtube?: Video[];
  youtubeAt?: number;
  openTracks?: OpenTrack[];
  audius: Candidate[];
  archive: Page[];
  jamendo: Hit[];
  errors: string[];
  jamEnabled: boolean;
  limited?: boolean;
  issues?: Record<string, string>;
  partial?: boolean;
};
export async function discover(
  s: Lookup & { youtube_candidate?: string | null },
  signal: AbortSignal,
  key = "",
  blocked = new Set<string>(),
): Promise<Discovery> {
  const client = localStorage.getItem("jamendoClient")?.trim();
  const results = await Promise.allSettled([
    searchAudius(s, signal),
    searchAudius(s, signal, true),
    archivePages(s, signal),
    client
      ? blocked.has("Jamendo")
        ? Promise.reject(Error("cooldown"))
        : lookup(s.title, client, signal)
      : Promise.resolve([]),
    commons(s, signal),
    blocked.has("Openverse")
      ? Promise.reject(Error("cooldown"))
      : openverse(s, signal),
    blocked.has("VocaDB")
      ? Promise.reject(Error("cooldown"))
      : lookup(s.title, undefined, signal),
    blocked.has("hearthis.at")
      ? Promise.reject(Error("cooldown"))
      : searchHear(s, signal),
    blocked.has("open.audio")
      ? Promise.reject(Error("cooldown"))
      : searchOpenAudio(s, signal),
  ]);
  const [one, two, archive, jam, wiki, ov, voca, hear, oa] = results;
  if (oa.status === "rejected" && oa.reason?.message === "HTTP 429")
    blocked.add("open.audio");
  if (hear.status === "rejected" && hear.reason?.message === "HTTP 429")
    blocked.add("hearthis.at");
  if (ov.status === "rejected" && ov.reason?.message === "HTTP 429")
    blocked.add("Openverse");
  if (voca.status === "rejected" && voca.reason?.message === "HTTP 429")
    blocked.add("VocaDB");
  if (
    jam.status === "rejected" &&
    ["client", "suspended", "HTTP 429"].includes(jam.reason?.message)
  )
    blocked.add("Jamendo");
  const issues: Record<string, string> = {};
  for (const [name, r] of [
    ["open.audio", oa],
    ["VocaDB", voca],
    ["Openverse", ov],
    ["hearthis.at", hear],
    ["Jamendo", jam],
  ] as const)
    if (r.status === "rejected") issues[name] = failure(r.reason);
  const errors = results.flatMap((r, i) =>
    r.status === "rejected"
      ? [
          [
            "Audius",
            "Audius по названию",
            "Internet Archive",
            "Jamendo",
            "Wikimedia Commons",
            "Openverse",
            "VocaDB",
            "hearthis.at",
            "open.audio",
          ][i],
        ]
      : [],
  );
  const openTracks = wiki.status === "fulfilled" ? wiki.value : [];
  if (oa.status === "fulfilled") openTracks.unshift(...oa.value);
  let limited = results
    .filter((_, i) => i < 5 && i !== 3)
    .some((r) => r.status === "rejected" && r.reason?.message === "HTTP 429");
  if (archive.status === "fulfilled")
    for (const page of archive.value) {
      if (!page.publicId || limited) continue;
      try {
        openTracks.push(
          ...(await archiveTracks(page.publicId, signal, s.title)),
        );
      } catch (e) {
        limited = e instanceof Error && e.message === "HTTP 429";
        errors.push("Файлы Internet Archive");
        break;
      }
    }
  const merged = [
    ...new Map(
      [
        ...(one.status === "fulfilled" ? one.value : []),
        ...(two.status === "fulfilled" ? two.value : []),
      ].map((c) => [c.id, c]),
    ).values(),
  ].sort((a, b) => b.score - a.score);
  const data: Discovery = {
    hear: hear.status === "fulfilled" ? hear.value : [],
    voca: voca.status === "fulfilled" ? voca.value : [],
    openverse: ov.status === "fulfilled" ? ov.value : [],
    audius: merged.slice(0, 12),
    openTracks,
    archive: archive.status === "fulfilled" ? archive.value : [],
    jamendo: jam.status === "fulfilled" ? jam.value : [],
    errors,
    issues,
    jamEnabled: !!client,
    limited,
  };
  if (key && !recommended(s, data)) {
    try {
      if (blocked.has("YouTube")) throw Error("cooldown");
      data.youtube = await searchYouTube(s, key, signal);
      data.youtubeAt = Date.now();
    } catch (e) {
      if (e instanceof Error && /^HTTP (400|401|403|429)$/.test(e.message))
        blocked.add("YouTube");
      data.errors.push("YouTube");
    }
  }
  return data;
}
