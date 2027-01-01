import { it, expect, vi } from "vitest";
import { videos, original, searchYouTube } from "../src/videoSearch";
import { discover, type Discovery } from "../src/discovery";
const song = {
  title: "Demo",
  artists: ["Artist"],
  duration_ms: 98000,
  isrc: null,
};
const hit = {
  id: "1",
  name: "Demo",
  artist: "Artist",
  video: "Demo0000001",
  seconds: 98,
};
const base: Discovery = {
  audius: [],
  archive: [],
  jamendo: [],
  errors: [],
  jamEnabled: false,
};
it("prioritizes library pairs, checks ambiguous versions and deduplicates videos", () => {
  expect(original(song, hit)).toBe(true);
  expect(original(song, { ...hit, artist: "Other" })).toBe(false);
  expect(original(song, { ...hit, seconds: 104 })).toBe(false);
  expect(
    videos(
      { ...song, youtube_candidate: hit.video },
      {
        ...base,
        voca: [hit],
        youtube: [{ id: hit.video, title: "Demo", channel: "A" }],
      },
    ),
  ).toHaveLength(1);
});
it("passes the key only to the API header and selects embeddable music", async () => {
  const request = vi.fn().mockResolvedValue(
    Response.json({
      items: [
        {
          id: { videoId: hit.video },
          snippet: { title: "Demo", channelTitle: "Artist" },
        },
      ],
    }),
  );
  vi.stubGlobal("fetch", request);
  try {
    const result = await searchYouTube(
      song,
      "unit-test-key",
      new AbortController().signal,
    );
    expect(result[0].id).toBe(hit.video);
    const [u, o] = request.mock.calls[0];
    expect(u.hostname).toBe("www.googleapis.com");
    expect(u.href).not.toContain("unit-test-key");
    expect(u.searchParams.get("videoEmbeddable")).toBe("true");
    expect(o.headers["X-Goog-Api-Key"]).toBe("unit-test-key");
  } finally {
    vi.unstubAllGlobals();
  }
});
it("skips Google for archive matches and continues after Openverse throttling", async () => {
  vi.stubGlobal("localStorage", { getItem: () => null });
  const hosts: string[] = [];
  vi.stubGlobal("fetch", async (u: URL) => {
    hosts.push(u.hostname);
    if (u.hostname === "open.audio") return Response.json({ results: [] });
    if (u.hostname === "api-v2.hearthis.at") return Response.json([]);
    if (u.hostname === "api.openverse.org")
      return new Response(null, { status: 429 });
    return Response.json({
      data: [],
      items: [],
      pages: [],
      response: { docs: [] },
    });
  });
  try {
    const blocked = new Set<string>();
    const signal = new AbortController().signal;
    const data = await discover(
      { ...song, youtube_candidate: hit.video },
      signal,
      "test",
      blocked,
    );
    expect(data.limited).toBe(false);
    expect(data.errors).toEqual(["Openverse"]);
    expect(hosts).not.toContain("www.googleapis.com");
    await discover(song, signal, "test", blocked);
    expect(hosts).toContain("www.googleapis.com");
    expect(hosts.filter((h) => h === "api.openverse.org")).toHaveLength(1);
  } finally {
    vi.unstubAllGlobals();
  }
});
