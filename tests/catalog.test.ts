import { it, expect } from "vitest";
import {
  localStatus,
  parsePlaylist,
  sourceId,
  type Sources,
} from "../src/catalog";
import { seekAction } from "../src/player";
const id = "A".repeat(22);
const header = "Track URI,Track Name,Artist Name(s),Duration (ms),ISRC";
const line = "spotify:track:" + id + ',"Song, live",A;B,80000,TEST';
const song = parsePlaylist(header + "\n" + line, "Test.csv")[0];
it("keeps duplicates, playlist order, version and quoted fields", () => {
  const rows = parsePlaylist(
    "\ufeff" + header + "\r\n" + line + "\r\n" + line,
    "Test.csv",
  );
  expect(rows).toEqual([song, song]);
  expect(song).toMatchObject({
    title: "Song, live",
    artist: "A, B",
    playlist: "Test",
    seconds: 80,
  });
});
it("rejects broken exports", () => {
  for (const csv of [
    "",
    header,
    header + "\n" + line.replace("80000", "NaN"),
    header + "\n" + line.replace(id, "bad"),
  ])
    expect(() => parsePlaylist(csv, "a")).toThrow();
});
it("accepts only canonical spotDL IDs", () => {
  expect(sourceId("https://open.spotify.com/track/" + id + "?si=1")).toBe(id);
  expect(sourceId("https://example.org/track/" + id)).toBeUndefined();
});
it("requires a unique match within five seconds for automatic queueing", () => {
  const sources: Sources = new Map();
  const source = { file: {} as File, seconds: 85 };
  expect(localStatus(song, sources)).toBe("Нет файла");
  sources.set(id, [source]);
  expect(localStatus(song, sources)).toBe("Доступно");
  source.seconds = 85.01;
  expect(localStatus(song, sources)).toBe("Сверить длину");
  sources.set(id, [source, source]);
  expect(localStatus(song, sources)).toBe("Несколько файлов");
});
it("only skips to a real successor when actively seeking to the end", () => {
  expect(seekAction(45.9, 45.95, false, true)).toBe("next");
  expect(seekAction(46, 45.95, true, true)).toBe(45.95);
  expect(seekAction(46, 45.95, false, false)).toBe(45.95);
  expect(seekAction(44, 45.95, false, true)).toBe(44);
  expect(seekAction(2, Infinity, false, true)).toBeNull();
  expect(seekAction(-2, 10, false, true)).toBe(0);
});
