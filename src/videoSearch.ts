import type { Lookup } from "./audius";
import type { Hit } from "./providers";
import type { Discovery } from "./discovery";
export type Video = { id: string; title: string; channel: string };
export function validVideo(id: unknown): id is string {
  return typeof id === "string" && /^[a-zA-Z0-9_-]{11}$/.test(id);
}
export function original(song: Lookup, h: Hit) {
  const norm = (s: string) =>
    s
      .normalize("NFKC")
      .toLowerCase()
      .replace(/[^\p{L}\p{N}]/gu, "");
  return (
    validVideo(h.video) &&
    !!norm(song.title) &&
    norm(song.title) === norm(h.name) &&
    song.artists.some((a) => norm(a) && norm(a) === norm(h.artist)) &&
    (!song.duration_ms ||
      !h.seconds ||
      Math.abs(song.duration_ms - h.seconds * 1000) <= 5000)
  );
}
export function recommended(
  song: Lookup & { youtube_candidate?: string | null },
  data?: Discovery,
) {
  if (validVideo(song.youtube_candidate)) return song.youtube_candidate;
  return data?.voca?.find((h) => original(song, h))?.video;
}
export function videos(
  song: Lookup & { youtube_candidate?: string | null },
  data?: Discovery,
) {
  const list: Video[] = [];
  if (validVideo(song.youtube_candidate))
    list.push({
      id: song.youtube_candidate,
      title: song.title,
      channel: "YouTube Music · из архива",
    });
  for (const h of data?.voca ?? [])
    if (validVideo(h.video) && original(song, h))
      list.push({
        id: h.video,
        title: h.name,
        channel: "VocaDB · " + h.artist,
      });
  for (const v of data?.youtube ?? []) if (validVideo(v.id)) list.push(v);
  return list.filter((v, i) => list.findIndex((o) => o.id === v.id) === i);
}
export async function searchYouTube(
  song: Lookup,
  key: string,
  signal: AbortSignal,
): Promise<Video[]> {
  const url = new URL("https://www.googleapis.com/youtube/v3/search");
  url.search = new URLSearchParams({
    part: "snippet",
    type: "video",
    videoCategoryId: "10",
    videoEmbeddable: "true",
    videoSyndicated: "true",
    maxResults: "4",
    q: song.artists[0] + " " + song.title,
  }).toString();
  const res = await fetch(url, {
    headers: { "X-Goog-Api-Key": key },
    credentials: "omit",
    redirect: "error",
    referrerPolicy: "origin",
    signal,
  });
  if (!res.ok) throw Error("HTTP " + res.status);
  const data = await res.json();
  return data.items.flatMap(
    (v: {
      id?: { videoId?: string };
      snippet?: { title?: string; channelTitle?: string };
    }) => {
      const id = v.id?.videoId;
      return validVideo(id) &&
        typeof v.snippet?.title === "string" &&
        typeof v.snippet.channelTitle === "string"
        ? [{ id, title: v.snippet.title, channel: v.snippet.channelTitle }]
        : [];
    },
  );
}
