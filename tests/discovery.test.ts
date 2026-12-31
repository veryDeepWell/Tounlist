import { it, expect } from "vitest";
import { durationMs, spotifyID } from "../src/discovery";
it("accepts only canonical Spotify tracks and removes query parameters", () => {
  const id = "x".repeat(22);
  expect(
    spotifyID("https://open.spotify.com/intl-de/track/" + id + "?si=discard"),
  ).toBe(id);
  for (const u of [
    "https://open.spotify.com.evil.example/track/",
    "https://open.spotify.com/album/",
    "http://open.spotify.com/track/",
    "https://user@open.spotify.com/track/",
  ])
    expect(() => spotifyID(u + id)).toThrow();
});
it("handles optional duration and invalid clock text", () => {
  expect(durationMs("")).toBe(0);
  expect(durationMs("3:12")).toBe(192000);
  for (const s of ["0:00", "1:70", "1.5", "-1:12"])
    expect(() => durationMs(s)).toThrow();
});
