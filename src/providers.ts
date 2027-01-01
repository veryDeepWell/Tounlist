import { catalogJSON } from "./catalogRequest";
export function soundCloudLink(value: string) {
  const url = value
    .trim()
    .replace(
      /^https:\/\/(?:www\.|m\.)?soundcloud\.com\//,
      "https://soundcloud.com/",
    )
    .replace(/\/$/, "");
  if (
    !/^https:\/\/soundcloud\.com\/[a-zA-Z0-9_-]{1,100}\/[a-zA-Z0-9_-]{1,200}$/.test(
      url,
    ) ||
    /^https:\/\/soundcloud\.com\/(?:discover|search|you|charts|stations|tags|sets)\//i.test(
      url,
    ) ||
    /\/(sets|likes|tracks|reposts|albums|popular-tracks|followers|following)$/i.test(
      url,
    )
  )
    throw Error();
  return url;
}
export function jamendoId(value: string) {
  if (/^[1-9]\d{0,11}$/.test(value.trim())) return value.trim();
  const id = value
    .trim()
    .match(
      /^https:\/\/(?:www\.)?jamendo\.com\/track\/([1-9]\d{0,11})(?:\/[^?#\s]*)?$/,
    )?.[1];
  if (!id) throw Error();
  return id;
}
export type Hit = {
  id: string;
  name: string;
  artist: string;
  seconds: number;
  pages?: string[];
  video?: string;
  soundcloud?: string;
};
export async function lookup(
  title: string,
  client?: string,
  signal?: AbortSignal,
): Promise<Hit[]> {
  const url = new URL(
    client
      ? "https://api.jamendo.com/v3.0/tracks/"
      : "https://vocadb.net/api/songs",
  );
  url.search = new URLSearchParams(
    client
      ? { client_id: client, limit: "6", namesearch: title, format: "json" }
      : {
          query: title,
          maxResults: "10",
          sort: "RatingScore",
          fields: "PVs,WebLinks",
        },
  ).toString();
  const data = await catalogJSON(
    client ? "Jamendo" : "VocaDB",
    url,
    signal ?? AbortSignal.timeout(15000),
  );
  if (client && data.headers?.status !== "success")
    throw Error(
      data.headers?.code === 5
        ? "client"
        : data.headers?.code === 11
          ? "suspended"
          : "Jamendo",
    );
  const rows: {
    id: number | string;
    name: string;
    artist_name?: string;
    artistString?: string;
    duration?: number;
    lengthSeconds?: number;
    webLinks?: { url: string }[];
    pvs?: {
      service: string;
      pvType: string;
      pvId: string;
      url?: string;
      disabled?: boolean;
    }[];
  }[] = client ? data.results : data.items;
  return rows
    .filter((r) => /^[1-9]\d{0,11}$/.test(String(r.id)))
    .map((r) => ({
      id: String(r.id),
      pages: client
        ? undefined
        : artistPages([
            ...(r.webLinks ?? []).map((w) => w.url),
            ...(r.pvs ?? [])
              .filter((v) => v.pvType === "Original" && !v.disabled)
              .map((v) => v.url),
          ]),
      name: r.name,
      artist: r.artist_name ?? r.artistString ?? "",
      seconds: r.duration ?? r.lengthSeconds ?? 0,
      soundcloud: client
        ? undefined
        : originalAudio(
            r.pvs?.find(
              (v) =>
                v.service === "SoundCloud" &&
                v.pvType === "Original" &&
                !v.disabled,
            )?.url,
          ),
      video: client
        ? undefined
        : r.pvs?.find(
            (v) =>
              v.service === "Youtube" &&
              v.pvType === "Original" &&
              !v.disabled &&
              /^[\w-]{11}$/.test(v.pvId),
          )?.pvId,
    }));
}
export function originalAudio(raw?: string) {
  try {
    return raw ? soundCloudLink(raw.replace(/^http:/, "https:")) : undefined;
  } catch {
    return undefined;
  }
}
export function artistPages(values: (string | undefined)[]) {
  return [
    ...new Set(
      values.flatMap((value) => {
        if (typeof value !== "string") return [];
        const page = value.replace(/^http:/, "https:");
        return /^https:\/\/(?:[a-z0-9-]+\.bandcamp\.com\/track\/[\w-]+|piapro\.jp\/t\/[\w-]+)\/?$/i.test(
          page,
        )
          ? [page]
          : [];
      }),
    ),
  ];
}
