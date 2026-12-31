import { useState, useRef } from "react";
import { FileMusic, Files, Play, FolderOpen } from "lucide-react";
import {
  localStatus,
  parsePlaylist,
  scanFiles,
  type Song,
  type Sources,
} from "./catalog";
import { clock, type Track } from "./player";

export default function Library({
  start,
}: {
  start: (tracks: Track[], i: number) => void;
}) {
  const [songs, setSongs] = useState<Song[]>([]);
  const [sources, setSources] = useState<Sources>(new Map());
  const [skipped, setSkipped] = useState(0);
  const [progress, setProgress] = useState("");
  const [error, setError] = useState("");
  const [playlist, setPlaylist] = useState("");
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState("");
  const [sort, setSort] = useState("");
  const csv = useRef<HTMLInputElement>(null),
    audio = useRef<HTMLInputElement>(null),
    folder = useRef<HTMLInputElement>(null);
  async function load(list: FileList | null, kind: "csv" | "audio" | "folder") {
    const files = Array.from(list ?? []);
    if (!files.length) return;
    setError("");
    setProgress("Чтение файлов…");
    try {
      const csvFiles = files.filter((f) => /\.csv$/i.test(f.name));
      const m4aFiles = files.filter((f) => /\.m4a$/i.test(f.name));
      if (kind !== "audio" && !csvFiles.length)
        throw Error("Выберите плейлисты CSV или папку с ними.");
      if (kind !== "csv" && !m4aFiles.length)
        throw Error("Не найдены файлы M4A.");
      if (kind !== "audio") {
        const next: Song[] = [];
        for (const file of csvFiles) {
          if (file.size > 10 * 1024 * 1024) throw Error("CSV больше 10 МБ.");
          next.push(...parsePlaylist(await file.text(), file.name));
        }
        setPlaylist("");
        setSearch("");
        setFilter("");
        setSongs(next);
      }
      if (kind !== "csv") {
        const result = await scanFiles(m4aFiles, (n) =>
          setProgress("Проверено " + n + " из " + m4aFiles.length),
        );
        setSources(result.sources);
        setSkipped(result.skipped);
      }
    } catch (e) {
      setError(
        e instanceof Error && !(e instanceof DOMException)
          ? e.message
          : "Не удалось прочитать файлы. Повторите выбор.",
      );
    } finally {
      setProgress("");
    }
  }
  const rows = songs.filter(
    (s) =>
      (!playlist || s.playlist === playlist) &&
      (!filter || localStatus(s, sources) === filter) &&
      [s.title, s.artist, s.album, s.isrc]
        .join(" ")
        .toLowerCase()
        .includes(search.trim().toLowerCase()),
  );
  if (sort === "title" || sort === "artist")
    rows.sort((a, b) => a[sort].localeCompare(b[sort]));
  const playable = rows.filter((s) => localStatus(s, sources) === "Доступно");
  function listen(song: Song) {
    const pool = playable.includes(song) ? playable : [song];
    start(
      pool.map((s) => ({
        title: s.title,
        artist: s.artist,
        album: s.album,
        localFile: sources.get(s.id)![0].file,
        url: URL.createObjectURL(sources.get(s.id)![0].file),
      })),
      pool.indexOf(song),
    );
  }
  return (
    <section className="library">
      <h2>Локальная медиатека</h2>
      <p>
        Выберите плейлисты Spotify и файлы M4A с тегами spotDL. Данные остаются
        на устройстве до перезагрузки. Новый выбор заменяет предыдущий набор
        того же типа.
      </p>
      <div className="load">
        {"webkitdirectory" in HTMLInputElement.prototype && (
          <>
            <button
              className="add"
              disabled={!!progress}
              onClick={() => folder.current?.click()}
            >
              <FolderOpen size={16} />
              Папка с CSV и M4A
            </button>
            <input
              type="file"
              hidden
              ref={folder}
              multiple
              {...{ webkitdirectory: "" }}
              onChange={(e) => {
                void load(e.target.files, "folder");
                e.target.value = "";
              }}
            />
          </>
        )}
        <button
          className="add"
          disabled={!!progress}
          onClick={() => csv.current?.click()}
        >
          <Files size={16} />
          Плейлисты CSV
        </button>
        <input
          hidden
          ref={csv}
          type="file"
          multiple
          accept=".csv"
          onChange={(e) => {
            void load(e.target.files, "csv");
            e.target.value = "";
          }}
        />
        <button
          className="add"
          disabled={!!progress}
          onClick={() => audio.current?.click()}
        >
          <FileMusic size={16} />
          Файлы M4A
        </button>
        <input
          hidden
          ref={audio}
          type="file"
          multiple
          accept=".m4a"
          onChange={(e) => {
            void load(e.target.files, "audio");
            e.target.value = "";
          }}
        />
      </div>
      <p role="status">
        {progress ||
          "Строк CSV · " + songs.length + " / ID в M4A · " + sources.size}
      </p>
      {error && <p role="alert">{error}</p>}
      {skipped > 0 && <p>Без читаемого тега spotDL · {skipped}</p>}
      {songs.length > 0 && (
        <>
          <input
            type="search"
            aria-label="Поиск по медиатеке"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Название, исполнитель, альбом, ISRC"
          />
          <div className="filters">
            <select
              aria-label="Плейлист"
              value={playlist}
              onChange={(e) => setPlaylist(e.target.value)}
            >
              <option value="">Все плейлисты</option>
              {[...new Set(songs.map((s) => s.playlist))].map((p) => (
                <option key={p}>{p}</option>
              ))}
            </select>
            <select
              aria-label="Статус"
              value={filter}
              onChange={(e) => setFilter(e.target.value)}
            >
              <option value="">Все статусы</option>
              {[
                "Доступно",
                "Нет файла",
                "Сверить длину",
                "Несколько файлов",
              ].map((f) => (
                <option key={f}>{f}</option>
              ))}
            </select>
            <select
              aria-label="Сортировка"
              value={sort}
              onChange={(e) => setSort(e.target.value)}
            >
              <option value="">Как в CSV</option>
              <option value="title">Название</option>
              <option value="artist">Исполнитель</option>
            </select>
          </div>
          <p>
            Найдено · {rows.length} / В очередь · {playable.length}
          </p>
          <p>
            Нажмите на запись, чтобы заменить очередь результатами поиска и
            начать с неё. При расхождении больше 5 с или неизвестной длине
            запись можно прослушать отдельно.
          </p>
          <div className="list">
            {rows.map((s, i) => {
              const status = localStatus(s, sources);
              return (
                <button
                  key={i}
                  className="track"
                  disabled={!!progress || sources.get(s.id)?.length !== 1}
                  onClick={() => listen(s)}
                >
                  <div>
                    <b>{s.title}</b>
                    <p>
                      {s.artist} · {s.album}
                    </p>
                    <small>
                      {s.playlist} · {status}
                    </small>
                  </div>
                  <small>{clock(s.seconds)}</small>
                  {sources.get(s.id)?.length === 1 && <Play size={16} />}
                </button>
              );
            })}
          </div>
        </>
      )}
    </section>
  );
}
