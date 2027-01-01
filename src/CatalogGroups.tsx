import { useState, useEffect } from "react";
import type { Discovery } from "./discovery";
import { videos } from "./videoSearch";
import { ChevronDown, Play } from "lucide-react";
import { openverse, videoId, type OpenResult } from "./moreSources";
import type { Recording } from "./remote";
import type { OpenTrack } from "./openCatalog";

export function Group({
  label,
  count,
  children,
}: {
  label: string;
  count?: number;
  children: React.ReactNode;
}) {
  return (
    <details className="sourceGroup" name="catalog">
      <summary>
        {label}
        {count !== undefined && <small>{count}</small>}
        <ChevronDown size={18} />
      </summary>
      <div className="sourceBody">{children}</div>
    </details>
  );
}
export function MoreSources({
  data,
  song,
  launch,
  renderTrack,
}: {
  song: Recording;
  data?: Discovery;
  launch: (embed: string) => void;
  renderTrack: (t: OpenTrack) => React.ReactNode;
}) {
  const [url, setUrl] = useState("");
  const id = videoId(url);
  const [hits, setHits] = useState<OpenResult[]>(data?.openverse ?? []);
  const choices = videos(song, data);
  const [busy, run] = useState(false);
  const [message, tell] = useState("");
  useEffect(() => {
    setHits(data?.openverse ?? []);
    tell("");
  }, [data]);
  async function search() {
    run(true);
    tell("");
    setHits([]);
    try {
      const results = await openverse(song, AbortSignal.timeout(14000));
      setHits(results);
      if (!results.length) tell("Нет подходящих записей");
    } catch (e) {
      tell(
        e instanceof Error && e.message === "HTTP 429"
          ? "Лимит запросов. Попробуйте позже."
          : "Openverse не отвечает",
      );
    } finally {
      run(false);
    }
  }
  return (
    <>
      <Group label="YouTube Music" count={choices.length || undefined}>
        {choices.map((v) => (
          <div key={v.id} className="result">
            <b>{v.title}</b>
            <p>{v.channel}</p>
            <div className="load">
              <button className="add" onClick={() => launch("youtube:" + v.id)}>
                <Play size={16} />
                Смотреть в Tónlist
              </button>
              <a
                target="_blank"
                rel="noreferrer"
                href={"https://music.youtube.com/watch?v=" + v.id}
              >
                YouTube Music ↗
              </a>
            </div>
          </div>
        ))}
        <a
          href={
            "https://music.youtube.com/search?q=" +
            encodeURIComponent(song.artists[0] + " " + song.title)
          }
          target="_blank"
          rel="noreferrer"
        >
          Найти в YouTube Music ↗
        </a>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (id) launch("youtube:" + id);
          }}
        >
          <label>
            Ссылка YouTube или YouTube Music
            <input
              type="url"
              required
              placeholder="https://music.youtube.com/watch?v=…"
              value={url}
              onChange={(e) => setUrl(e.target.value)}
            />
          </label>
          {url && !id && <p>Нужна ссылка на один ролик.</p>}
          <button className="add" disabled={!id}>
            <Play size={16} />
            Открыть в плеере
          </button>
        </form>
      </Group>
      <Group label="Openverse" count={hits.length || undefined}>
        <button disabled={busy} className="add" onClick={search}>
          {busy ? "Ищем…" : "Искать в Openverse"}
        </button>
        <p role="status">{message}</p>
        {hits.map((h) =>
          h.direct ? (
            renderTrack(h.direct)
          ) : (
            <div className="result" key={h.page}>
              <a href={h.page} target="_blank" rel="noreferrer">
                {h.title} ↗
              </a>
              <p>
                {h.creator} · {h.preview ? "Превью" : "Страница записи"}
              </p>
            </div>
          ),
        )}
      </Group>
    </>
  );
}
