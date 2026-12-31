import fs from "node:fs/promises";
import { setTimeout as delay } from "node:timers/promises";
import { archive, local } from "./archive.mjs";
if (!process.argv.includes("--share-metadata"))
  throw Error(
    "Requires permission to share Spotify IDs, ISRC, artist and title",
  );
const songs = await archive();
const norm = (s) =>
  s
    ?.normalize("NFKC")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, "");
async function run(service) {
  const file = local + service + "-catalog.json";
  const cache = await fs
    .readFile(file, "utf8")
    .then(JSON.parse)
    .catch((e) => {
      if (e.code === "ENOENT") return {};
      throw e;
    });
  let errors = 0,
    last = 0;
  async function get(url) {
    await delay(Math.max(0, last + 525 - Date.now()));
    last = Date.now();
    const r = await fetch(url, { signal: AbortSignal.timeout(12000) });
    if (r.status === 404) return {};
    if (!r.ok) throw Error(String(r.status));
    const result = await r.json();
    if (result.error && result.error.code !== 800)
      throw Error(String(result.error.code));
    return result;
  }
  for (const s of songs) {
    if (cache[s.spotify_id]) continue;
    try {
      let entry = {};
      if (service === "spotify") {
        const d = await get(
          "https://open.spotify.com/oembed?url=https://open.spotify.com/track/" +
            s.spotify_id,
        );
        if (d.thumbnail_url) entry = { cover: d.thumbnail_url };
      } else {
        let d = s.isrc
          ? await get(
              "https://api.deezer.com/track/isrc:" + encodeURIComponent(s.isrc),
            )
          : {};
        const exact = (t) =>
          t.id &&
          t.isrc &&
          s.isrc &&
          norm(t.isrc) === norm(s.isrc) &&
          Math.abs(t.duration - s.duration_ms / 1000) <= 5;
        if (!exact(d)) {
          const result = await get(
            "https://api.deezer.com/search?limit=8&q=" +
              encodeURIComponent(s.artists[0] + " " + s.title),
          );
          const hit = result.data?.find(
            (t) =>
              norm(t.title) === norm(s.title) &&
              s.artists.some((a) => norm(t.artist?.name) === norm(a)) &&
              Math.abs(t.duration - s.duration_ms / 1000) <= 5,
          );
          if (hit) d = await get("https://api.deezer.com/track/" + hit.id);
        }
        if (exact(d))
          entry = {
            id: String(d.id),
            cover: d.album?.cover_big,
            readable: d.readable,
          };
      }
      cache[s.spotify_id] = entry;
      errors = 0;
      await fs.writeFile(file, JSON.stringify(cache));
      if (Object.keys(cache).length % 50 === 0)
        console.log(service, Object.keys(cache).length);
    } catch (e) {
      console.log(service, e.message);
      if (++errors >= 4 || ["429", "4", "403"].includes(e.message)) break;
    }
  }
  console.log(
    service,
    Object.keys(cache).length,
    Object.values(cache).filter((x) => x.cover).length,
  );
}
await Promise.all(["spotify", "deezer"].map(run));
