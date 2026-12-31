import Papa from "papaparse";
export type Song = {
  id: string;
  title: string;
  artist: string;
  album: string;
  isrc: string;
  seconds: number;
  playlist: string;
};
export type LocalSource = { file: File; seconds?: number };
export type Sources = Map<string, LocalSource[]>;
export function parsePlaylist(csv: string, name: string): Song[] {
  const result = Papa.parse<Record<string, string>>(csv, {
    header: true,
    skipEmptyLines: "greedy",
    delimiter: ",",
    transformHeader: (h) => h.trim(),
  });
  const required = [
    "Track URI",
    "Track Name",
    "Artist Name(s)",
    "Duration (ms)",
  ];
  if (
    result.errors.length ||
    !result.data.length ||
    required.some((h) => !result.meta.fields?.includes(h))
  )
    throw Error(
      "Нужен CSV Spotify с Track URI, Track Name, Artist Name(s) и Duration (ms).",
    );
  return result.data.map((row, i) => {
    const id = /^spotify:track:([a-zA-Z0-9]{22})$/.exec(
      row["Track URI"].trim(),
    )?.[1];
    const seconds = Number(row["Duration (ms)"]) / 1000;
    const title = row["Track Name"].trim(),
      artist = row["Artist Name(s)"].trim().split(";").join(", ");
    if (!id || !title || !artist || !Number.isFinite(seconds) || seconds <= 0)
      throw Error("Проверьте запись " + (i + 1) + " в CSV.");
    return {
      id,
      title,
      artist,
      seconds,
      album: row["Album Name"] ?? "",
      isrc: row.ISRC ?? "",
      playlist: name.replace(/\.csv$/i, ""),
    };
  });
}
export function localStatus(song: Song, sources: Sources) {
  const files = sources.get(song.id);
  if (!files?.length) return "Нет файла";
  if (files.length > 1) return "Несколько файлов";
  const duration = files[0].seconds;
  return duration && Math.abs(song.seconds - duration) <= 5
    ? "Доступно"
    : "Сверить длину";
}
export function sourceId(value: unknown) {
  return typeof value === "string"
    ? /^https:\/\/open\.spotify\.com\/track\/([a-zA-Z0-9]{22})(?:[?#].*)?$/.exec(
        value,
      )?.[1]
    : undefined;
}
export async function scanFiles(files: File[], progress: (n: number) => void) {
  const { parseBlob } = await import("music-metadata");
  const sources: Sources = new Map();
  let skipped = 0;
  let completed = 0;
  // Limit parallel file handles, especially for files provided by iOS.
  const pending = files.values();
  async function worker() {
    for (const file of pending) {
      try {
        const m = await parseBlob(file, { skipCovers: true });
        const tag = Object.values(m.native)
          .flat()
          .find((t) => t.id === "----:spotdl:WOAS");
        const id = sourceId(tag?.value);
        if (id)
          sources.set(id, [
            ...(sources.get(id) ?? []),
            { file, seconds: m.format.duration },
          ]);
        else skipped++;
      } catch {
        skipped++;
      }
      if (++completed % 10 === 0) progress(completed);
    }
  }
  await Promise.all([worker(), worker(), worker(), worker()]);
  return { sources, skipped };
}
