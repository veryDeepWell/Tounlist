import { it, expect } from "vitest";
import { parseHear } from "../src/hearthis";
import { originalAudio } from "../src/providers";
const song = {
  title: "Demo",
  artists: ["Artist"],
  duration_ms: 98000,
  isrc: null,
};
const hit = {
  id: "123",
  title: "Demo",
  user: { username: "test" },
  duration: "98",
  private: "0",
  fan_exclusive_play: 0,
  is_live: false,
};
it("keeps public tracks ordered by duration and excludes gated or live audio", () => {
  expect(
    parseHear(
      [
        { ...hit, id: 124, duration: 150 },
        hit,
        { ...hit, private: 1 },
        { ...hit, is_live: true },
        { ...hit, fan_exclusive_play: "1" },
        { ...hit, id: "../" },
      ],
      song,
    ).map((h) => h.id),
  ).toEqual(["123", "124"]);
});
it("distinguishes hearthis throttling from an empty search", () => {
  expect(parseHear({ message: "No results found" }, song)).toEqual([]);
  expect(() => parseHear({ message: "limit reached" }, song)).toThrow(
    "HTTP 429",
  );
});
it("normalizes only SoundCloud track links", () => {
  expect(originalAudio("http://soundcloud.com/user/song")).toBe(
    "https://soundcloud.com/user/song",
  );
  expect(
    originalAudio("https://soundcloud.com.example.org/user/song"),
  ).toBeUndefined();
});
