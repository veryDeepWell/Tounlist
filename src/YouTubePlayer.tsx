import { useEffect, useRef, useState } from "react";

type Player = {
  loadVideoById: (id: string) => void;
  playVideo: () => void;
  setVolume: (v: number) => void;
  destroy: () => void;
  getIframe: () => HTMLIFrameElement;
};
type API = {
  Player: new (
    el: HTMLElement,
    options: {
      videoId: string;
      playerVars: { playsinline: number; origin: string };
      events: {
        onReady: (e: { target: Player }) => void;
        onStateChange: (e: { data: number }) => void;
        onAutoplayBlocked: () => void;
        onError: () => void;
      };
    },
  ) => Player;
};
declare global {
  interface Window {
    YT?: API;
    onYouTubeIframeAPIReady?: () => void;
  }
}
let loading: Promise<API> | undefined;
function youtube() {
  if (window.YT?.Player) return Promise.resolve(window.YT);
  if (!loading)
    loading = new Promise<API>((resolve, reject) => {
      const script = document.createElement("script");
      const timeout = setTimeout(() => reject(Error("timeout")), 10000);
      window.onYouTubeIframeAPIReady = () => {
        clearTimeout(timeout);
        if (window.YT?.Player) resolve(window.YT);
        else reject(Error());
      };
      script.onerror = () => {
        clearTimeout(timeout);
        reject(Error());
      };
      script.src = "https://www.youtube.com/iframe_api";
      document.head.append(script);
    }).catch((e) => {
      loading = undefined;
      throw e;
    });
  return loading;
}
export default function YouTubePlayer({
  enabled,
  id,
  index,
  level,
  finish,
}: {
  id: string;
  index: number;
  level: number;
  finish: () => void;
  enabled: (value: boolean) => void;
}) {
  const host = useRef<HTMLDivElement>(null);
  const context = useRef({ id, index, level, finish });
  context.current = { id, index, level, finish };
  const ready = useRef<Player | undefined>(undefined);
  const started = useRef(false);
  const [message, tell] = useState("");
  const [fallback, plain] = useState(false);
  useEffect(() => {
    let alive = true;
    let player: Player | undefined;
    const container = host.current!;
    const timer = setTimeout(() => {
      if (alive && !ready.current) {
        alive = false;
        player?.destroy();
        player = undefined;
        plain(true);
      }
    }, 14000);
    youtube()
      .then((api) => {
        if (!alive) return;
        const target = document.createElement("div");
        container.replaceChildren(target);
        const initialId = context.current.id;
        player = new api.Player(target, {
          videoId: initialId,
          playerVars: { playsinline: 1, origin: location.origin },
          events: {
            onReady: ({ target }) => {
              if (!alive) return;
              clearTimeout(timer);
              ready.current = target;
              enabled(true);
              target.getIframe().title = "YouTube";
              target.setVolume(Math.round(context.current.level * 100));
              if (initialId === context.current.id) target.playVideo();
              else target.loadVideoById(context.current.id);
            },
            onStateChange: ({ data }) => {
              if (!alive) return;
              if (data === 1) {
                started.current = true;
                tell("");
              }
              if (data === 0 && started.current) {
                started.current = false;
                context.current.finish();
              }
            },
            onAutoplayBlocked: () => {
              if (alive)
                tell("Браузер остановил автозапуск. Нажмите ▶ в YouTube.");
            },
            onError: () => {
              if (alive) tell("Видео недоступно. Выберите другой ролик.");
            },
          },
        });
      })
      .catch(() => {
        if (alive) {
          clearTimeout(timer);
          plain(true);
        }
      });
    return () => {
      alive = false;
      clearTimeout(timer);
      ready.current = undefined;
      enabled(false);
      player?.destroy();
    };
  }, []);
  useEffect(() => {
    started.current = false;
    tell("");
    ready.current?.loadVideoById(id);
  }, [id, index]);
  useEffect(() => {
    ready.current?.setVolume(Math.round(level * 100));
  }, [level]);
  return (
    <div className="serviceHost">
      {fallback ? (
        <>
          <iframe
            title="YouTube"
            allow="autoplay; encrypted-media; fullscreen; picture-in-picture"
            src={"https://www.youtube.com/embed/" + id}
          />
          <p>Обычный виджет без автоперехода и общей громкости.</p>
        </>
      ) : (
        <div ref={host} />
      )}
      {message && <p role="status">{message}</p>}
    </div>
  );
}
