import { it, expect, vi } from "vitest";
import {
  validOpen,
  wikiTrack,
  archiveLicense,
  archiveTracks,
} from "../src/openCatalog";
const file = {
  mime: "audio/ogg",
  url: "https://upload.wikimedia.org/wikipedia/commons/1/12/Test.ogg?utm_source=wiki",
  extmetadata: {
    License: { value: "cc0" },
    LicenseShortName: { value: "CC0" },
  },
};
const page = { title: "File:Test.ogg", pageid: 100, imageinfo: [file] };
it("allows only explicitly marked audio on the Commons host", () => {
  const [hit] = wikiTrack(page);
  expect(hit.url).toBe(file.url.split("?")[0]);
  for (const change of [
    { mime: "video/ogg" },
    { extmetadata: {} },
    { url: "https://example.net/test.ogg" },
  ])
    expect(wikiTrack({ ...page, imageinfo: [{ ...file, ...change }] })).toEqual(
      [],
    );
  expect(validOpen({ ...hit, page: "javascript:alert(1)" })).toBe(false);
});
it("checks exact public domain license URLs", () => {
  expect(
    archiveLicense("https://creativecommons.org/publicdomain/mark/1.0/"),
  ).toBe("Public Domain");
  for (const s of [
    "CC0",
    "https://creativecommons.org/licenses/by/4.0/",
    "https://creativecommons.org.evil.test/publicdomain/zero/1.0/",
  ])
    expect(archiveLicense(s)).toBeNull();
});
it("keeps only public audio and rejects restricted Archive items", async () => {
  const metadata = {
    identifier: "item",
    mediatype: "audio",
    licenseurl: "https://creativecommons.org/publicdomain/zero/1.0/",
  };
  const signal = new AbortController().signal;
  const data = {
    metadata,
    files: [
      { name: "song 1.mp3" },
      { name: "private.mp3", private: true },
      { name: "../track.mp3" },
      { name: "art.png" },
    ],
  };
  const request = vi
    .fn()
    .mockResolvedValueOnce(Response.json(data))
    .mockResolvedValueOnce(
      Response.json({
        ...data,
        metadata: { ...metadata, "access-restricted-item": "true" },
      }),
    );
  vi.stubGlobal("fetch", request);
  try {
    const results = await archiveTracks("item", signal);
    expect(results).toHaveLength(1);
    expect(results[0].url).toBe(
      "https://archive.org/download/item/song%201.mp3",
    );
    expect(await archiveTracks("item", signal)).toEqual([]);
  } finally {
    vi.unstubAllGlobals();
  }
});
