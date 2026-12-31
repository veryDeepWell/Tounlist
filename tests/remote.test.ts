import { it, expect } from "vitest";
import { rank, chosen } from "../src/ranking";
import { soundCloudLink, jamendoId } from "../src/providers";
import { candidate } from "../src/audius";
import { persistentUrl, fromLink } from "../src/remote";
const song = {
  id: "a",
  album: "A",
  spotify_id: null,
  audius_candidate: null,
  title: "海 - Live",
  artists: ["Sample"],
  duration_ms: 100000,
  isrc: "ZZ1000000000",
};
const result = {
  user: { name: "sample" },
  duration: 101,
  id: "t1",
  title: "海 live",
  is_available: true,
  is_streamable: true,
  is_stream_gated: false,
  access: { stream: true },
};
it("ranks confirmed queue links before widgets and ignores unverified candidates", () => {
  const track = {
    ...song,
    spotify_id: "a".repeat(22),
    deezer_id: "123",
    audius_candidate: "abc",
  };
  const options = rank(track, [
    {
      track_id: "a",
      provider: "soundcloud",
      external_id: "https://soundcloud.com/a/b",
    },
    { track_id: "other", provider: "audius", external_id: "bad" },
    {
      track_id: "a",
      provider: "direct",
      external_id: "https://example.invalid/x",
    },
  ]);
  expect(options.map((o) => o.provider)).toEqual([
    "direct",
    "soundcloud",
    "spotify",
    "deezer",
  ]);
  expect(chosen(track, options)?.provider).toBe("direct");
  expect(
    chosen({ ...track, preferred_source: "deezer" }, options)?.provider,
  ).toBe("deezer");
  expect(
    chosen({ ...track, preferred_source: "audius" }, options)?.provider,
  ).toBe("direct");
});
it("leaves missing sources empty and never creates queue links for catalogs", () => {
  expect(chosen(song, rank(song, []))).toBeUndefined();
  expect(
    rank({ ...song, spotify_id: "a".repeat(22), deezer_id: "123" }, []).every(
      (o) => !o.link,
    ),
  ).toBe(true);
});
it("compares normalized titles but preserves version and duration", () => {
  expect(candidate(song, result)).toMatchObject({
    plausible: true,
    streamable: true,
  });
  expect(candidate(song, { ...result, title: "海" })?.plausible).toBe(false);
  expect(candidate(song, { ...result, duration: 106 })?.plausible).toBe(false);
  expect(candidate(song, { ...result, isrc: "different" })?.plausible).toBe(
    false,
  );
});
it("excludes gated and restricted streams even if metadata matches", () => {
  for (const item of [
    { is_stream_gated: true },
    { allowed_api_keys: ["restricted"] },
    { access: { stream: false } },
    { is_available: false },
  ])
    expect(candidate(song, { ...result, ...item })?.streamable).toBe(false);
});
it("never accepts a signed URL as a permanent source", () => {
  for (const url of [
    "https://u:p@a.org/file",
    "https://a.org/file?q=1",
    "https://a.org/a#token",
    "javascript:alert(1)",
  ])
    expect(() => persistentUrl(url)).toThrow();
  expect(persistentUrl("https://example.org/file.mp3")).toBe(
    "https://example.org/file.mp3",
  );
});
it("builds a provider request from a stable id only", () => {
  const link = {
    provider: "audius" as const,
    track_id: "a",
    external_id: "abc",
  };
  expect(fromLink(song, link).url).toBe(
    "https://api.audius.co/v1/tracks/abc/stream",
  );
  expect(() => fromLink(song, { ...link, external_id: "../x" })).toThrow();
  for (const provider of ["jamendo", "soundcloud"] as const)
    expect(() => fromLink(song, { ...link, provider })).toThrow();
});
it("keeps only public SoundCloud permalinks", () => {
  expect(soundCloudLink("https://m.soundcloud.com/a/b/")).toBe(
    "https://soundcloud.com/a/b",
  );
  for (const url of [
    "https://soundcloud.com/a/b?secret=1",
    "https://soundcloud.com/a/b/s-token",
    "https://soundcloud.com.evil.example/a/b",
    "https://soundcloud.com/a/sets",
  ])
    expect(() => soundCloudLink(url)).toThrow();
});
it("extracts numeric Jamendo IDs", () => {
  expect(jamendoId("https://www.jamendo.com/track/123/example")).toBe("123");
  for (const id of ["-1", "0", "12?token=1", "12/not-an-id"])
    expect(() => jamendoId(id)).toThrow();
});
