import type { Lookup } from "./audius";

export type OpenTrack = {
  title: string;
  source: "Wikimedia Commons" | "Internet Archive" | "open.audio";
  artist?: string;
  seconds?: number;
  license: "CC0" | "Public Domain";
  url: string;
  page: string;
};
export function validOpen(t: OpenTrack) {
  if (
    typeof t?.title !== "string" ||
    !["CC0", "Public Domain"].includes(t.license) ||
    typeof t.url !== "string" ||
    typeof t.page !== "string"
  )
    return false;
  if (t.source === "open.audio")
    return (
      t.license === "CC0" &&
      typeof t.artist === "string" &&
      Number.isFinite(t.seconds) &&
      t.seconds! > 0 &&
      /^https:\/\/open\.audio\/library\/tracks\/[1-9]\d*$/.test(t.page) &&
      /^https:\/\/open\.audio\/api\/v2\/listen\/[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}\/$/.test(
        t.url,
      )
    );
  try {
    const u = new URL(t.url);
    if (
      u.href !== t.url ||
      u.search ||
      u.hash ||
      u.href.length > 2048 ||
      !/\.(mp3|oga|ogg|wav|flac|m4a)$/i.test(u.pathname)
    )
      return false;
    decodeURIComponent(u.pathname);
    return t.source === "Wikimedia Commons"
      ? /^https:\/\/upload\.wikimedia\.org\/wikipedia\/commons\/[a-f0-9]\/[a-f0-9]{2}\/[^/]+$/.test(
          t.url,
        ) && /^https:\/\/commons\.wikimedia\.org\/\?curid=\d+$/.test(t.page)
      : t.source === "Internet Archive" &&
          /^https:\/\/archive\.org\/details\/[\w-][\w.-]*$/.test(t.page) &&
          t.url.startsWith(t.page.replace("/details/", "/download/") + "/");
  } catch {
    return false;
  }
}
export async function getJSON(url: URL, signal: AbortSignal) {
  const r = await fetch(url, {
    headers:
      url.hostname === "commons.wikimedia.org"
        ? {
            "Api-User-Agent":
              "Tonlist/1.0 (https://verydeepwell.github.io/Tounlist/)",
          }
        : undefined,
    signal,
    credentials: "omit",
    referrerPolicy: "no-referrer",
  });
  if (!r.ok) throw Error("HTTP " + r.status);
  return r.json();
}
type WikiPage = {
  pageid: number;
  title: string;
  imageinfo?: {
    mime: string;
    url: string;
    extmetadata?: Record<string, { value: string }>;
  }[];
};
export function wikiTrack(page: WikiPage): OpenTrack[] {
  const file = page.imageinfo?.[0];
  if (!file || !/^(audio\/|application\/ogg$)/.test(file.mime)) return [];
  const meta = file.extmetadata;
  const license =
    meta?.License?.value === "cc0" && meta.LicenseShortName?.value === "CC0"
      ? "CC0"
      : meta?.Copyrighted?.value === "False" &&
          meta.LicenseShortName?.value === "Public domain"
        ? "Public Domain"
        : null;
  if (!license) return [];
  const u = new URL(file.url);
  u.search = "";
  const hit: OpenTrack = {
    source: "Wikimedia Commons",
    url: u.href,
    title: page.title.replace(/^File:/, ""),
    license,
    page: "https://commons.wikimedia.org/?curid=" + page.pageid,
  };
  return validOpen(hit) ? [hit] : [];
}
export async function commons(
  song: Lookup,
  signal: AbortSignal,
): Promise<OpenTrack[]> {
  const clean = (s: string) => s.replace(/[^\p{L}\p{N} ]/gu, " ").trim();
  const artist = clean(song.artists[0] ?? ""),
    title = clean(song.title);
  if (!artist || !title) return [];
  const url = new URL(
    "https://commons.wikimedia.org/w/rest.php/v1/search/page",
  );
  url.searchParams.set("q", artist + " " + title + " filetype:audio");
  url.searchParams.set("limit", "6");
  const { pages } = await getJSON(url, signal);
  const ids = pages
    .filter((p: { key: string }) => p.key.startsWith("File:"))
    .map((p: { id: number }) => p.id)
    .filter(Number.isSafeInteger);
  if (!ids.length) return [];
  const api = new URL("https://commons.wikimedia.org/w/api.php");
  api.search = new URLSearchParams({
    action: "query",
    pageids: ids.join("|"),
    prop: "imageinfo",
    iiprop: "mime|url|extmetadata",
    iiextmetadatafilter: "LicenseShortName|License|Copyrighted",
    format: "json",
    formatversion: "2",
    origin: "*",
  }).toString();
  const data = await getJSON(api, signal);
  return data.query.pages.flatMap(wikiTrack);
}
export function archiveLicense(value: unknown) {
  if (typeof value !== "string") return null;
  const m = value.match(
    /^https?:\/\/creativecommons\.org\/publicdomain\/(zero|mark)\/1\.0\/?$/i,
  );
  return m ? (m[1].toLowerCase() === "zero" ? "CC0" : "Public Domain") : null;
}
type FileInfo = { name: string; title?: string; private?: boolean | string };
export async function archiveTracks(
  id: string,
  signal: AbortSignal,
  targetTitle = "",
): Promise<OpenTrack[]> {
  if (!/^[\w-][\w.-]*$/.test(id) || id === ".." || id === ".") return [];
  const data = await getJSON(
    new URL("https://archive.org/metadata/" + id),
    signal,
  );
  const license = archiveLicense(data.metadata?.licenseurl);
  if (
    !license ||
    data.is_dark ||
    data.metadata.identifier !== id ||
    data.metadata["access-restricted-item"] ||
    data.metadata.mediatype !== "audio"
  )
    return [];
  const norm = (s: string) =>
    s
      .normalize("NFKC")
      .toLowerCase()
      .replace(/[^\p{L}\p{N}]/gu, "");
  const target = norm(targetTitle);
  const rank = (t: OpenTrack) =>
    Number(!!target && norm(t.title).includes(target)) * 2 +
    Number(/\.mp3$/i.test(t.url));
  const files: FileInfo[] = data.files;
  return files
    .flatMap((f): OpenTrack[] => {
      if (f.private || !f.name || f.name.includes("/") || f.name.includes("\\"))
        return [];
      const t: OpenTrack = {
        source: "Internet Archive",
        title: (typeof f.title === "string" && f.title) || f.name,
        license,
        page: "https://archive.org/details/" + id,
        url:
          "https://archive.org/download/" +
          id +
          "/" +
          encodeURIComponent(f.name),
      };
      return validOpen(t) ? [t] : [];
    })
    .sort((a, b) => rank(b) - rank(a))
    .slice(0, 8);
}
