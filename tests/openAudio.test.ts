import { it, expect, vi, afterEach } from "vitest";
import { matchOpenAudio, searchOpenAudio } from "../src/openAudio";
import { validOpen, archiveTracks } from "../src/openCatalog";
const song = {
  title: "Demo",
  artists: ["Artist"],
  duration_ms: 98000,
  isrc: "private",
};
const row = {
  id: 123,
  title: "Demo",
  license: "cc0-1.0",
  is_local: true,
  is_playable: true,
  content_category: "music",
  listen_url: "/api/v2/listen/12345678-abcd-4567-abcd-123456789abc/",
  artist_credit: [{ credit: "Artist" }],
  uploads: [{ is_local: true, mimetype: "audio/opus", duration: 98 }],
};
afterEach(() => vi.unstubAllGlobals());
it("keeps local playable CC0 music and only stable listen links", () => {
  const [track] = matchOpenAudio([row], song);
  expect(track.url).toBe("https://open.audio" + row.listen_url);
  expect(validOpen({ ...track, url: track.url + "?token=temp" })).toBe(false);
  expect(
    validOpen({
      ...track,
      page: "https://open.audio.example.org/library/tracks/123",
    }),
  ).toBe(false);
  for (const change of [
    { license: "cc-by" },
    { is_playable: false },
    { content_category: "podcast" },
    { is_local: false },
    { uploads: [] },
    { title: "Another song" },
    {
      title: "Demo remix",
      artist_credit: [],
      uploads: [{ ...row.uploads[0], duration: 501 }],
    },
    { listen_url: "/api/v2/listen/../" },
  ])
    expect(matchOpenAudio([{ ...row, ...change }], song)).toEqual([]);
});
it("searches by title only, ranks by artist and duration and deduplicates results", async () => {
  const other = {
    ...row,
    artist_credit: [{ credit: "Someone else" }],
    listen_url: row.listen_url.replace("1234", "abcd"),
  };
  const request = vi
    .fn()
    .mockResolvedValue(Response.json({ results: [other, row, row] }));
  vi.stubGlobal("fetch", request);
  vi.stubGlobal("localStorage", { getItem: () => null });
  const tracks = await searchOpenAudio(song, new AbortController().signal);
  expect(tracks.map((t) => t.artist)).toEqual(["Artist", "Someone else"]);
  expect(Object.fromEntries(request.mock.calls[0][0].searchParams)).toEqual({
    q: "Demo",
    license: "cc0-1.0",
    playable: "true",
    page_size: "20",
  });
});
it("ranks matching Archive files before truncating a compilation", async () => {
  vi.stubGlobal(
    "fetch",
    vi.fn().mockResolvedValue(
      Response.json({
        metadata: {
          identifier: "item",
          mediatype: "audio",
          licenseurl: "https://creativecommons.org/publicdomain/zero/1.0/",
        },
        files: [
          ...Array.from({ length: 10 }, (_, i) => ({ name: i + ".mp3" })),
          { name: "11. Demo.ogg" },
        ],
      }),
    ),
  );
  const tracks = await archiveTracks(
    "item",
    new AbortController().signal,
    "demo",
  );
  expect(tracks[0].title).toBe("11. Demo.ogg");
});
