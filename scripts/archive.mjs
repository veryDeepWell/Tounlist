import fs from "node:fs/promises";
import Papa from "papaparse";
import { fileURLToPath } from "node:url";

export const local = fileURLToPath(new URL("../private/", import.meta.url));
export async function archive() {
  const rows = [];
  for (const name of ["Liked_Songs", "B_TIER", "C_TIER"]) {
    const csv = await fs.readFile(
      new URL("../../Archive/" + name + ".csv", import.meta.url),
      "utf8",
    );
    const result = Papa.parse(csv, {
      header: true,
      delimiter: ",",
      skipEmptyLines: "greedy",
    });
    if (result.errors.length || !result.data.length)
      throw Error("Invalid export " + name);
    for (const [index, row] of result.data.entries()) {
      const id = /^spotify:track:([a-zA-Z0-9]{22})$/.exec(
        row["Track URI"],
      )?.[1];
      const artists = row["Artist Name(s)"]
        ?.split(";")
        .map((s) => s.trim())
        .filter(Boolean);
      const duration = Number(row["Duration (ms)"]);
      if (
        !id ||
        !artists?.length ||
        !row["Track Name"] ||
        !Number.isInteger(duration) ||
        duration < 1 ||
        !Number.isFinite(Date.parse(row["Added At"]))
      )
        throw Error(name + " row " + (index + 2));
      const features = {};
      for (const key of [
        "Danceability",
        "Energy",
        "Key",
        "Loudness",
        "Mode",
        "Speechiness",
        "Acousticness",
        "Instrumentalness",
        "Liveness",
        "Valence",
        "Tempo",
        "Time Signature",
      ]) {
        if (row[key] && Number.isFinite(Number(row[key])))
          features[key.toLowerCase().replaceAll(" ", "_")] = Number(row[key]);
      }
      rows.push({
        spotify_id: id,
        artists,
        title: row["Track Name"],
        album: row["Album Name"] ?? "",
        duration_ms: duration,
        isrc: row.ISRC || null,
        release_date: row["Release Date"] || null,
        genres: row.Genres?.split(";").filter(Boolean) ?? [],
        explicit: row.Explicit === "true",
        label: row["Record Label"] || null,
        audio_features: features,
        added_at: row["Added At"],
        list_name: name,
        ordinal: index + 1,
      });
    }
  }
  return rows;
}
