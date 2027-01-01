import { searchOpenAudio } from "./openAudio";
import { originalAudio } from "./providers";
import { validHear } from "./hearthis";
import type { Option } from "./ranking";
function audioChoices(opts: Option[], data?: Discovery) {
  const choices: { embed: string; label: string; detail?: string }[] =
    opts.flatMap((o) => (o.embed ? [{ embed: o.embed, label: o.label }] : []));
  for (const v of data?.voca ?? []) {
    const embed = originalAudio(v.soundcloud);
    if (embed && !choices.some((c) => c.embed === embed))
      choices.push({
        embed,
        label: "SoundCloud",
        detail: v.artist + " · " + v.name,
      });
  }
  for (const h of data?.hear ?? []) {
    const embed = "hearthis:" + h.id;
    if (validHear(h) && !choices.some((c) => c.embed === embed))
      choices.push({
        embed,
        label: "hearthis.at",
        detail: h.artist + " · " + h.title + " · " + clock(h.seconds),
      });
  }
  return choices;
}
import { catalogs, explain, retryAt, failure } from "./catalogRequest";
import { MoreSources, Group } from "./CatalogGroups";
import { extraPlayer } from "./moreSources";
import { videos } from "./videoSearch";
import Folder from "./Folder";
import type { OpenTrack } from "./openCatalog";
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
import { inspectCandidate, type Candidate } from "./audius";
import { discover, type Discovery } from "./discovery";
import AddTrack from "./AddTrack";
import Review, { reviewQueue } from "./Review";
import Scan, { useScan, likely, scanLabel } from "./Scan";

import type { Session } from "./embed";
import Artwork from "./Artwork";
import { rank, chosen } from "./ranking";
import { prefer } from "./remote";
import External from "./External";
type Start = (queue: Track[], position: number) => void;
export default function Personal({
  owner,
  previewTrack,
  request,
  handled,
  widget,
  open,
  start,
}: {
  owner: string;
  previewTrack: (track: Track) => () => void;
  request?: string;
  handled: () => void;
  widget: string;
  open: (session?: Session) => void;
  start: Start;
}) {
  const [library, setLibrary] = useState<Collection>();
  const [files, setFiles] = useState(new Map<string, File>());
  const scan = useScan(owner, library?.tracks);
  const [review, setReview] = useState<ReturnType<typeof reviewQueue>>();
  const [adding, setAdding] = useState(false);
  const pending = useRef<string>("");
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
        if (active) {
          setLibrary(data);
          if (pending.current) {
            select(data.tracks.find((t) => t.id === pending.current));
            pending.current = "";
            setAdding(false);
            window.scrollTo(0, 0);
          }
        }
      })
      .catch(() => {
        if (active) setError(true);
      });
    return () => {
      active = false;
    };
  }, [owner, revision]);
  useEffect(() => {
    if (request && library) {
      setReview(undefined);
      setAdding(false);
      if (request === "list" && !selected) {
        handled();
        return;
      }
      select(library.tracks.find((t) => t.id === request));
      handled();
      window.scrollTo(0, 0);
    }
  }, [request, library, handled]);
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
  const options = new Map(
    library.tracks.map((t) => [t.id, rank(t, library.sources)]),
  );
  const ready = new Map<string, Link | File>();
  for (const t of library.tracks) {
    const pick = chosen(t, options.get(t.id)!);
    const file = files.get(t.id);
    if (file && (!t.preferred_source || filter === "local"))
      ready.set(t.id, file);
    else if (pick?.link) ready.set(t.id, pick.link);
  }
  const scope = (
    list
      ? library.positions
          .filter((p) => p.playlist_id === list)
          .map((p) => byId.get(p.track_id)!)
      : library.tracks
  ).filter(Boolean);
  const matches = scope.filter(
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
    matches
      .filter((t) => options.get(t.id)!.some((o) => !o.link))
      .map((t) => t.id),
  );
  const found = matches.filter((t) => likely(scan.reports.get(t.id)));
  const directHits = matches.filter(
    (t) => scan.reports.get(t.id)?.openTracks?.length,
  );
  const failed = matches.filter((t) => scan.reports.get(t.id)?.errors.length);
  const youtube = matches.filter(
    (t) => videos(t, scan.reports.get(t.id)).length,
  );
  const ov = matches.filter((t) => scan.reports.get(t.id)?.openverse?.length);
  const audioHits = matches.filter(
    (t) => audioChoices([], scan.reports.get(t.id)).length,
  );
  const voca = matches.filter((t) => scan.reports.get(t.id)?.voca?.length);
  const pendingScan = matches.filter(
    (t) => !scan.reports.has(t.id) || scan.reports.get(t.id)?.partial,
  );
  const rows =
    filter === "audioHits"
      ? audioHits
      : filter === "local"
        ? matches.filter((t) => files.has(t.id))
        : filter === "youtube"
          ? youtube
          : filter === "voca"
            ? voca
            : filter === "ov"
              ? ov
              : filter === "openTracks"
                ? directHits
                : filter === "found"
                  ? found
                  : filter === "failed"
                    ? failed
                    : filter === "new"
                      ? pendingScan
                      : filter === "deezer"
                        ? matches.filter((t) => t.deezer_id)
                        : filter === "missing"
                          ? matches.filter((t) => !ready.has(t.id))
                          : filter === "external"
                            ? matches.filter((t) => external.has(t.id))
                            : filter === "ready"
                              ? playable
                              : filter === "candidates"
                                ? candidates
                                : matches;
  function queued(t: Recording, forceLocal = false): Track {
    const link = forceLocal ? files.get(t.id)! : ready.get(t.id)!;
    if (link instanceof File)
      return {
        title: t.title,
        artist: t.artists.join(", "),
        personal: true,
        recordingId: t.id,
        cover: t.cover_url,
        album: t.album,
        source: "M4A · На устройстве",
        localFile: link,
        url: URL.createObjectURL(link),
      };
    const track = fromLink(t, link);
    const alternatives = options.get(t.id)!.flatMap((o) => {
      if (!o.link || o.provider === link.provider) return [];
      return [{ source: o.label, url: fromLink(t, o.link).url }];
    });
    return { ...track, alternatives };
  }
  function listen(t: Recording, forceLocal = false) {
    const pool = rows.filter((row) =>
      forceLocal ? files.has(row.id) : ready.has(row.id),
    );
    if (pool.includes(t))
      start(
        pool.map((row) => queued(row, forceLocal)),
        pool.indexOf(t),
      );
    else start([queued(t, forceLocal)], 0);
  }
  const first =
    filter === "youtube" || filter === "audioHits"
      ? rows[0]
      : rows.find((t) => ready.has(t.id) || options.get(t.id)?.length);
  function launch(t: Recording, requested?: string) {
    if (requested || (filter === "audioHits" && !selected)) {
      const choices = audioChoices(options.get(t.id)!, scan.reports.get(t.id));
      const choice = requested
        ? choices.find((c) => c.embed === requested)
        : audioChoices([], scan.reports.get(t.id))[0];
      if (choice)
        return open({
          index: 0,
          compact: false,
          items: [
            {
              ...choice,
              choices,
              id: t.id,
              title: t.title,
              artist: t.artists.join(", "),
              duration: t.duration_ms ?? 0,
              cover: t.cover_url,
            },
          ],
        });
    }
    if (filter === "youtube" && !selected) {
      if (rows.includes(t))
        return open({
          index: rows.indexOf(t),
          compact: false,
          items: rows.map((t) => ({
            id: t.id,
            title: t.title,
            artist: t.artists.join(", "),
            duration: t.duration_ms ?? 0,
            label: "YouTube",
            embed: "youtube:" + videos(t, scan.reports.get(t.id))[0].id,
          })),
        });
    }
    if (ready.get(t.id) instanceof File && !selected) return listen(t);
    const source = chosen(t, options.get(t.id)!);
    if (!source) return;
    if (source.link) {
      listen(t);
      return;
    }
    if (source.embed) {
      const pool = rows.includes(t) ? rows : [t];
      const items = pool.flatMap((row) => {
        const pick = chosen(row, options.get(row.id)!);
        if (!pick?.embed) return [];
        return [
          {
            id: row.id,
            title: row.title,
            artist: row.artists.join(", "),
            duration: row.duration_ms ?? 0,
            cover: row.cover_url,
            choices: audioChoices(
              options.get(row.id)!,
              scan.reports.get(row.id),
            ),
            embed: pick.embed,
            label: pick.label,
          },
        ];
      });
      open({
        items,
        index: items.findIndex((i) => i.id === t.id),
        compact: false,
      });
    } else if (source.page)
      window.open(source.page, "_blank", "noopener,noreferrer");
  }
  async function saveLink(link: Link, action: "add" | "replace" | "remove") {
    await changeLink(owner, link, action);
    setLibrary(
      (data) =>
        data && {
          ...data,
          sources: [
            ...data.sources.filter(
              (l) =>
                l.track_id !== link.track_id || l.provider !== link.provider,
            ),
            ...(action === "remove" ? [] : [link]),
          ],
        },
    );
  }
  if (review)
    return (
      <Review
        items={review}
        preview={previewTrack}
        save={(link) => saveLink(link, "add")}
        back={() => {
          setReview(undefined);
          requestAnimationFrame(() => window.scrollTo(0, scroll.current));
        }}
      />
    );
  if (adding)
    return (
      <AddTrack
        apiKey={scan.apiKey}
        collection={library}
        list={list}
        back={() => setAdding(false)}
        saved={(id, data, playlist) => {
          scan.record(id, data);
          setList(playlist);
          pending.current = id;
          setQuery("");
          setFilter("");
          scroll.current = 0;
          reload((n) => n + 1);
        }}
      />
    );
  if (selected)
    return (
      <Sources
        local={
          files.has(selected.id) ? () => listen(selected, true) : undefined
        }
        localAuto={ready.get(selected.id) instanceof File}
        apiKey={scan.apiKey}
        key={selected.id}
        open={(url) => {
          const extra = extraPlayer(url);
          if (extra)
            open({
              index: 0,
              compact: false,
              items: [
                {
                  id: selected.id,
                  title: selected.title,
                  artist: selected.artists.join(", "),
                  duration: selected.duration_ms ?? 0,
                  label: extra.label,
                  embed: url,
                },
              ],
            });
          else if (url)
            launch(
              selected,
              url === chosen(selected, options.get(selected.id)!)?.embed
                ? undefined
                : url,
            );
          else if (options.get(selected.id)?.some((o) => o.embed === widget))
            open();
        }}
        song={selected}
        initial={scan.reports.get(selected.id)}
        checked={scan.reports.get(selected.id)?.at}
        onSearch={(data) => scan.record(selected.id, data)}
        choose={async (provider) => {
          await prefer(selected, provider);
          const updated = { ...selected, preferred_source: provider };
          select(updated);
          setLibrary(
            (old) =>
              old && {
                ...old,
                tracks: old.tracks.map((t) =>
                  t.id === updated.id ? updated : t,
                ),
              },
          );
        }}
        listen={() => {
          const picked = chosen(selected, options.get(selected.id)!);
          if (ready.get(selected.id) instanceof File && picked?.link)
            start([fromLink(selected, picked.link)], 0);
          else listen(selected);
        }}
        move={(offset) => {
          const index = rows.indexOf(selected);
          const next = rows[index + offset];
          if (index >= 0 && next) {
            select(next);
            window.scrollTo(0, 0);
          }
        }}
        previous={rows.indexOf(selected) > 0}
        next={
          rows.includes(selected) && rows.indexOf(selected) < rows.length - 1
        }
        back={() => {
          select(undefined);
          requestAnimationFrame(() => window.scrollTo(0, scroll.current));
        }}
        links={library.sources.filter((l) => l.track_id === selected.id)}
        play={(track) => start([track], 0)}
        save={saveLink}
      />
    );
  const batch = reviewQueue(scope, library.sources, scan.reports);
  return (
    <section className="library personal">
      <div className="row">
        <h2>Моя музыка</h2>
        <small>Треков · {library.tracks.length}</small>
        <button
          className="playList"
          onClick={() => {
            setAdding(true);
            window.scrollTo(0, 0);
          }}
        >
          ＋ Добавить трек
        </button>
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
      <Folder
        tracks={library.tracks}
        files={files}
        change={(next) => {
          setFiles(next);
          if (!next.size && filter === "local") setFilter("");
        }}
      />
      <Scan
        scan={scan}
        scope={scope}
        name={
          library.lists
            .find((p) => p.id === list)
            ?.name.replace(/^Liked_Songs$/, "Избранное") ?? "Вся медиатека"
        }
      />
      {batch.length > 0 && (
        <button
          className="reviewStart"
          onClick={() => {
            scroll.current = window.scrollY;
            setReview(batch);
            window.scrollTo(0, 0);
          }}
        >
          Проверить совпадения Audius · {batch.length}
          <ChevronRight size={17} />
        </button>
      )}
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
            {files.size > 0 && (
              <option value="local">
                На устройстве · {matches.filter((t) => files.has(t.id)).length}
              </option>
            )}
            <option value="found">Совпадения Audius · {found.length}</option>
            <option value="youtube">YouTube · {youtube.length}</option>
            <option value="ov">Openverse · {ov.length}</option>
            <option value="audioHits">
              SoundCloud / hearthis.at · {audioHits.length}
            </option>
            <option value="voca">VocaDB · {voca.length}</option>
            <option value="openTracks">
              Прямые варианты · {directHits.length}
            </option>
            <option value="failed">Ошибки поиска · {failed.length}</option>
            <option value="new">Не проверены · {pendingScan.length}</option>
            <option value="deezer">
              Deezer · {matches.filter((t) => t.deezer_id).length}
            </option>
            <option value="missing">
              Без очереди · {matches.length - playable.length}
            </option>
            <option value="candidates">Кандидаты · {candidates.length}</option>
            <option value="external">
              Внешние · {matches.filter((t) => external.has(t.id)).length}
            </option>
            <option value="ready">Для очереди · {playable.length}</option>
          </select>
        </div>
        {first && (
          <button className="playList" onClick={() => launch(first)}>
            <Play size={18} fill="currentColor" />
            Слушать
          </button>
        )}
      </div>
      <p>Нажмите ▶ для запуска. Нажмите на название, чтобы выбрать источник.</p>
      <div className="list">
        {rows.map((t, i) => (
          <div className="song" key={t.id + i}>
            {(filter === "audioHits" ||
              filter === "youtube" ||
              ready.has(t.id) ||
              !!options.get(t.id)?.length) && (
              <button
                className="playTrack"
                aria-label={"Слушать " + t.title}
                title={
                  filter === "youtube"
                    ? "YouTube"
                    : filter === "audioHits"
                      ? audioChoices([], scan.reports.get(t.id))[0].label
                      : ready.get(t.id) instanceof File
                        ? "M4A"
                        : chosen(t, options.get(t.id)!)?.label
                }
                onClick={() => launch(t)}
              >
                <Play size={20} fill="currentColor" />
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
              <Artwork url={t.cover_url} index={i} />
              <div>
                <b>{t.title}</b>
                <p>{t.artists.join(", ")}</p>
                {filter === "youtube" ? (
                  <small>
                    YouTube · {videos(t, scan.reports.get(t.id))[0].channel}
                  </small>
                ) : filter === "audioHits" ? (
                  <small>
                    {audioChoices([], scan.reports.get(t.id))[0].label} ·
                    Проверить
                  </small>
                ) : ready.get(t.id) instanceof File ? (
                  <small>На устройстве · M4A</small>
                ) : (
                  options.get(t.id)!.length > 0 && (
                    <small>
                      {chosen(t, options.get(t.id)!)?.label} · вариантов{" "}
                      {options.get(t.id)!.length}{" "}
                    </small>
                  )
                )}
                {scan.reports.has(t.id) ? (
                  <small className="scanResult">
                    {scanLabel(scan.reports.get(t.id)!)}
                  </small>
                ) : (
                  t.audius_candidate &&
                  !ready.has(t.id) && <small>Проверить Audius</small>
                )}
              </div>
              <small>{t.duration_ms ? clock(t.duration_ms / 1000) : "—"}</small>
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
  local,
  localAuto,
  apiKey,
  initial,
  checked,
  onSearch,
  choose,
  listen,
  move,
  previous,
  next,
  open,
  song,
  links,
  back,
  play,
  save,
}: {
  song: Recording;
  initial?: Discovery;
  local?: () => void;
  localAuto: boolean;
  apiKey: string;
  checked?: number;
  onSearch: (data: Discovery) => void;
  choose: (p: Recording["preferred_source"]) => Promise<void>;
  listen: () => void;
  move: (offset: number) => void;
  previous: boolean;
  next: boolean;
  open: (url: string) => void;
  links: Link[];
  back: () => void;
  play: (track: Track) => void;
  save: (link: Link, action: "add" | "replace" | "remove") => Promise<void>;
}) {
  const options = rank(song, links);
  const active = chosen(song, options);
  const related = initial;
  const soundcloud = audioChoices([], related).filter(
    (o) => o.label === "SoundCloud",
  );
  const [searching, setSearching] = useState(false);
  const [results, setResults] = useState<Candidate[] | undefined>(
    initial?.audius,
  );
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [url, setUrl] = useState("");
  useEffect(() => {
    const id = song.audius_candidate;
    if (!id || initial?.audius.some((t) => t.id === id)) return;
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 12000);
    let active = true;
    setBusy(true);
    setNotice("Проверяем кандидата Audius…");
    inspectCandidate(song, id, controller.signal)
      .then((result) => {
        if (active) {
          setResults([result, ...(initial?.audius ?? [])]);
          setNotice("");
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
  }, [song.id, song.audius_candidate, initial]);
  useEffect(() => {
    setResults(initial?.audius);
  }, [initial]);
  const [shown, show] = useState(3);
  const [checkingAudio, checkAudio] = useState(false);
  const [audioNote, setAudioNote] = useState("");
  async function findAudio() {
    checkAudio(true);
    setAudioNote("");
    const next: Discovery = {
      audius: [],
      archive: [],
      jamendo: [],
      jamEnabled: false,
      partial: !related,
      ...related,
      errors: related?.errors.filter((e) => e !== "open.audio") ?? [],
      issues: { ...related?.issues },
    };
    delete next.issues!["open.audio"];
    try {
      const tracks = await searchOpenAudio(song, AbortSignal.timeout(14000));
      next.openTracks = [
        ...tracks,
        ...(related?.openTracks ?? []).filter((t) => t.source !== "open.audio"),
      ];
      if (!tracks.length)
        setAudioNote("В open.audio нет подходящих записей CC0");
    } catch (e) {
      next.errors.push("open.audio");
      next.issues!["open.audio"] = failure(e);
    } finally {
      checkAudio(false);
    }
    onSearch(next);
  }
  function renderTrack(t: OpenTrack) {
    const link: Link = {
      track_id: song.id,
      provider: "direct",
      external_id: t.url,
    };
    const current = links.find((l) => l.provider === "direct");
    return (
      <div key={t.url} className="result">
        <b>{t.title}</b>
        <p>
          <a href={t.page} target="_blank" rel="noreferrer">
            {t.source} ↗
          </a>{" "}
          · {t.license} ·{" "}
          {t.source === "open.audio"
            ? [t.artist, clock(t.seconds!)].filter(Boolean).join(" · ")
            : t.url.split(".").pop()?.toUpperCase()}
        </p>
        <div className="load">
          <button
            disabled={busy}
            className="add"
            onClick={() =>
              play({
                ...fromLink(song, link),
                title: t.title,
                artist: t.artist || t.source,
              })
            }
          >
            Проверить звук
          </button>
          <button
            disabled={busy || current?.external_id === t.url}
            className="add"
            onClick={() => {
              if (
                confirm(
                  (current ? "Заменить текущую прямую ссылку? " : "") +
                    "Версия и права на воспроизведение проверены?",
                )
              )
                store(link);
            }}
          >
            {current?.external_id === t.url
              ? "Привязано"
              : current
                ? "Заменить прямую ссылку"
                : "Привязать поток"}
          </button>
        </div>
      </div>
    );
  }
  async function pick(provider: Recording["preferred_source"]) {
    setBusy(true);
    open("");
    setNotice("");
    try {
      await choose(provider);
    } catch {
      setNotice("Не удалось сохранить выбор. Повторите попытку.");
    } finally {
      setBusy(false);
    }
  }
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
      <div className="row">
        <button className="add" onClick={back}>
          <ArrowLeft size={16} />К списку
        </button>
        <div className="load">
          <button
            aria-label="Предыдущий трек"
            disabled={!previous}
            onClick={() => move(-1)}
          >
            <ArrowLeft size={20} />
          </button>
          <button
            aria-label="Следующий трек"
            disabled={!next}
            onClick={() => move(1)}
          >
            <ChevronRight size={20} />
          </button>
        </div>
      </div>
      <div className="albumHead">
        <Artwork url={song.cover_url} />
        <div>
          <h2>{song.title}</h2>
          <p>
            {song.artists.join(", ")} · {song.album} ·{" "}
            {song.duration_ms
              ? clock(song.duration_ms / 1000)
              : "Длительность неизвестна"}
          </p>
        </div>
      </div>

      {local && (
        <button className="playList" onClick={local}>
          <Play size={16} />
          Слушать M4A с устройства
        </button>
      )}
      <div className="searchSources row">
        {active && (
          <div className="picker quickPlay">
            {active.link ? (
              <button className="action" onClick={listen}>
                <Play size={17} fill="currentColor" />
                Слушать в очереди
              </button>
            ) : active.embed ? (
              <button className="action" onClick={() => open(active.embed!)}>
                <Play size={17} fill="currentColor" />
                {"Открыть " + active.label}
              </button>
            ) : (
              <a
                className="action"
                target="_blank"
                rel="noreferrer"
                href={active.page}
              >
                <Play size={17} fill="currentColor" /> Открыть {active.label} ↗
              </a>
            )}
          </div>
        )}
        <p role="status">{notice}</p>
        <button
          className="add"
          disabled={busy || searching || checkingAudio}
          onClick={async () => {
            setBusy(true);
            setAudioNote("");
            setNotice("Ищем источники…");
            show(3);

            setResults(undefined);
            try {
              const data = await discover(
                song,
                AbortSignal.timeout(20000),
                apiKey,
              );
              onSearch(data);
              setResults(data.audius);
              setNotice(
                data.errors.length ||
                  data.audius.length ||
                  data.archive.length ||
                  data.jamendo.length ||
                  data.openTracks?.length ||
                  data.openverse?.length ||
                  data.hear?.length ||
                  data.voca?.length ||
                  data.youtube?.length
                  ? ""
                  : "Нет совпадений",
              );
            } catch {
              setNotice("Поиск недоступен. Попробуйте позже.");
            } finally {
              setBusy(false);
            }
          }}
        >
          <Search size={16} />
          Найти источники
        </button>
        {checked && related && (
          <small>{new Date(checked).toLocaleDateString("ru-RU")}</small>
        )}
      </div>
      {related?.errors
        .filter((e) => e !== "open.audio" && !catalogs.some((c) => c === e))
        .map((e) => (
          <p role="alert" key={e}>
            Нет ответа от {e}
          </p>
        ))}
      <div className="catalogGroups">
        {active && (
          <Group
            label={
              (localAuto
                ? "Онлайн"
                : song.preferred_source === active.provider
                  ? "Ваш выбор"
                  : "Автовыбор") +
              " · " +
              active.label
            }
            count={options.length}
          >
            <div className="picker sourcePicker">
              <div className="row">
                <button
                  className="add"
                  aria-pressed={
                    !options.some((o) => o.provider === song.preferred_source)
                  }
                  disabled={busy}
                  onClick={() => pick(null)}
                >
                  Авто
                </button>
              </div>
              {options.map((o) => (
                <button
                  key={o.provider}
                  disabled={busy}
                  className="choice"
                  aria-pressed={active === o}
                  onClick={() => pick(o.provider)}
                >
                  <span>
                    <b>{o.label}</b>
                    <small>{o.reason}</small>
                  </span>
                  {active === o ? "✓" : ""}
                </button>
              ))}
              {song.spotify_id && (
                <a
                  href={
                    "https://open.spotify.com/track/" +
                    encodeURIComponent(song.spotify_id)
                  }
                  target="_blank"
                  rel="noreferrer"
                >
                  Spotify ↗
                </a>
              )}
            </div>
          </Group>
        )}
        {!!soundcloud.length && (
          <Group label="SoundCloud" count={soundcloud.length}>
            {soundcloud.map((h) => (
              <div key={h.embed} className="result">
                <p>{h.detail}</p>
                <button onClick={() => open(h.embed)}>
                  Слушать в SoundCloud
                </button>

                <button
                  disabled={busy}
                  onClick={() =>
                    store({
                      track_id: song.id,
                      provider: "soundcloud",
                      external_id: h.embed,
                    })
                  }
                >
                  Привязать SoundCloud
                </button>
              </div>
            ))}
          </Group>
        )}
        <Group
          label="Прямые варианты"
          count={related?.openTracks?.length || undefined}
          badge={
            related?.errors.includes("open.audio")
              ? "open.audio · сбой"
              : undefined
          }
        >
          <button
            className="add"
            disabled={busy || checkingAudio || searching}
            onClick={findAudio}
          >
            {checkingAudio ? "Ищем…" : "Искать в open.audio"}
          </button>
          {related?.errors.includes("open.audio") ? (
            <p role="status">
              {retryAt("open.audio")
                ? "Лимит open.audio до " +
                  new Date(retryAt("open.audio")).toLocaleString("ru-RU")
                : explain(related.issues?.["open.audio"])}
            </p>
          ) : (
            audioNote && <p role="status">{audioNote}</p>
          )}
          {related?.openTracks?.map(renderTrack)}
        </Group>
        {!!results?.length && (
          <Group label="Audius" count={results.length}>
            {results.slice(0, shown).map((t) => {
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

            {shown < results.length && (
              <button className="add" onClick={() => show((n) => n + 3)}>
                Показать ещё · {results.length - shown}
              </button>
            )}
          </Group>
        )}
        {!!related?.archive.length && (
          <Group label="Internet Archive" count={related.archive.length}>
            {related.archive.map((t) => (
              <div key={t.href} className="result">
                <a href={t.href} target="_blank" rel="noreferrer">
                  {t.title} ↗
                </a>
                <button
                  className="add"
                  onClick={() => open("archive:" + t.href.split("/").pop())}
                >
                  <Play size={16} />
                  Открыть в Archive
                </button>
              </div>
            ))}
          </Group>
        )}
        <MoreSources
          song={song}
          launch={open}
          renderTrack={renderTrack}
          data={related}
          searching={setSearching}
          save={(data) => {
            setNotice("");
            onSearch(data);
          }}
          busy={busy || checkingAudio}
          store={store}
        />
        <Group label="Привязки и настройки" count={links.length || undefined}>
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

          <External
            song={song}
            links={links.filter(
              (l) => l.provider === "soundcloud" || l.provider === "jamendo",
            )}
            busy={busy}
            store={store}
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

            <button disabled={busy}>
              <Link2 size={16} />
              {links.some((l) => l.provider === "direct")
                ? "Заменить ссылку"
                : "Привязать ссылку"}
            </button>
          </form>
        </Group>
      </div>
    </section>
  );
}
