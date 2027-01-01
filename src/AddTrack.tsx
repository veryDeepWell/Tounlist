import { useEffect, useRef, useState } from "react";
import { ArrowLeft, Search, Plus } from "lucide-react";
import {
  discover,
  durationMs,
  spotifyID,
  spotifyInfo,
  type Discovery,
} from "./discovery";
import { db } from "./cloud";
import { clock } from "./player";
import type { Collection } from "./remote";
import Artwork from "./Artwork";

export default function AddTrack({
  apiKey,
  collection,
  list,
  back,
  saved,
}: {
  collection: Collection;
  apiKey: string;
  list: string;
  back: () => void;
  saved: (id: string, data: Discovery, playlist: string) => void;
}) {
  const [url, setUrl] = useState(""),
    [title, setTitle] = useState(""),
    [artist, setArtist] = useState(""),
    [duration, setDuration] = useState(""),
    [playlist, setPlaylist] = useState(list);
  const [cover, setCover] = useState<string | null>(null),
    [busy, setBusy] = useState(false),
    [saving, setSaving] = useState(false),
    [notice, setNotice] = useState("");
  const [result, setResult] = useState<Discovery>();
  const request = useRef<AbortController | null>(null);
  useEffect(() => () => request.current?.abort(), []);
  function begin() {
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    setNotice("");
    setBusy(true);
    return controller;
  }
  async function inspect(input: string) {
    request.current?.abort();
    request.current = null;
    setBusy(false);
    setResult(undefined);
    setCover(null);
    setUrl(input);
    setNotice("");
    if (!input.trim()) return;
    let id;
    try {
      id = spotifyID(input);
    } catch {
      setNotice("Вставьте ссылку на отдельную запись open.spotify.com/track/…");
      return;
    }
    const existing = collection.tracks.find((t) => t.spotify_id === id);
    if (existing) {
      setTitle(existing.title);
      setArtist(existing.artists[0]);
      setDuration(
        existing.duration_ms ? clock(existing.duration_ms / 1000) : "",
      );
      setCover(existing.cover_url ?? null);
      setNotice("Уже в медиатеке. Можно добавить в другой плейлист.");
      return;
    }
    const op = begin();
    setTitle("");
    setDuration("");
    setArtist("");
    const timer = setTimeout(() => op.abort(), 12000);
    try {
      const data = await spotifyInfo(id, op.signal);
      if (!op.signal.aborted) {
        setTitle(data.title);
        setCover(data.cover);
        setNotice("Spotify вернул название. Укажите исполнителя для поиска.");
      }
    } catch {
      if (request.current === op)
        setNotice(
          "Spotify не ответил. Можно ввести название и исполнителя вручную.",
        );
    } finally {
      clearTimeout(timer);
      if (request.current === op) setBusy(false);
    }
  }
  async function find() {
    let ms;
    try {
      ms = durationMs(duration);
    } catch {
      setNotice(
        "Укажите длительность в формате 3:45 или оставьте поле пустым.",
      );
      return;
    }
    if (!title.trim() || !artist.trim()) {
      setNotice("Нужны название и исполнитель.");
      return;
    }
    if (url.trim())
      try {
        spotifyID(url);
      } catch {
        setNotice("Исправьте или уберите ссылку Spotify.");
        return;
      }
    const op = begin();
    const timer = setTimeout(() => op.abort(), 17000);
    try {
      const data = await discover(
        {
          title: title.trim(),
          artists: [artist.trim()],
          duration_ms: ms,
          isrc: null,
        },
        op.signal,
        apiKey,
      );
      if (request.current === op) setResult(data);
    } catch {
      if (request.current === op)
        setNotice("Не удалось выполнить поиск. Попробуйте ещё раз.");
    } finally {
      clearTimeout(timer);
      if (request.current === op) setBusy(false);
    }
  }
  async function save() {
    if (!result || !db) return;
    setSaving(true);
    setNotice("");
    try {
      const best = result.audius.find((t) => t.plausible && t.streamable);
      const { data, error } = await db.rpc("save_recording", {
        p_title: title.trim(),
        p_artist: artist.trim(),
        p_duration: durationMs(duration) || null,
        p_spotify: url.trim() ? spotifyID(url) : null,
        p_cover: cover,
        p_playlist: playlist || null,
        p_candidate: best?.id ?? null,
      });
      if (error || typeof data !== "string") throw Error();
      saved(data, result, playlist);
    } catch {
      setNotice("Не удалось сохранить. Проверьте подключение и повторите.");
      setSaving(false);
    }
  }
  function edit() {
    setResult(undefined);
    setNotice("");
  }
  return (
    <section className="library sources newSong">
      <button className="add" disabled={saving} onClick={back}>
        <ArrowLeft size={16} />К списку
      </button>
      <h2>Добавить трек</h2>
      <p>Вставьте ссылку Spotify или заполните название и исполнителя.</p>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (!busy && !saving) void find();
        }}
      >
        <label>
          Ссылка Spotify
          <input
            type="url"
            disabled={saving}
            value={url}
            placeholder="https://open.spotify.com/track/…"
            onChange={(e) => inspect(e.target.value)}
          />
        </label>
        {cover && <Artwork url={cover} />}
        <label>
          Название
          <input
            disabled={busy || saving}
            required
            maxLength={500}
            value={title}
            onChange={(e) => {
              edit();
              setTitle(e.target.value);
            }}
          />
        </label>
        <label>
          Исполнитель
          <input
            disabled={busy || saving}
            required
            maxLength={500}
            value={artist}
            onChange={(e) => {
              edit();
              setArtist(e.target.value);
            }}
          />
        </label>
        <label>
          Длительность · необязательно
          <input
            disabled={busy || saving}
            value={duration}
            placeholder="3:45"
            onChange={(e) => {
              edit();
              setDuration(e.target.value);
            }}
          />
        </label>
        <label>
          Плейлист
          <select
            aria-label="Плейлист"
            value={playlist}
            disabled={saving}
            onChange={(e) => setPlaylist(e.target.value)}
          >
            <option value="">Только медиатека</option>
            {collection.lists.map((l) => (
              <option key={l.id} value={l.id}>
                {l.name === "Liked_Songs" ? "Избранное" : l.name}
              </option>
            ))}
          </select>
        </label>
        <p>
          Поиск передаёт название и исполнителя в Audius, Wikimedia Commons и
          Internet Archive, Openverse, hearthis.at и VocaDB. В open.audio уходит
          только название. YouTube доступен с ключом, Jamendo с Client ID.
          Ссылка отправляется в Spotify без параметров.
        </p>
        <button className="action" disabled={busy || saving}>
          <Search size={16} />
          {busy ? "Загрузка…" : "Найти источники"}
        </button>
      </form>
      {notice && <p role="status">{notice}</p>}
      {result && (
        <>
          <h3>Результаты поиска</h3>
          {url.trim() && <p>Spotify · плеер по ссылке</p>}
          <p>
            Audius · вариантов {result.audius.length}, вероятных открытых
            совпадений{" "}
            {result.audius.filter((t) => t.plausible && t.streamable).length}
          </p>
          {result.audius.slice(0, 4).map((t) => (
            <div key={t.id} className="result">
              <b>{t.title}</b>
              <p>
                {t.artist} · {clock(t.seconds)} ·{" "}
                {t.plausible && t.streamable ? "Кандидат" : "Сверьте версию"}
              </p>
            </div>
          ))}
          <p>
            Прямые варианты · {result.openTracks?.length ?? 0}
            <br />
            Internet Archive · {result.archive.length} · Jamendo ·{" "}
            {result.jamEnabled ? result.jamendo.length : "нет Client ID"}
            <br />
            hearthis.at · {result.hear?.length ?? 0} · Openverse ·{" "}
            {result.openverse?.length ?? 0} · VocaDB ·{" "}
            {result.voca?.length ?? 0} · YouTube API ·{" "}
            {result.youtube?.length ?? 0}
          </p>
          {result.errors.length > 0 && (
            <p role="alert">Нет ответа от {result.errors.join(", ")}</p>
          )}
          <p>
            Сохранить можно и без потока. Привязка аудио подтверждается в
            карточке трека.
          </p>
          <button className="playList" disabled={saving} onClick={save}>
            <Plus size={18} />
            {saving ? "Сохранение…" : "Сохранить трек"}
          </button>
        </>
      )}
    </section>
  );
}
