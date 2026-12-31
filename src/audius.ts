export type Lookup = {
  title: string;
  artists: string[];
  duration_ms: number;
  isrc: string | null;
};
type Entry = {
  id: string;
  title: string;
  duration: number;
  isrc?: string;
  user?: { name: string; is_verified?: boolean };
  is_available?: boolean;
  is_streamable?: boolean;
  access?: { stream: boolean };
  is_stream_gated?: boolean;
  stream_conditions?: unknown;
  allowed_api_keys?: string[];
  is_delete?: boolean;
  is_unlisted?: boolean;
  permalink?: string;
};
function norm(s: string) {
  return s
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, "");
}
export function candidate(s: Lookup, t: Entry) {
  if (
    !t ||
    !t.user?.name ||
    !t.title ||
    !/^\w{1,64}$/.test(t.id) ||
    !Number.isFinite(t.duration) ||
    t.duration <= 0 ||
    t.is_delete ||
    t.is_unlisted
  )
    return null;
  const title = norm(t.title) === norm(s.title) && !!norm(s.title);
  const artist = s.artists.some(
    (a) => norm(a) && norm(a) === norm(t.user!.name),
  );
  const delta =
    s.duration_ms > 0 ? Math.abs(s.duration_ms / 1000 - t.duration) : Infinity;
  const isrc = !!s.isrc && !!t.isrc && norm(s.isrc) === norm(t.isrc);
  const conflict = !!s.isrc && !!t.isrc && !isrc;
  const plausible = (isrc || (title && artist)) && delta <= 5 && !conflict;
  const streamable =
    t.is_available === true &&
    t.is_streamable === true &&
    t.access?.stream === true &&
    t.is_stream_gated === false &&
    !t.stream_conditions &&
    !t.allowed_api_keys?.length;
  const page = t.permalink?.startsWith("/")
    ? "https://audius.co" + t.permalink
    : undefined;
  return {
    id: t.id,
    page,
    title: t.title,
    artist: t.user.name,
    verified: !!t.user.is_verified,
    seconds: t.duration,
    delta,
    isrc,
    plausible,
    streamable,
    score:
      (isrc ? 100 : 0) +
      (title ? 30 : 0) +
      (artist ? 30 : 0) +
      (delta <= 5 ? 15 : 0) +
      (streamable ? 3 : 0),
  };
}
export type Candidate = NonNullable<ReturnType<typeof candidate>>;

export async function inspectCandidate(
  song: Lookup,
  id: string,
  signal: AbortSignal,
) {
  if (!/^[a-zA-Z0-9_-]{1,64}$/.test(id)) throw Error();
  const res = await fetch("https://api.audius.co/v1/tracks/" + id, {
    signal,
    credentials: "omit",
    referrerPolicy: "no-referrer",
  });
  if (!res.ok) throw Error();
  const track = candidate(song, (await res.json()).data);
  if (!track || track.id !== id) throw Error();
  return track;
}

export async function searchAudius(
  s: Lookup,
  signal?: AbortSignal,
  titleOnly = false,
) {
  const url = new URL("https://api.audius.co/v1/tracks/search");
  url.searchParams.set(
    "query",
    titleOnly ? s.title : s.artists[0] + " " + s.title,
  );
  url.searchParams.set("limit", titleOnly ? "50" : "12");
  const controller = new AbortController();
  const cancel = () => controller.abort();
  signal?.addEventListener("abort", cancel);
  const timer = setTimeout(cancel, 12000);
  try {
    const r = await fetch(url, {
      signal: controller.signal,
      credentials: "omit",
      referrerPolicy: "no-referrer",
    });
    if (!r.ok) throw Error("HTTP " + r.status);
    const data = (await r.json()).data;
    if (!Array.isArray(data)) throw Error("Invalid response");
    return data
      .map((t) => candidate(s, t))
      .filter((t): t is Candidate => !!t)
      .sort((a, b) => b.score - a.score);
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener("abort", cancel);
  }
}
