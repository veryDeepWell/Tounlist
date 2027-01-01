import { useEffect, useRef, useState } from "react";
import { ArrowLeft, Check, Play } from "lucide-react";
import { inspectCandidate, type Candidate } from "./audius";
import { type Recording, type Link, fromLink } from "./remote";
import type { Discovery } from "./discovery";
import { clock, type Track } from "./player";
import Artwork from "./Artwork";

type Item = { song: Recording; ids: string[] };
export function reviewQueue(
  scope: Recording[],
  links: Link[],
  reports: ReadonlyMap<string, Discovery>,
) {
  const used = new Set(
    links
      .filter((l) => l.provider === "audius" || l.provider === "direct")
      .map((l) => l.track_id),
  );
  const ranked: Item[] = [],
    saved: Item[] = [];
  for (const song of scope) {
    if (used.has(song.id)) continue;
    used.add(song.id);
    const hits =
      reports.get(song.id)?.audius.filter((t) => t.plausible && t.streamable) ??
      [];
    const ids = new Set(hits.map((t) => t.id));
    if (song.audius_candidate) ids.add(song.audius_candidate);
    if (ids.size) (hits.length ? ranked : saved).push({ song, ids: [...ids] });
  }
  return [...ranked, ...saved];
}
type Actions = {
  back: () => void;
  preview: (track: Track) => () => void;
  save: (link: Link) => Promise<void>;
};
export default function Review({
  items,
  back,
  preview,
  save,
}: Actions & { items: Item[] }) {
  const [index, move] = useState(0);
  const [count, saved] = useState(0);
  const item = items[index];
  function next(ok: boolean) {
    if (ok) saved((n) => n + 1);
    move((n) => n + 1);
    window.scrollTo(0, 0);
  }
  return (
    <section className="library review">
      <h2>Проверка Audius</h2>
      <progress
        max={items.length}
        value={index}
        aria-label="Проверено треков"
      />
      <p role="status">
        {item
          ? "Трек " + (index + 1) + " из " + items.length
          : "Проверка завершена"}{" "}
        · Привязано {count} · Пропущено {index - count}
      </p>
      {item ? (
        <Card
          key={item.song.id}
          item={item}
          back={back}
          save={save}
          preview={preview}
          next={next}
        />
      ) : (
        <>
          <p>Пропущенные треки можно проверить снова.</p>
          <button className="playList" onClick={back}>
            К списку
          </button>
        </>
      )}
    </section>
  );
}

function Card({
  item: { song, ids },
  back,
  preview,
  save,
  next,
}: Actions & { item: Item; next: (ok: boolean) => void }) {
  const [version, choose] = useState(0);
  const [attempt, retry] = useState(0);
  const [candidate, show] = useState<Candidate>();
  const [error, warn] = useState("");
  const [busy, saving] = useState(false);
  const stop = useRef<(() => void) | undefined>(undefined);
  const id = ids[version];
  useEffect(() => {
    const controller = new AbortController();
    let active = true;
    const timer = setTimeout(() => controller.abort(), 12000);
    inspectCandidate(song, id, controller.signal)
      .then((data) => {
        if (active) show(data);
      })
      .catch(() => {
        if (active)
          warn(
            "Не удалось проверить вариант. Попробуйте ещё раз или пропустите трек.",
          );
      })
      .finally(() => clearTimeout(timer));
    return () => {
      active = false;
      controller.abort();
      clearTimeout(timer);
      stop.current?.();
      stop.current = undefined;
    };
  }, [id, song, attempt]);
  const link: Link = { track_id: song.id, provider: "audius", external_id: id };
  async function confirm() {
    saving(true);
    try {
      await save(link);
      next(true);
    } catch {
      warn(
        "Не удалось сохранить привязку. Проверьте соединение и повторите попытку.",
      );
      saving(false);
    }
  }
  return (
    <>
      <div className="albumHead">
        <Artwork url={song.cover_url} />
        <div>
          <h2>{song.title}</h2>
          <p>
            {song.artists.join(", ")} ·{" "}
            {song.duration_ms
              ? clock(song.duration_ms / 1000)
              : "Длительность неизвестна"}
          </p>
          <small>{song.album}</small>
        </div>
      </div>
      <div className="picker">
        <div className="row">
          <strong>
            Audius · {version + 1}/{ids.length}
          </strong>
          {ids.length > 1 && (
            <button
              disabled={busy}
              onClick={() => {
                show(undefined);
                warn("");
                choose((version + 1) % ids.length);
              }}
            >
              Другой вариант
            </button>
          )}
        </div>
        {!candidate && !error && <p>Проверяем доступность…</p>}
        {candidate && (
          <>
            <h3>{candidate.title}</h3>
            <p>
              {candidate.artist}
              {candidate.verified ? " ✓" : ""} · {clock(candidate.seconds)}
            </p>
            <p>
              {candidate.plausible
                ? candidate.isrc
                  ? "Совпадает ISRC"
                  : "Совпадают название и исполнитель"
                : "Совпадение не подтверждено"}
              {Number.isFinite(candidate.delta)
                ? " · Разница " + candidate.delta.toFixed(1) + " с"
                : ""}
            </p>
            {candidate.page && (
              <p>
                <a href={candidate.page} target="_blank" rel="noreferrer">
                  На Audius ↗
                </a>
              </p>
            )}
            {candidate.streamable ? (
              <>
                <button
                  className="add"
                  disabled={busy}
                  onClick={() => {
                    stop.current = preview({
                      ...fromLink(song, link),
                      title: candidate.title,
                      artist: candidate.artist + " · Audius",
                    });
                  }}
                >
                  <Play size={16} />
                  Проверить звук
                </button>
                <p>
                  Прослушивание заменит очередь. Привязывайте только разрешённую
                  запись нужной версии.
                </p>
                {candidate.plausible && (
                  <button className="action" disabled={busy} onClick={confirm}>
                    <Check size={18} />
                    {busy ? "Сохраняем…" : "Привязать и дальше"}
                  </button>
                )}
              </>
            ) : (
              <p>Открытый поток недоступен.</p>
            )}
            {!candidate.plausible && (
              <p>Проверьте версию вручную в карточке трека.</p>
            )}
          </>
        )}
        {error && <p role="alert">{error}</p>}
        {error && !candidate && (
          <button
            onClick={() => {
              warn("");
              retry((n) => n + 1);
            }}
          >
            Повторить
          </button>
        )}
      </div>
      <div className="row">
        <button disabled={busy} onClick={back}>
          <ArrowLeft size={16} />К списку
        </button>
        <button className="add" disabled={busy} onClick={() => next(false)}>
          Пропустить
        </button>
      </div>
    </>
  );
}
