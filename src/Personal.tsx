import { useEffect, useState, useRef } from "react";
import { ChevronRight, Play, ArrowLeft, Search, Link2 } from "lucide-react";
import { clock, type Track } from "./player";
import {
  fetchLibrary,
  changeLink,
  persistentUrl,
  fromLink,
  type Recording,
  type Collection,
  type Link,
} from "./remote";
import { inspectCandidate, searchAudius, type Candidate } from "./audius";

import External from "./External";
type Start = (queue: Track[], position: number) => void;
export default function Personal({
  owner,
  widget,
  open,
  start,
}: {
  owner: string;
  widget: string;
  open: (url: string) => void;
  start: Start;
}) {
  const [library, setLibrary] = useState<Collection>();
  const [error, setError] = useState(false);
  const [revision, reload] = useState(0);
  const [query, setQuery] = useState("");
  const [list, setList] = useState("");
  const [selected, select] = useState<Recording>();
  const scroll = useRef(0);
  const [filter, setFilter] = useState("");
  useEffect(() => {
    let active = true;
    setError(false);
    fetchLibrary(owner)
      .then((data) => {
        if (active) setLibrary(data);
      })
      .catch(() => {
        if (active) setError(true);
      });
    return () => {
      active = false;
    };
  }, [owner, revision]);
  if (error)
    return (
      <>
        <p role="alert">
          Не удалось загрузить медиатеку. Проверьте подключение и вход.
        </p>
        <button className="add" onClick={() => reload((v) => v + 1)}>
          Повторить
        </button>
      </>
    );
  if (!library) return <p role="status">Загружаем плейлисты…</p>;
  const byId = new Map(library.tracks.map((t) => [t.id, t]));
  const ready = new Map(
    library.sources
      .filter((l) => l.provider === "direct" || l.provider === "audius")
      .map((l) => [l.track_id, l]),
  );
  for (const l of library.sources)
    if (l.provider === "direct") ready.set(l.track_id, l);
  const matches = (
    list
      ? library.positions
          .filter((p) => p.playlist_id === list)
          .map((p) => byId.get(p.track_id)!)
      : library.tracks
  ).filter(
    (t) =>
      t &&
      [t.title, ...t.artists, t.album, t.isrc]
        .join(" ")
        .toLowerCase()
        .includes(query.trim().toLowerCase()),
  );
  const candidates = matches.filter(
    (t) => t.audius_candidate && !ready.has(t.id),
  );
  const playable = matches.filter((t) => ready.has(t.id));
  const external = new Set(
    library.sources
      .filter((l) => l.provider === "soundcloud" || l.provider === "jamendo")
      .map((l) => l.track_id),
  );
  const rows =
    filter === "external"
      ? matches.filter((t) => external.has(t.id))
      : filter === "ready"
        ? playable
        : filter === "candidates"
          ? candidates
          : matches;
  function listen(t: Recording) {
    start(
      playable.map((item) => fromLink(item, ready.get(item.id)!)),
      playable.indexOf(t),
    );
  }
  if (selected)
    return (
      <Sources
        key={selected.id}
        widget={widget}
        open={open}
        song={selected}
        back={() => {
          open("");
          select(undefined);
          requestAnimationFrame(() => window.scrollTo(0, scroll.current));
        }}
        links={library.sources.filter((l) => l.track_id === selected.id)}
        play={(track) => start([track], 0)}
        save={async (link, action) => {
          await changeLink(owner, link, action);
          setLibrary(
            (data) =>
              data && {
                ...data,
                sources: [
                  ...data.sources.filter(
                    (l) =>
                      l.track_id !== link.track_id ||
                      l.provider !== link.provider,
                  ),
                  ...(action === "remove" ? [] : [link]),
                ],
              },
          );
        }}
      />
    );
  return (
    <section className="library personal">
      <div className="row">
        <h2>Моя музыка</h2>
        <small>{library.tracks.length} треков</small>
      </div>
      <div className="load playlists">
        <button aria-pressed={!list} onClick={() => setList("")}>
          Все
        </button>
        {library.lists.map((p) => (
          <button
            key={p.id}
            aria-pressed={p.id === list}
            onClick={() => setList(p.id)}
          >
            {p.name === "Liked_Songs" ? "Избранное" : p.name}{" "}
            <small>
              {library.positions.filter((m) => m.playlist_id === p.id).length}
            </small>
          </button>
        ))}
      </div>
      <input
        type="search"
        aria-label="Поиск в моих треках"
        placeholder="Трек, исполнитель, альбом, ISRC"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
      />
      <div className="row">
        <div className="filters">
          <select
            aria-label="Источник"
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
          >
            <option value="">Все записи · {matches.length}</option>
            <option value="candidates">Кандидаты · {candidates.length}</option>
            <option value="external">
              Внешние · {matches.filter((t) => external.has(t.id)).length}
            </option>
            <option value="ready">Для очереди · {playable.length}</option>
          </select>
        </div>
        {filter !== "external" &&
          filter !== "candidates" &&
          playable.length > 0 && (
            <button className="add" onClick={() => listen(playable[0])}>
              <Play size={16} />
              Слушать
            </button>
          )}
      </div>
      <p>
        Откройте трек для поиска и привязки источника. В очередь попадают только
        привязанные записи.
      </p>
      <div className="list">
        {rows.map((t, i) => (
          <div className="song" key={t.id + i}>
            {ready.has(t.id) && (
              <button
                aria-label={"Слушать " + t.title}
                onClick={() => listen(t)}
              >
                <Play size={18} />
              </button>
            )}
            <button
              className="track"
              onClick={() => {
                scroll.current = window.scrollY;
                select(t);
                window.scrollTo(0, 0);
              }}
            >
              <span
                className="disc"
                style={{ backgroundPosition: (i % 3) * 50 + "% center" }}
              >
                <Play size={14} />
              </span>
              <div>
                <b>{t.title}</b>
                <p>{t.artists.join(", ")}</p>
                {external.has(t.id) && <small>Внешняя ссылка </small>}
                {t.audius_candidate && !ready.has(t.id) && (
                  <small>Проверить Audius</small>
                )}
              </div>
              <small>{clock(t.duration_ms / 1000)}</small>
              <ChevronRight size={16} />
            </button>
          </div>
        ))}
      </div>
      {!rows.length && <p>Нет подходящих записей</p>}
    </section>
  );
}

function Sources({
  widget,
  open,
  song,
  links,
  back,
  play,
  save,
}: {
  song: Recording;
  widget: string;
  open: (url: string) => void;
  links: Link[];
  back: () => void;
  play: (track: Track) => void;
  save: (link: Link, action: "add" | "replace" | "remove") => Promise<void>;
}) {
  const [results, setResults] = useState<Candidate[]>();
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [url, setUrl] = useState("");
  useEffect(() => {
    const id = song.audius_candidate;
    if (!id) return;
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 12000);
    let active = true;
    setBusy(true);
    setNotice("Проверяем кандидата Audius…");
    inspectCandidate(song, id, controller.signal)
      .then((result) => {
        if (active) {
          setResults([result]);
          setNotice("Проверьте версию и исполнителя перед привязкой.");
        }
      })
      .catch(() => {
        if (active) setNotice("Кандидат недоступен. Можно повторить поиск.");
      })
      .finally(() => {
        clearTimeout(timeout);
        if (active) setBusy(false);
      });
    return () => {
      active = false;
      clearTimeout(timeout);
      controller.abort();
    };
  }, [song]);
  const query = encodeURIComponent(song.artists[0] + " " + song.title);
  async function store(link: Link, remove = false) {
    setBusy(true);
    setNotice("");
    try {
      await save(
        link,
        remove
          ? "remove"
          : links.some((l) => l.provider === link.provider)
            ? "replace"
            : "add",
      );
      setNotice(remove ? "Привязка снята" : "Источник сохранён в медиатеке");
      setUrl("");
    } catch {
      setNotice(
        "Источник не сохранён. Проверьте соединение и обновите страницу.",
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="library sources">
      <button className="add" onClick={back}>
        <ArrowLeft size={16} />К списку
      </button>
      <h2>{song.title}</h2>
      <p>
        {song.artists.join(", ")} · {song.album} ·{" "}
        {clock(song.duration_ms / 1000)}
      </p>
      <div className="load">
        {song.spotify_id && (
          <a
            href={
              "https://open.spotify.com/track/" +
              encodeURIComponent(song.spotify_id)
            }
            target="_blank"
            rel="noreferrer"
          >
            Открыть в Spotify ↗
          </a>
        )}
        <a
          href={"https://music.youtube.com/search?q=" + query}
          target="_blank"
          rel="noreferrer"
        >
          YouTube Music ↗
        </a>
      </div>
      <p>
        Внешние сервисы открываются отдельно. Доступ зависит от вашего аккаунта
        и региона.
      </p>
      {links
        .filter((l) => l.provider === "direct" || l.provider === "audius")
        .map((l) => (
          <div key={l.provider} className="row bound">
            <button onClick={() => play(fromLink(song, l))}>
              <Play size={16} />
              {l.provider === "audius"
                ? "Audius"
                : new URL(l.external_id).hostname}
            </button>
            <button disabled={busy} onClick={() => store(l, true)}>
              Отвязать
            </button>
          </div>
        ))}
      {links.some((l) => l.provider === "direct") &&
        links.some((l) => l.provider === "audius") && (
          <p>В очереди приоритет у прямой ссылки.</p>
        )}
      <p role="status">{notice}</p>
      <button
        className="add"
        disabled={busy}
        onClick={async () => {
          setBusy(true);
          setNotice("Ищем в Audius…");
          setResults(undefined);
          try {
            const items = await searchAudius(song);
            setResults(items);
            setNotice(
              items.length
                ? "Сравните версию, автора и длительность перед привязкой."
                : "Ничего не найдено в Audius.",
            );
          } catch {
            setNotice("Поиск Audius недоступен. Попробуйте позже.");
          } finally {
            setBusy(false);
          }
        }}
      >
        <Search size={16} />
        Искать в Audius
      </button>
      <p>
        Поиск передаёт Audius название и первого исполнителя. Подтверждайте
        только разрешённые записи. «Проверить звук» заменяет очередь одной
        записью без сохранения.
      </p>
      {results?.map((t) => {
        const link: Link = {
          track_id: song.id,
          provider: "audius",
          external_id: t.id,
        };
        return (
          <div key={t.id} className="result">
            <b>{t.title}</b>
            <p>
              {t.artist}
              {t.verified ? " ✓" : ""} · {clock(t.seconds)} ·{" "}
              {t.plausible ? "Вероятное совпадение" : "Нужна проверка"}
            </p>
            <div className="load">
              {t.page && (
                <a target="_blank" rel="noreferrer" href={t.page}>
                  На Audius ↗
                </a>
              )}
              {t.streamable ? (
                <>
                  <button
                    className="add"
                    disabled={busy}
                    onClick={() =>
                      play({
                        ...fromLink(song, link),
                        title: t.title,
                        artist: t.artist + " · Audius",
                      })
                    }
                  >
                    <Play size={16} />
                    Проверить звук
                  </button>
                  <button
                    disabled={busy}
                    className="add"
                    onClick={() => store(link)}
                  >
                    {links.some((l) => l.provider === "audius")
                      ? "Заменить Audius"
                      : "Привязать Audius"}
                  </button>
                </>
              ) : (
                <small>Открытый поток не подтверждён</small>
              )}
            </div>
          </div>
        );
      })}
      <External
        song={song}
        links={links.filter(
          (l) => l.provider === "soundcloud" || l.provider === "jamendo",
        )}
        busy={busy}
        store={store}
        widget={widget}
        open={open}
      />
      <form
        onSubmit={(e) => {
          e.preventDefault();
          try {
            void store({
              track_id: song.id,
              provider: "direct",
              external_id: persistentUrl(url),
            });
          } catch {
            setNotice(
              "Нужна прямая HTTPS-ссылка без пароля, параметров и фрагмента.",
            );
          }
        }}
      >
        <label htmlFor="source">Постоянная ссылка на аудио</label>
        <input
          id="source"
          type="url"
          required
          placeholder="https://…"
          value={url}
          onChange={(e) => setUrl(e.target.value)}
        />
        <p>
          Только разрешённая ссылка без секретов или срока действия. Адрес
          сохранится в вашем аккаунте.
        </p>
        <button disabled={busy}>
          <Link2 size={16} />
          {links.some((l) => l.provider === "direct")
            ? "Заменить ссылку"
            : "Привязать ссылку"}
        </button>
      </form>
    </section>
  );
}
