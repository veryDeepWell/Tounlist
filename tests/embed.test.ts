import { expect, it } from "vitest";
import { endDetector } from "../src/embed";
const uri = "spotify:track:example";
const playing = {
  playingURI: uri,
  isPaused: false,
  isBuffering: false,
  duration: 190000,
  position: 10000,
};
const ended = { ...playing, isPaused: true, position: 190000 };
it("requires playback, ignores pauses and advances at most once", () => {
  const end = endDetector(uri, 190000);
  expect(end(ended)).toBe(false);
  expect(end(playing)).toBe(false);
  expect(end({ ...playing, isPaused: true })).toBe(false);
  expect(end({ ...ended, isBuffering: true })).toBe(false);
  expect(end({ ...ended, playingURI: "another" })).toBe(false);
  expect(end(ended)).toBe(true);
  expect(end(ended)).toBe(false);
});
it("does not interpret a preview as a complete recording", () => {
  const end = endDetector(uri, 190000);
  expect(end({ ...playing, duration: 30000 })).toBe(false);
  expect(end({ ...ended, duration: 30000, position: 30000 })).toBe(false);
});
