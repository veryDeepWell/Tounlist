import { it, expect } from "vitest";
import { parseSource, clock, nextIndex } from "../src/player";
it("stops at the end, even after errors", () => {
  expect(nextIndex(0, 3)).toBe(1);
  expect(nextIndex(2, 3)).toBeNull();
});
it("hides query parameters", () =>
  expect(parseSource("https://example.com/a.mp3?token=abc").title).toBe(
    "a.mp3",
  ));
it.each([
  "http://example.org",
  "javascript:alert(1)",
  "https://name:pass@example.com",
  "data:text/plain,abc",
])("rejects %s", (u) => expect(() => parseSource(u)).toThrow());
it("formats time", () => {
  expect(clock(65.9)).toBe("1:05");
  expect(clock(Infinity)).toBe("–:––");
});
