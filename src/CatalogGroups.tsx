import {
  catalogs,
  explain,
  failure,
  retryAt,
  type Catalog,
} from "./catalogRequest";
import { artistPages, lookup } from "./providers";
import { searchHear } from "./hearthis";
import { clock } from "./player";
import type { Link } from "./remote";
import { useState, useEffect } from "react";
import type { Discovery } from "./discovery";
import { videos } from "./videoSearch";
import { ChevronDown, Play } from "lucide-react";
import { openverse, videoId } from "./moreSources";
import type { Recording } from "./remote";
import type { OpenTrack } from "./openCatalog";

export function Group({
  label,
  count,
  badge,
  children,
}: {
  label: string;
  count?: number;
  badge?: string;
  children: React.ReactNode;
}) {
  return (
    <details className="sourceGroup" name="catalog">
      <summary>
        {label}
        {badge && <small>{badge}</small>}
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
  save,
  searching,
  busy,
  store,
}: {
  song: Recording;
  data?: Discovery;
  searching: (v: boolean) => void;
  save: (data: Discovery) => void;
  busy: boolean;
  store: (link: Link) => void;
  launch: (embed: string) => void;
  renderTrack: (t: OpenTrack) => React.ReactNode;
}) {
  const [url, setUrl] = useState("");
  const id = videoId(url);

  const choices = videos(song, data);
  const [client, setClient] = useState(
    () => localStorage.getItem("jamendoClient") ?? "",
  );
  const [pending, setPending] = useState<Catalog>();
  const [done, setDone] = useState<Catalog>();
  const [warning, warn] = useState("");
  const [, tick] = useState(0);
  useEffect(() => {
    const deadlines = catalogs.map(retryAt).filter(Boolean);
    if (!deadlines.length) return;
    const timer = setTimeout(
      () => tick((n) => n + 1),
      Math.min(
        2147483647,
        Math.max(1, Math.min(...deadlines) - Date.now() + 100),
      ),
    );
    return () => clearTimeout(timer);
  });
  const q = encodeURIComponent(song.artists[0] + " " + song.title);
  const pages: Record<Catalog, string> = {
    Openverse: "https://openverse.org/search/audio?q=" + q,
    "hearthis.at": "https://hearthis.at/search/?q=" + q,
    VocaDB:
      "https://vocadb.net/Search?searchType=Song&filter=" +
      encodeURIComponent(song.title),
    Jamendo: "https://www.jamendo.com/search/tracks?q=" + q,
  };
  async function search(name: Catalog) {
    searching(true);
    setPending(name);
    setDone(undefined);
    const next: Discovery = {
      audius: [],
      archive: [],
      jamendo: [],
      partial: data?.partial ?? !data,
      ...data,
      jamEnabled: name === "Jamendo" || !!data?.jamEnabled,
      errors: data?.errors.filter((e) => e !== name) ?? [],
      issues: { ...data?.issues },
    };
    delete next.issues![name];
    const signal = AbortSignal.timeout(15000);
    try {
      if (name === "VocaDB")
        next.voca = await lookup(song.title, undefined, signal);
      else if (name === "Jamendo")
        next.jamendo = await lookup(song.title, client, signal);
      else if (name === "Openverse")
        next.openverse = await openverse(song, signal);
      else next.hear = await searchHear(song, signal);
      setDone(name);
    } catch (e) {
      next.errors.push(name);
      next.issues![name] = failure(e);
    } finally {
      searching(false);
      setPending(undefined);
    }
    save(next);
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

      {catalogs.map((name) => {
        const jam = name === "Jamendo";
        const hits = jam
          ? data?.jamendo
          : name === "VocaDB"
            ? data?.voca
            : undefined;
        const count =
          hits?.length ??
          (name === "Openverse"
            ? data?.openverse?.length
            : name === "hearthis.at"
              ? data?.hear?.length
              : undefined);
        const until = retryAt(name);
        const failed = data?.errors.includes(name);
        const badge = until
          ? "Лимит"
          : jam && !client
            ? "Нужен Client ID"
            : failed
              ? "Ошибка"
              : undefined;
        return (
          <Group
            key={name}
            label={name}
            badge={badge}
            count={count || undefined}
          >
            {jam && (
              <>
                <label>
                  Jamendo Client ID
                  <input
                    disabled={!!pending || busy}
                    value={client}
                    autoComplete="off"
                    placeholder="Client ID · без Client Secret"
                    onChange={(e) => {
                      const value = e.target.value.trim();
                      setClient(value);
                      try {
                        localStorage.setItem("jamendoClient", value);
                        warn("");
                      } catch {
                        warn("Не удалось сохранить ID в браузере");
                      }
                    }}
                  />
                </label>
                <a
                  href="https://devportal.jamendo.com/"
                  target="_blank"
                  rel="noreferrer"
                >
                  Создать приложение · Read only ↗
                </a>
                {warning && <p>{warning}</p>}
              </>
            )}
            <div className="load">
              <button
                className="add"
                disabled={busy || !!pending || !!until || (jam && !client)}
                onClick={() => search(name)}
              >
                {pending === name ? "Ищем…" : "Искать в " + name}
              </button>
              <a href={pages[name]} target="_blank" rel="noreferrer">
                Поиск на сайте ↗
              </a>
            </div>
            {until ? (
              <p role="status">
                Лимит запросов. Повторить после{" "}
                {new Date(until).toLocaleString("ru-RU")}
              </p>
            ) : failed ? (
              <p role="status">{explain(data?.issues?.[name])}</p>
            ) : !count &&
              (done === name ||
                (data && !data.partial && (!jam || data.jamEnabled))) ? (
              <p>Нет подходящих записей</p>
            ) : null}
            {hits?.map((h) => (
              <div className="result" key={h.id}>
                <a
                  href={
                    (jam
                      ? "https://www.jamendo.com/track/"
                      : "https://vocadb.net/S/") + h.id
                  }
                  target="_blank"
                  rel="noreferrer"
                >
                  {h.name} ↗
                </a>
                <p>
                  {h.artist} {h.seconds ? clock(h.seconds) : ""}
                </p>
                <div className="load">
                  {h.video && (
                    <button
                      className="add"
                      onClick={() => launch("youtube:" + h.video)}
                    >
                      Смотреть на YouTube
                    </button>
                  )}
                  {artistPages(Array.isArray(h.pages) ? h.pages : []).map(
                    (page) => (
                      <a
                        key={page}
                        target="_blank"
                        rel="noreferrer"
                        href={page}
                      >
                        {page.includes("bandcamp.com") ? "Bandcamp" : "Piapro"}{" "}
                        ↗
                      </a>
                    ),
                  )}
                  {jam && (
                    <button
                      disabled={busy}
                      onClick={() =>
                        store({
                          track_id: song.id,
                          provider: "jamendo",
                          external_id: h.id,
                        })
                      }
                    >
                      Привязать Jamendo
                    </button>
                  )}
                </div>
              </div>
            ))}
            {name === "hearthis.at" &&
              data?.hear?.map((h) => (
                <div className="result" key={h.id}>
                  <b>{h.title}</b>
                  <p>
                    {h.artist} · {clock(h.seconds)}
                  </p>
                  <button onClick={() => launch("hearthis:" + h.id)}>
                    Слушать в hearthis.at
                  </button>
                </div>
              ))}
            {name === "Openverse" &&
              data?.openverse?.map((h) =>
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
        );
      })}
    </>
  );
}
