import type { Lookup } from "./audius";
import { db } from "./cloud";
import { parseSource, type Track } from "./player";
export type Recording = Lookup & {
  id: string;
  spotify_id: string | null;
  album: string;
  cover_url?: string | null;
  deezer_id?: string | null;
  preferred_source?: import("./ranking").Provider | null;
  audius_candidate: string | null;
  youtube_candidate?: string | null;
};
export type Link = {
  track_id: string;
  provider: "direct" | "audius" | "soundcloud" | "jamendo";
  external_id: string;
};
export type List = { id: string; name: string };
export type Membership = {
  playlist_id: string;
  track_id: string;
  position: number;
};
export async function fetchLibrary(owner: string) {
  if (!db) throw Error();
  const [tracks, lists, positions, sources] = await Promise.all([
    db
      .from("tracks")
      .select(
        "id,spotify_id,title,artists,album,duration_ms,isrc,audius_candidate,youtube_candidate,cover_url,deezer_id,preferred_source",
      )
      .eq("owner_id", owner)
      .order("title")
      .limit(1000),
    db.from("playlists").select("id,name").eq("owner_id", owner).order("name"),
    db
      .from("playlist_tracks")
      .select("playlist_id,track_id,position")
      .eq("owner_id", owner)
      .order("position")
      .limit(1000),
    db
      .from("track_sources")
      .select("track_id,provider,external_id")
      .eq("owner_id", owner)
      .limit(1000),
  ]);
  if (!tracks.data || !lists.data || !positions.data || !sources.data)
    throw Error();
  return {
    tracks: tracks.data as Recording[],
    lists: lists.data as List[],
    positions: positions.data as Membership[],
    sources: sources.data as Link[],
  };
}
export type Collection = Awaited<ReturnType<typeof fetchLibrary>>;
export function persistentUrl(input: string) {
  const url = new URL(parseSource(input).url);
  if (
    url.search ||
    url.hash ||
    url.pathname === "/" ||
    url.href.length > 2048 ||
    url.href.includes("?") ||
    url.href.includes("#")
  )
    throw Error();
  return url.href;
}
export function fromLink(track: Recording, link: Link): Track {
  const base = {
    title: track.title,
    artist: track.artists.join(", "),
    personal: true,
    cover: track.cover_url,
    album: track.album,
    recordingId: track.id,
    source: link.provider === "direct" ? "Прямая ссылка" : "Audius",
  };
  if (link.provider === "direct")
    return { ...base, url: persistentUrl(link.external_id) };
  if (
    link.provider !== "audius" ||
    !/^[a-zA-Z0-9_-]{1,64}$/.test(link.external_id)
  )
    throw Error();
  return {
    ...base,
    url: "https://api.audius.co/v1/tracks/" + link.external_id + "/stream",
    artist: base.artist + " · Audius",
  };
}
export async function prefer(
  song: Recording,
  provider: Recording["preferred_source"],
) {
  if (!db) throw Error();
  const { error } = await db
    .from("tracks")
    .update({ preferred_source: provider })
    .eq("id", song.id)
    .select("id")
    .single();
  if (error) throw error;
}
export async function changeLink(
  owner: string,
  link: Link,
  action: "add" | "remove" | "replace",
) {
  if (!db) throw Error();
  const table = db.from("track_sources");
  const query =
    action === "add"
      ? table.insert({ ...link, owner_id: owner })
      : (action === "remove"
          ? table.delete()
          : table.update({ external_id: link.external_id })
        )
          .eq("owner_id", owner)
          .eq("track_id", link.track_id)
          .eq("provider", link.provider);
  const { error } = await query.select("track_id").single();
  if (error) throw error;
}
