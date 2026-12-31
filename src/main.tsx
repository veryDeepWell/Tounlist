import { createRoot } from "react-dom/client";
import { lazy, Suspense, useEffect, useRef, useState } from "react";
import {
  AudioLines,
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
import { clock, nextIndex, parseSource, samples, type Track } from "./player";
import "./style.css";

const Account = lazy(() => import("./Account"));
function App() {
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
  function log(msg: string) {
    const stamp = new Date().toLocaleTimeString("ru");
    setEvents((old) => [stamp + " · " + msg, ...old].slice(0, 40));
  }
  function play(i: number, items = queue) {
    const a = audio.current!,
      item = items[i];
    if (!item) return;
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
    const visibility = () => log(document.hidden ? "В фоне" : "На экране");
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
    session.playbackState = playing ? "playing" : "paused";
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
        if (
          e.seekTime !== undefined &&
          Number.isFinite(audio.current!.duration)
        )
          audio.current!.currentTime = e.seekTime;
      },
    };
    for (const k of Object.keys(actions) as MediaSessionAction[])
      try {
        session.setActionHandler(k, actions[k]!);
      } catch {
        /* optional on iOS */
      }
  }, [index, queue, playing]);
  function append(items: Track[]) {
    if (!items.length) return;
    setQueue([...queue, ...items]);
    setAdding(false);
    setMessage("");
    log("Добавлено записей · " + items.length);
  }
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
          {account ? "Скрыть" : "Аккаунт"}
        </button>
      </header>
      {account && (
        <Suspense fallback={<p>Загрузка…</p>}>
          <Account />
        </Suspense>
      )}
      <article>
        <section className="deck">
          <img className="cover" src={"./art" + (index % 3) + ".png"} alt="" />
          <div className="meta">
            <h1>{current.title}</h1>
            <p>{current.artist}</p>
          </div>
          <audio
            ref={audio}
            preload="none"
            onPlaying={() => {
              setPlaying(true);
              setMessage("");
              log("Играет №" + (index + 1));
            }}
            onPause={() => setPlaying(false)}
            onWaiting={() => log("Буферизация")}
            onLoadedMetadata={(e) => setDuration(e.currentTarget.duration)}
            onTimeUpdate={(e) => setPosition(e.currentTarget.currentTime)}
            onEnded={() => {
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
          <input
            aria-label="Позиция"
            type="range"
            min={0}
            step=".1"
            max={Number.isFinite(duration) ? duration : 0}
            disabled={!Number.isFinite(duration)}
            value={position}
            onChange={(e) => {
              audio.current!.currentTime = +e.target.value;
              setPosition(+e.target.value);
            }}
          />
          <div className="times">
            <span>{clock(position)}</span>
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
                  setMessage("Нужна прямая HTTPS-ссылка без логина и пароля.");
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
          <p className="note">
            Для проверки автоперехода включите первую из трёх басен{" "}
            <a
              href="https://librivox.org/aesops-fables-volume-1-fables-1-25/"
              target="_blank"
              rel="noreferrer"
            >
              LibriVox
            </a>{" "}
            и заблокируйте экран. После разблокировки проверьте журнал.
          </p>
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
