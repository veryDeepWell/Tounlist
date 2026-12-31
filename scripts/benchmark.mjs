import fs from "node:fs/promises";
import Papa from "papaparse";
import { setTimeout as delay } from "node:timers/promises";
import { archive, local } from "./archive.mjs";
import { searchAudius } from "../src/audius.ts";
if (!process.argv.includes("--allow-audius"))
  throw Error("Confirm sharing title and first artist with --allow-audius");
const songs = await archive();
await fs.mkdir(local, { recursive: true });
const file = local + "audius.json";
const results = await fs
  .readFile(file, "utf8")
  .then(JSON.parse)
  .catch((e) => {
    if (e.code === "ENOENT") return [];
    throw e;
  });
const done = new Set(results.filter((r) => !r.error).map((r) => r.id));
let consecutive = 0;
for (const song of songs) {
  if (done.has(song.spotify_id)) continue;
  const start = Date.now();
  let error = "",
    items = [];
  try {
    items = await searchAudius(song);
    consecutive = 0;
  } catch (e) {
    error = e.message;
    consecutive++;
  }
  const best = items.find((t) => t.plausible && t.streamable) ?? items[0];
  const entry = {
    id: song.spotify_id,
    playlist: song.list_name,
    artist: song.artists[0],
    title: song.title,
    count: items.length,
    likely: items.some((t) => t.plausible),
    listed: items.some((t) => t.plausible && t.streamable),
    candidate: best?.id ?? "",
    isrc: !!best?.isrc,
    ms: Date.now() - start,
    error,
  };
  const idx = results.findIndex((r) => r.id === entry.id);
  if (idx < 0) results.push(entry);
  else results[idx] = entry;
  await fs.writeFile(file, JSON.stringify(results, null, 2));
  if (results.length % 25 === 0) console.log(results.length, "checked");
  if (consecutive >= 4 || error === "HTTP 429") break;
  await delay(Math.max(100, 650 - (Date.now() - start)));
}
const summary = {
  checked: results.length,
  any: results.filter((r) => r.count).length,
  likely: results.filter((r) => r.likely).length,
  listed: results.filter((r) => r.listed).length,
  isrc: results.filter((r) => r.isrc).length,
  errors: results.filter((r) => r.error).length,
  averageMs: Math.round(results.reduce((n, r) => n + r.ms, 0) / results.length),
};
console.log(summary);
await fs.writeFile(
  local + "audius.csv",
  "\ufeff" + Papa.unparse(results, { escapeFormulae: true }),
);
await fs.writeFile(
  local + "audius.md",
  [
    "# Audius · проверка метаданных",
    "",
    ...Object.entries(summary).map(([k, v]) => "- " + k + " — " + v),
    "",
    "Совпадение ID ISRC или названия и имени автора при расхождении до 5 с. Доступность отмечена по полям API. Полнота, права и фоновое воспроизведение не подтверждены.",
    "",
    "## Кандидаты",
    ...results
      .filter((r) => r.likely)
      .map(
        (r) =>
          "- " +
          r.artist +
          " — " +
          r.title +
          " · " +
          r.candidate +
          " · " +
          (r.listed ? "открыт по API" : "проверить доступ"),
      ),
  ].join("\n"),
);
