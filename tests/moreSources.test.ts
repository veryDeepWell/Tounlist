import { expect, it } from "vitest";
import { videoId, extraPlayer, parseOpen } from "../src/moreSources";
it("accepts track links without forwarding playlists or tracking fields", () => {
  for (const url of [
    "https://music.youtube.com/watch?v=Abcdef_1234&list=xyz",
    "https://youtu.be/Abcdef_1234?si=discard",
  ])
    expect(videoId(url)).toBe("Abcdef_1234");
  for (const url of [
    "https://youtube.com.example.org/watch?v=Abcdef_1234",
    "https://youtube.com/playlist?list=abc",
    "http://youtu.be/Abcdef_1234",
  ])
    expect(videoId(url)).toBeUndefined();
  expect(extraPlayer("archive:../fake")).toBeUndefined();
  expect(extraPlayer("youtube:Abcdef_1234")?.src).toBe(
    "https://www.youtube.com/embed/Abcdef_1234",
  );
});
it("keeps Openverse previews separate from direct links", () => {
  const row = {
    id: "test",
    title: "Test",
    license: "cc0",
    url: "https://cdn.freesound.org/previews/test.mp3",
    foreign_landing_url: "https://freesound.org/people/demo/",
  };
  expect(parseOpen(row)[0].preview).toBe(true);
  expect(parseOpen(row)[0].direct).toBeUndefined();
  expect(parseOpen({ ...row, license: "by" })).toEqual([]);
  expect(
    parseOpen({ ...row, foreign_landing_url: "javascript:alert(1)" }),
  ).toEqual([]);
  expect(
    parseOpen({
      ...row,
      url: "https://upload.wikimedia.org/wikipedia/commons/a/a2/Test.ogg",
      foreign_landing_url:
        "https://commons.wikimedia.org/w/index.php?curid=123",
    })[0].direct?.license,
  ).toBe("CC0");
});
