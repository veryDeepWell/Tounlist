import { createRoot } from "react-dom/client";
import { lazy, Suspense, useEffect, useRef, useState } from "react";
import {
  AudioLines,
  UserRound,
  LibraryBig,
  Heart,
  ListEnd,
  Play,
  Pause,
  SkipBack,
  SkipForward,
  Plus,
  FolderOpen,
  ListMusic,
  Activity,
  ChevronDown,
  Volume2,
  X,
} from "lucide-react";
import {
  clock,
  nextIndex,
  parseSource,
  samples,
  seekAction,
  type Track,
} from "./player";
import "./style.css";

const Account = lazy(() => import("./Account"));
const Library = lazy(() => import("./Library"));
const Personal = lazy(() => import("./Personal"));
import { db } from "./cloud";
function App() {
  const [widget, setWidget] = useState("");
  function open(url: string) {
    if (url) audio.current?.pause();
    setWidget(url);
  }
  const [owner, setOwner] = useState<string>();
  const [personal, setPersonal] = useState(false);
  const [account, setAccount] = useState(false);
  const audio = useRef<HTMLAudioElement>(null);
  const [queue, setQueue] = useState(samples);
  const [index, setIndex] = useState(0);
  const current = queue[index];
  const [playing, setPlaying] = useState(false);
  const [position, setPosition] = useState(0);
  const [duration, setDuration] = useState(NaN);
  const [message, setMessage] = useState("");
  const [events, setEvents] = useState<string[]>([]);
  const [adding, setAdding] = useState(false);
  const [cloud, setCloud] = useState("Проверить Supabase");
  const serial = useRef(0);
  const [library, setLibrary] = useState(false);
  const [opened, setOpened] = useState(false);
  const [preview, setPreview] = useState<number | null>(null);
  const drag = useRef(false);
  const privateQueue = useRef(false);
  useEffect(() => {
    let active: string | undefined;
    const sub = db?.auth.onAuthStateChange((event, session) => {
      const id = session?.user.id;
      if (active && active !== id) {
        setWidget("");
        if (privateQueue.current) {
          const a = audio.current!;
          ++serial.current;
          a.pause();
          a.removeAttribute("src");
          a.load();
          privateQueue.current = false;
          setQueue(samples);
          setIndex(0);
          setDuration(NaN);
          setPosition(0);
          setPlaying(false);
          setMessage("");
          cancelSeek();
        }
        setPersonal(false);
        setAccount(false);
      }
      if (id && !active) {
        setPersonal(true);
        setLibrary(false);
        setAccount(false);
      }
      active = id;
      setOwner(id);
    }).data.subscription;
    return () => sub?.unsubscribe();
  }, []);
  function start(items: Track[], i: number) {
    if (!items[i]) return;
    for (const old of queue)
      if (old.url.startsWith("blob:")) URL.revokeObjectURL(old.url);
    privateQueue.current = !!items[i].personal;
    setQueue(items);
    setPersonal(false);
    setLibrary(false);
    setAdding(false);
    play(i, items);
    if (matchMedia("(max-width:740px)").matches) window.scrollTo(0, 0);
  }
  function cancelSeek() {
    drag.current = false;
    setPreview(null);
  }
  function pointerTime(e: React.PointerEvent<HTMLInputElement>) {
    const { left, width } = e.currentTarget.getBoundingClientRect();
    const ratio = (e.clientX - left - 5) / Math.max(1, width - 10);
    return Math.max(0, Math.min(1, ratio)) * duration;
  }
  function seek(time: number) {
    const a = audio.current!;
    const target = seekAction(
      time,
      a.duration,
      a.paused,
      index + 1 < queue.length,
    );
    if (target === null) return;
    log(
      "Перемотка №" +
        (index + 1) +
        " → " +
        (target === "next" ? "следующая запись" : clock(target)),
    );
    if (target === "next") {
      advance();
      return;
    }
    a.currentTime = target;
    setPosition(target);
  }
  function log(msg: string) {
    const stamp = new Date().toLocaleTimeString("ru");
    const line = stamp + (document.hidden ? " · фон · " : " · ") + msg;
    setEvents((old) => [line, ...old].slice(0, 80));
  }
  function play(i: number, items = queue) {
    const a = audio.current!,
      item = items[i];
    if (!item) return;
    setWidget("");
    cancelSeek();
    // Request media playback routing only where the Audio Session API exists.
    const session = (
      navigator as Navigator & { audioSession?: { type: string } }
    ).audioSession;
    try {
      if (session && session.type !== "playback") session.type = "playback";
    } catch {
      log("Системный режим аудио недоступен");
    }
    const token = ++serial.current;
    setMessage("");
    if (a.src !== item.url || a.error || a.ended) {
      setPosition(0);
      setDuration(NaN);
      a.src = item.url;
    }
    setIndex(i);
    log("Запуск №" + (i + 1));
    a.play().catch((e) => {
      if (token === serial.current && e.name !== "AbortError" && !a.error) {
        log(e.name);
        setMessage("Браузер остановил запуск. Нажмите ▶ для повтора.");
      }
    });
  }
  function advance() {
    const i = nextIndex(index, queue.length);
    if (i !== null) play(i);
    else {
      setPlaying(false);
      log("Конец очереди");
    }
  }
  useEffect(() => {
    const visibility = () => {
      const a = audio.current!;
      log(
        (document.hidden ? "В фоне" : "На экране") +
          " · " +
          clock(a.currentTime) +
          " · " +
          (a.paused ? "пауза" : "воспроизведение") +
          " · readyState " +
          a.readyState,
      );
    };
    log(
      matchMedia("(display-mode: standalone)").matches
        ? "С домашнего экрана"
        : "В браузере",
    );
    document.addEventListener("visibilitychange", visibility);
    return () => document.removeEventListener("visibilitychange", visibility);
  }, []);
  useEffect(() => {
    if (!navigator.mediaSession) return;
    const session = navigator.mediaSession;
    if ("MediaMetadata" in window)
      session.metadata = new MediaMetadata({
        ...current,
        artwork: [
          {
            src: new URL("./art" + (index % 3) + ".png", location.href).href,
            sizes: "640x640",
            type: "image/png",
          },
        ],
      });
    const actions: Partial<
      Record<MediaSessionAction, MediaSessionActionHandler>
    > = {
      play: () => play(index),
      pause: () => audio.current!.pause(),
      nexttrack: () => {
        if (index + 1 < queue.length) advance();
      },
      previoustrack: () => play(index - 1),
      seekto: (e) => {
        if (e.seekTime !== undefined) seek(e.seekTime);
      },
    };
    for (const k of Object.keys(actions) as MediaSessionAction[])
      try {
        session.setActionHandler(k, actions[k]!);
      } catch {
        /* optional on iOS */
      }
  }, [index, queue]);
  function append(items: Track[]) {
    if (!items.length) return;
    setQueue([...queue, ...items]);
    setAdding(false);
    setMessage("");
    log("Добавлено записей · " + items.length);
  }
  useEffect(() => {
    if (!personal) setWidget("");
  }, [personal]);
  const toggle = () => (playing ? audio.current!.pause() : play(index));
  return (
    <main>
      <header>
        <strong>
          <AudioLines /> Tónlist
        </strong>
        <button
          className="add"
          aria-expanded={account}
          onClick={() => setAccount(!account)}
        >
          <UserRound />
          {account ? "Скрыть" : owner ? "Мой аккаунт" : "Аккаунт"}
        </button>
      </header>
      {account && (
        <Suspense fallback={<p>Загрузка…</p>}>
          <Account />
        </Suspense>
      )}
      <article>
        <section className="deck">
          <div className="now">
            <img
              className="cover"
              src={"./art" + (index % 3) + ".png"}
              alt=""
            />
            <div className="meta">
              <b>{current.title}</b>
              <p>{current.artist}</p>
            </div>
          </div>
          <div className="transport">
            <audio
              ref={audio}
              preload="none"
              onPlaying={() => {
                setPlaying(true);
                setMessage("");
                log("Играет №" + (index + 1));
              }}
              onPause={(e) => {
                if (e.currentTarget.paused && !e.currentTarget.ended) {
                  setPlaying(false);
                  log("Пауза №" + (index + 1));
                }
              }}
              onSeeked={(e) =>
                log(
                  "Позиция №" +
                    (index + 1) +
                    " · " +
                    clock(e.currentTarget.currentTime),
                )
              }
              onStalled={() => log("Ожидание данных №" + (index + 1))}
              onWaiting={() => log("Буферизация")}
              onLoadedMetadata={(e) => setDuration(e.currentTarget.duration)}
              onTimeUpdate={(e) => setPosition(e.currentTarget.currentTime)}
              onEnded={(e) => {
                if (!e.currentTarget.ended) return;
                cancelSeek();
                log("Завершено №" + (index + 1));
                advance();
              }}
              onError={(e) => {
                if (!e.currentTarget.error) return;
                setPlaying(false);
                log(
                  "Ошибка №" +
                    (index + 1) +
                    " · MediaError " +
                    e.currentTarget.error.code,
                );
                setMessage("Источник №" + (index + 1) + " недоступен.");
                advance();
              }}
            />
            <div className="progress">
              <span>{clock(preview ?? position)}</span>
              <input
                style={
                  {
                    "--done":
                      (duration
                        ? ((preview ?? position) / duration) * 100
                        : 0) + "%",
                  } as React.CSSProperties
                }
                aria-label="Позиция"
                type="range"
                min={0}
                step=".1"
                max={Number.isFinite(duration) ? duration : 0}
                disabled={!Number.isFinite(duration)}
                value={preview ?? position}
                onPointerDown={(e) => {
                  if (!e.isPrimary || e.button !== 0) return;
                  e.preventDefault();
                  drag.current = true;
                  e.currentTarget.setPointerCapture(e.pointerId);
                  setPreview(pointerTime(e));
                }}
                onPointerMove={(e) => {
                  if (drag.current && e.isPrimary) setPreview(pointerTime(e));
                }}
                onPointerCancel={cancelSeek}
                onLostPointerCapture={cancelSeek}
                onPointerUp={(e) => {
                  if (!drag.current || !e.isPrimary) return;
                  cancelSeek();
                  seek(pointerTime(e));
                }}
                onChange={(e) => {
                  if (!drag.current) seek(+e.target.value);
                }}
              />
              <span>{clock(duration)}</span>
            </div>
            <div className="controls">
              <button
                aria-label="Назад"
                disabled={!index}
                onClick={() => play(index - 1)}
              >
                <SkipBack />
              </button>
              <button
                className="primary"
                aria-label={playing ? "Пауза" : "Играть"}
                onClick={() => (playing ? audio.current!.pause() : play(index))}
              >
                {playing ? <Pause /> : <Play />}
              </button>
              <button
                aria-label="Далее"
                disabled={index === queue.length - 1}
                onClick={advance}
              >
                <SkipForward />
              </button>
            </div>
          </div>
          <label className="volume">
            <Volume2 size={17} />
            <input
              aria-label="Громкость"
              type="range"
              min="0"
              max="1"
              defaultValue="1"
              step=".01"
              onChange={(e) => (audio.current!.volume = +e.target.value)}
            />
          </label>
        </section>
        <aside>
          <nav aria-label="Разделы плеера">
            <button
              aria-pressed={!library && !personal}
              onClick={() => {
                setLibrary(false);
                setPersonal(false);
              }}
            >
              <ListEnd />
              Очередь
            </button>
            <button
              aria-pressed={personal}
              onClick={() => {
                setPersonal(true);
                setLibrary(false);
                if (!owner) {
                  setAccount(true);
                  window.scrollTo(0, 0);
                }
              }}
            >
              <Heart />
              Моя музыка
            </button>
            <button
              aria-pressed={library}
              onClick={() => {
                setOpened(true);
                setPersonal(false);
                setLibrary(true);
              }}
            >
              <LibraryBig />
              Медиатека
            </button>
            <div className="sleeve">
              <img src={"./art" + (index % 3) + ".png"} alt="" />
              <b>{current.title}</b>
              <p>{current.artist}</p>
            </div>
          </nav>
          {!library && !personal && (
            <div className="hero">
              <small>{playing ? "Сейчас играет" : "Выбрано в очереди"}</small>
              <h1>{current.title}</h1>
              <p>{current.artist}</p>
              <button
                aria-label={
                  playing
                    ? "Остановить воспроизведение"
                    : "Начать воспроизведение"
                }
                onClick={toggle}
              >
                {playing ? <Pause /> : <Play />}
              </button>
            </div>
          )}
          {owner ? (
            <div hidden={!personal}>
              <Suspense fallback={<p>Загрузка…</p>}>
                <Personal
                  widget={widget}
                  open={open}
                  key={owner}
                  owner={owner}
                  start={start}
                />
              </Suspense>
            </div>
          ) : (
            personal && (
              <p>
                Войдите через «Аккаунт» вверху страницы, чтобы открыть личные
                плейлисты на этом устройстве.
              </p>
            )
          )}
          {opened && (
            <div hidden={!library}>
              <Suspense fallback={<p>Загрузка…</p>}>
                <Library start={start} />
              </Suspense>
            </div>
          )}
          <div hidden={library || personal}>
            <div className="row">
              <h2>
                <ListMusic />
                Очередь <small>{queue.length}</small>
              </h2>
              <button className="add" onClick={() => setAdding(!adding)}>
                {adding ? <X /> : <Plus />}
                {adding ? "Закрыть" : "Добавить"}
              </button>
            </div>
            {adding && (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  try {
                    append([
                      parseSource(
                        String(new FormData(e.currentTarget).get("url")),
                      ),
                    ]);
                  } catch {
                    setMessage(
                      "Нужна прямая HTTPS-ссылка без логина и пароля.",
                    );
                  }
                }}
              >
                <div className="row">
                  <input
                    type="url"
                    required
                    name="url"
                    placeholder="https://…"
                    aria-label="Ссылка на аудио"
                  />
                  <button>В очередь</button>
                </div>
                <label className="file">
                  <FolderOpen />
                  Выбрать файлы на устройстве
                  <input
                    hidden
                    type="file"
                    accept="audio/*,.m4a"
                    multiple
                    onChange={(e) =>
                      append(
                        Array.from(e.target.files ?? [], (f) => ({
                          title: f.name,
                          artist: "На устройстве",
                          url: URL.createObjectURL(f),
                        })),
                      )
                    }
                  />
                </label>
                <p>
                  Только разрешённые источники. Файлы остаются на устройстве до
                  перезагрузки страницы.
                </p>
              </form>
            )}
            {message && <p role="alert">{message}</p>}
            <div className="list">
              {queue.map((t, i) => (
                <button
                  className="track"
                  key={i}
                  aria-current={i === index}
                  onClick={() => play(i)}
                >
                  <small>
                    {i === index ? (
                      <AudioLines size={18} />
                    ) : (
                      String(i + 1).padStart(2, "0")
                    )}
                  </small>
                  <img src={"./art" + (i % 3) + ".png"} alt="" />
                  <div>
                    <b>{t.title}</b>
                    <p>{t.artist}</p>
                  </div>
                  <Play size={16} />
                </button>
              ))}
            </div>
            {queue[0] === samples[0] && (
              <p className="note">
                Басни Эзопа ·{" "}
                <a
                  href="https://librivox.org/aesops-fables-volume-1-fables-1-25/"
                  target="_blank"
                  rel="noreferrer"
                >
                  LibriVox ↗
                </a>
              </p>
            )}
          </div>
          <details>
            <summary>
              <Activity size={18} />
              Журнал плеера
              <ChevronDown size={18} />
            </summary>
            <button
              className="add"
              onClick={async () => {
                try {
                  setCloud(await (await import("./cloud")).checkCloud());
                } catch {
                  setCloud("Ошибка сети · повторить");
                }
              }}
            >
              {cloud}
            </button>
            {events.length ? (
              events.map((line, i) => <p key={i}>{line}</p>)
            ) : (
              <p>Пока нет событий</p>
            )}
          </details>
        </aside>
      </article>
    </main>
  );
}
createRoot(document.getElementById("root")!).render(<App />);
if (import.meta.env.PROD && "serviceWorker" in navigator)
  navigator.serviceWorker
    .register("./sw.js")
    .catch(() => console.warn("Service Worker unavailable"));
