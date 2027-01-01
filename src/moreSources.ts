import { catalogJSON } from "./catalogRequest";
import { validOpen, type OpenTrack } from "./openCatalog";
import type { Lookup } from "./audius";

export function videoId(raw: string) {
  try {
    const u = new URL(raw.trim());
    if (u.protocol !== "https:" || u.password || u.username || u.port) return;
    const id =
      u.hostname === "youtu.be"
        ? u.pathname.slice(1)
        : [
              "youtube.com",
              "www.youtube.com",
              "m.youtube.com",
              "music.youtube.com",
            ].includes(u.hostname) && u.pathname === "/watch"
          ? u.searchParams.get("v")
          : null;
    if (id && /^[\w-]{11}$/.test(id)) return id;
  } catch {
    return;
  }
}
export function extraPlayer(embed: string) {
  if (/^youtube:[\w-]{11}$/.test(embed)) {
    const id = embed.slice(8);
    return {
      src: "https://www.youtube.com/embed/" + id,
      page: "https://www.youtube.com/watch?v=" + id,
      label: "YouTube",
    };
  }
  if (/^archive:[\w-][\w.-]*$/.test(embed)) {
    const id = embed.slice(8);
    return {
      src: "https://archive.org/embed/" + id,
      page: "https://archive.org/details/" + id,
      label: "Internet Archive",
    };
  }
}
type Row = {
  id: string;
  title: string;
  creator?: string;
  license: string;
  url: string;
  foreign_landing_url: string;
};
export type OpenResult = {
  title: string;
  creator: string;
  page: string;
  direct?: OpenTrack;
  preview: boolean;
};
export function parseOpen(row: Row): OpenResult[] {
  if (
    !["cc0", "pdm"].includes(row.license) ||
    typeof row.title !== "string" ||
    !/^https:\/\/(commons\.wikimedia\.org|freesound\.org|www\.jamendo\.com|archive\.org)\//.test(
      row.foreign_landing_url,
    )
  )
    return [];
  const page = row.foreign_landing_url;
  const hit: OpenTrack = {
    title: row.title,
    source: "Wikimedia Commons",
    license: row.license === "cc0" ? "CC0" : "Public Domain",
    url: row.url,
    page: page.replace(
      "https://commons.wikimedia.org/w/index.php?curid=",
      "https://commons.wikimedia.org/?curid=",
    ),
  };
  return [
    {
      title: row.title,
      creator: String(row.creator ?? ""),
      page,
      direct: validOpen(hit) ? hit : undefined,
      preview: typeof row.url === "string" && row.url.includes("/previews/"),
    },
  ];
}
export async function openverse(
  song: Lookup,
  signal: AbortSignal,
): Promise<OpenResult[]> {
  const url = new URL("https://api.openverse.org/v1/audio/");
  url.search = new URLSearchParams({
    q: song.artists[0] + " " + song.title,
    license: "cc0,pdm",
    page_size: "8",
  }).toString();
  const data = await catalogJSON("Openverse", url, signal);
  return data.results.flatMap(parseOpen);
}
