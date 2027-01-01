import { useEffect, useRef, useState } from "react";
import { Radar, ChevronDown } from "lucide-react";
import { validOpen } from "./openCatalog";
import { discover, type Discovery } from "./discovery";
import type { Recording } from "./remote";

type Report = Discovery & { at: number };
type Job = { ids: string[]; done: number };
const empty: Job = { ids: [], done: 0 };
export function likely(data?: Discovery) {
  return data?.audius.some((t) => t.plausible && t.streamable);
}
export function scanLabel(data: Report) {
  const label = likely(data)
    ? "Совпадение Audius"
    : data.openTracks?.length
      ? "Прямые варианты"
      : data.archive.length || data.jamendo.length || data.audius.length
        ? "Есть результаты"
        : data.errors.length
          ? ""
          : "Совпадений нет";
  return [label, data.errors.length ? "Сбой поиска" : ""]
    .filter(Boolean)
    .join(" · ");
}
function restore(key: string, tracks: Recording[]) {
  const reports = new Map<string, Report>();
  let job = empty;
  try {
    for (const t of tracks) {
      const raw = localStorage.getItem(key + t.id);
      if (!raw) continue;
      try {
        const r: Report = JSON.parse(raw);
        if (
          Number.isFinite(r.at) &&
          (!r.openTracks || r.openTracks.every(validOpen)) &&
          Array.isArray(r.errors) &&
          r.errors.every((e) => typeof e === "string") &&
          r.audius.every(
            (c) =>
              /^\w{1,64}$/.test(c.id) &&
              (!c.page || /^https:\/\/audius\.co\//.test(c.page)) &&
              typeof c.title === "string" &&
              typeof c.artist === "string",
          ) &&
          r.archive.every(
            (p) =>
              /^https:\/\/archive\.org\/details\/[\w.-]+$/.test(p.href) &&
              typeof p.title === "string",
          ) &&
          r.jamendo.every(
            (h) =>
              /^\d+$/.test(h.id) &&
              typeof h.name === "string" &&
              typeof h.artist === "string",
          )
        )
          reports.set(t.id, r);
      } catch {
        /* Ignore an unreadable entry. */
      }
    }
    const saved: Job = JSON.parse(localStorage.getItem(key) ?? "null");
    if (saved && Array.isArray(saved.ids) && Number.isInteger(saved.done)) {
      const known = new Set(tracks.map((t) => t.id));
      const ids = saved.ids.filter((id) => known.has(id));
      job = {
        ids,
        done: saved.ids.slice(0, saved.done).filter((id) => known.has(id))
          .length,
      };
    }
  } catch {
    /* Storage unavailable or queue invalid. */
  }
  return { reports, job };
}
export function useScan(owner: string, tracks?: Recording[]) {
  const key = "tonlist:scan:1:" + owner + ":";
  const [reports, setReports] = useState(new Map<string, Report>());
  const [job, setJob] = useState<Job>(empty);
  const [running, run] = useState(false);
  const [message, tell] = useState("");
  const [expanded, expand] = useState(false);
  const [volatile, warn] = useState(false);
  const loaded = useRef(false);
  const failures = useRef(0);
  const current = tracks?.find((t) => t.id === job.ids[job.done]);
  useEffect(() => {
    if (!tracks || loaded.current) return;
    loaded.current = true;
    const saved = restore(key, tracks);
    setReports(saved.reports);
    setJob(saved.job);
  }, [key, tracks]);
  function save(id: string, value: unknown) {
    try {
      localStorage.setItem(key + id, JSON.stringify(value));
    } catch {
      warn(true);
    }
  }
  function record(id: string, data: Discovery) {
    const r = { ...data, at: Date.now() };
    setReports((prev) => new Map(prev).set(id, r));
    save(id, r);
  }
  function begin(next: Job) {
    failures.current = 0;
    tell("");
    save("", next);
    setJob(next);
    run(next.done < next.ids.length);
  }
  useEffect(() => {
    if (!running || !current) return;
    const controller = new AbortController();
    let active = true;
    let timeout: number | undefined;
    const timer = setTimeout(
      async () => {
        if (!navigator.onLine) {
          run(false);
          tell("Нет сети. Продолжите после подключения.");
          return;
        }
        timeout = window.setTimeout(() => controller.abort(), 18000);
        try {
          const data = await discover(current, controller.signal);
          if (!active) return;
          failures.current =
            data.errors.length >= (data.jamEnabled ? 5 : 4)
              ? failures.current + 1
              : 0;
          if (data.limited || failures.current >= 3) {
            run(false);
            tell(
              data.limited
                ? "Каталог ограничил частоту запросов. Продолжите позже."
                : "Каталоги не отвечают. Проверьте сеть и продолжите.",
            );
            return;
          }
          record(current.id, data);
          const next = { ids: job.ids, done: job.done + 1 };
          save("", next);
          setJob(next);
          if (next.done === next.ids.length) run(false);
        } catch {
          if (active) {
            run(false);
            tell("Поиск прерван. Повторите попытку.");
          }
        } finally {
          clearTimeout(timeout);
        }
      },
      job.done ? 1800 : 100,
    );
    return () => {
      active = false;
      clearTimeout(timer);
      clearTimeout(timeout);
      controller.abort();
    };
  }, [running, current, job, key]);
  function clear() {
    try {
      for (const id of reports.keys()) localStorage.removeItem(key + id);
      localStorage.removeItem(key);
      warn(false);
    } catch {
      warn(true);
    }
    setReports(new Map());
    setJob(empty);
    tell("");
  }
  return {
    reports,
    record,
    job,
    running,
    current,
    begin,
    pause: () => run(false),
    message,
    expanded,
    expand,
    volatile,
    clear,
  };
}

export default function Scan({
  scan,
  scope,
  name,
}: {
  scan: ReturnType<typeof useScan>;
  scope: Recording[];
  name: string;
}) {
  const { job, running, reports, current, expanded } = scan;
  const total = job.ids.length;
  const ids = [...new Set(scope.map((t) => t.id))];
  const retry = ids.filter((id) => reports.get(id)?.errors.length);
  const fresh = ids.filter((id) => !reports.has(id));
  const start = (ids: string[]) => scan.begin({ ids, done: 0 });
  const state = running ? "Поиск" : current ? "Пауза" : "Готово";
  return (
    <div className="scan">
      <button
        className="scanToggle"
        aria-expanded={expanded}
        onClick={() => scan.expand(!expanded)}
      >
        <Radar size={20} /> Поиск источников
        <small>{total ? state + " · " + job.done + "/" + total : ""}</small>
        <ChevronDown size={16} />
      </button>
      {total > 0 && (
        <progress aria-label="Ход проверки" value={job.done} max={total} />
      )}
      {expanded && (
        <div className="scanBody">
          <p>
            Audius, Wikimedia Commons и Internet Archive получат название и
            исполнителя. Jamendo получит название при наличии Client ID.
          </p>
          <p>
            Держите страницу открытой. Прогресс и результаты сохраняются в этом
            браузере.
          </p>
          {current && (
            <p>
              <b>{current.title}</b> · {current.artists.join(", ")}
            </p>
          )}
          {scan.message && <p role="status">{scan.message}</p>}
          {scan.volatile && (
            <p role="alert">
              Браузер не смог сохранить изменения. После перезагрузки часть
              данных может пропасть.
            </p>
          )}
          <div className="load">
            {running ? (
              <button className="add" onClick={scan.pause}>
                Приостановить
              </button>
            ) : current ? (
              <>
                <button className="add" onClick={() => scan.begin(job)}>
                  Продолжить
                </button>
                <button onClick={() => scan.begin(empty)}>
                  Завершить проверку
                </button>
              </>
            ) : (
              <>
                <button
                  className="add"
                  disabled={!ids.length}
                  onClick={() => start(ids)}
                >
                  Проверить · {name} ({ids.length})
                </button>
                {fresh.length > 0 && fresh.length < ids.length && (
                  <button onClick={() => start(fresh)}>
                    Только новые · {fresh.length}
                  </button>
                )}
                {retry.length > 0 && (
                  <button onClick={() => start(retry)}>
                    Повторить ошибки · {retry.length}
                  </button>
                )}
              </>
            )}
          </div>
          {reports.size > 0 && (
            <>
              <p>
                {name} · проверено {ids.length - fresh.length} из {ids.length}
                <br />
                Вероятные совпадения Audius ·{" "}
                {ids.filter((id) => likely(reports.get(id))).length}
                <br />
                Прямые варианты ·{" "}
                {ids.filter((id) => reports.get(id)?.openTracks?.length).length}
                <br />
                Ошибки поиска · {retry.length}
              </p>
              <p>
                Нажмите на трек, чтобы проверить версию и привязать источник.
              </p>
              {!running && (
                <button
                  onClick={() => {
                    if (
                      confirm(
                        "Удалить результаты проверки всех плейлистов с этого устройства? Привязки сохранятся.",
                      )
                    )
                      scan.clear();
                  }}
                >
                  Очистить все результаты
                </button>
              )}
            </>
          )}
        </div>
      )}
    </div>
  );
}
