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
it("advances at the actual end of a shorter preview", () => {
  const end = endDetector(uri, 190000);
  expect(end({ ...playing, duration: 30000 })).toBe(false);
  expect(end({ ...ended, duration: 30000, position: 30000 })).toBe(true);
});
it("remembers a preview duration when the final event clears it", () => {
  const end = endDetector(uri, 190000);
  expect(end({ ...playing, duration: 30000, position: 29500 })).toBe(false);
  expect(end({ ...ended, duration: 0, position: 0 })).toBe(true);
});
it("accepts a reset near the end but not a pause halfway through", () => {
  const end = endDetector(uri, 0);
  expect(end(playing)).toBe(false);
  expect(end({ ...ended, position: 0 })).toBe(false);
  expect(end({ ...playing, position: 189100 })).toBe(false);
  expect(end({ ...ended, position: 0, playingURI: undefined })).toBe(true);
});
it("accepts a final unpaused tick and ignores stale events", () => {
  const end = endDetector(uri, 190000);
  expect(end({ ...ended, playingURI: "spotify:track:old" })).toBe(false);
  expect(end(playing)).toBe(false);
  expect(end({ ...ended, isPaused: false })).toBe(true);
  expect(end(ended)).toBe(false);
});
