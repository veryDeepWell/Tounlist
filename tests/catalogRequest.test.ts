import { afterEach, expect, it, vi } from "vitest";
import { catalogJSON, retryAt } from "../src/catalogRequest";
import { artistPages } from "../src/providers";
afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});
it("respects the Openverse retry window even when CORS hides Retry-After", async () => {
  vi.useFakeTimers();
  const store = new Map<string, string>();
  vi.stubGlobal("localStorage", {
    getItem: (k: string) => store.get(k),
    setItem: (k: string, v: string) => store.set(k, v),
  });
  const request = vi
    .fn()
    .mockResolvedValueOnce(
      Response.json(
        { detail: "Expected available in 120 seconds." },
        { status: 429 },
      ),
    )
    .mockResolvedValueOnce(Response.json({ results: [] }));
  vi.stubGlobal("fetch", request);
  const run = () =>
    catalogJSON(
      "Openverse",
      new URL("https://api.openverse.org/v1/audio/"),
      new AbortController().signal,
    );
  await expect(run()).rejects.toThrow("HTTP 429");
  expect(retryAt("Openverse")).toBe(Date.now() + 120000);
  expect(retryAt("VocaDB")).toBe(0);
  await expect(run()).rejects.toThrow("HTTP 429");
  expect(request).toHaveBeenCalledTimes(1);
  vi.advanceTimersByTime(120001);
  await expect(run()).resolves.toEqual({ results: [] });
});
it("limits artist links to track pages and removes duplicates", () => {
  expect(
    artistPages([
      "http://piapro.jp/t/Test",
      "https://piapro.jp/t/Test",
      "https://test.bandcamp.com/track/test",
      "https://test.bandcamp.com.invalid/track/test",
      "https://piapro.jp/t/test?secret=true",
    ]),
  ).toEqual([
    "https://piapro.jp/t/Test",
    "https://test.bandcamp.com/track/test",
  ]);
});
