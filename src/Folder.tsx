import { useRef, useState } from "react";
import { FolderOpen } from "lucide-react";
import type { Recording } from "./remote";
import { scanFiles } from "./catalog";

export default function Folder({
  tracks,
  files,
  change,
}: {
  tracks: Recording[];
  files: Map<string, File>;
  change: (map: Map<string, File>) => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [progress, setProgress] = useState("");
  const [note, setNote] = useState("");
  async function read(selected: File[]) {
    const audio = selected.filter((f) => /\.m4a$/i.test(f.name));
    if (!audio.length) {
      setNote("В папке нет M4A");
      return;
    }
    setProgress("Читаем теги…");
    try {
      const { sources } = await scanFiles(audio, (n) =>
        setProgress(n + " / " + audio.length),
      );
      const found = new Map<string, File>();
      let uncertain = 0;
      for (const track of tracks) {
        const matches = track.spotify_id
          ? sources.get(track.spotify_id)
          : undefined;
        if (!matches?.length) continue;
        if (
          matches.length !== 1 ||
          !matches[0].seconds ||
          !track.duration_ms ||
          Math.abs(matches[0].seconds * 1000 - track.duration_ms) > 5000
        ) {
          uncertain++;
          continue;
        }
        found.set(track.id, matches[0].file);
      }
      if (found.size) change(found);
      setNote(
        "Совпало " +
          found.size +
          " из " +
          audio.length +
          (uncertain ? " · Проверить отдельно " + uncertain : ""),
      );
    } catch {
      setNote("Не удалось прочитать папку. Выберите её ещё раз.");
    } finally {
      setProgress("");
    }
  }
  return (
    <div className="folderSource">
      <div className="load">
        <button
          className="add"
          disabled={!!progress}
          onClick={() => input.current?.click()}
        >
          <FolderOpen size={16} />
          {progress || (files.size ? "Сменить папку" : "Подключить папку M4A")}
        </button>
        <input
          hidden
          ref={input}
          type="file"
          multiple
          {...{ webkitdirectory: "" }}
          onChange={(e) => {
            const chosen = Array.from(e.target.files ?? []);
            e.target.value = "";
            if (chosen.length) void read(chosen);
          }}
        />
        {files.size > 0 && (
          <button
            disabled={!!progress}
            onClick={() => {
              change(new Map());
              setNote("");
            }}
          >
            Отключить
          </button>
        )}
      </div>
      {note && (
        <p role="status">
          {note}
          {files.size ? " · До перезагрузки" : ""}
        </p>
      )}
    </div>
  );
}
