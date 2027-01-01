import { useEffect, useRef, useState } from "react";
import {
  ChevronDown,
  ChevronUp,
  SkipBack,
  SkipForward,
  X,
  Play,
  Pause,
} from "lucide-react";
import Artwork from "./Artwork";
import { attach, type Session } from "./embed";
import { clock } from "./player";
import { extraPlayer } from "./moreSources";

export default function ServiceDeck({
  session,
  update,
  library,
  sources,
}: {
  session: Session;
  update: (s?: Session) => void;
  library: () => void;
  sources: (id: string) => void;
}) {
  const { items, index, compact } = session;
  const item = items[index];
  const extra = extraPlayer(item.embed);
  const deezer = item.embed.startsWith("deezer:");
  const spotify = item.embed.startsWith("spotify:");
  const [plain, setPlain] = useState(() => {
    try {
      return localStorage.getItem("tonlist:plainSpotify") === "1";
    } catch {
      return false;
    }
  });
  const [plainSC, setPlainSC] = useState(false);
  const manual = spotify ? plain : plainSC;
  const [reported, report] = useState(0);
  const [auto, setAuto] = useState(true);
  const [toggle, setToggle] = useState<(() => void) | null>(null);
  const [playing, setPlaying] = useState(false);
  const host = useRef<HTMLDivElement>(null);
  const end = useRef(() => {});
  function move(offset: number) {
    if (items[index + offset]) update({ ...session, index: index + offset });
  }
  end.current = () => {
    if (auto) move(1);
  };
  useEffect(() => {
    let finished = false;
    setToggle(null);
    setPlaying(false);
    report(0);
    return attach(
      host.current!,
      item,
      () => {
        if (!finished) {
          finished = true;
          end.current();
        }
      },
      manual,
      (action) => setToggle(() => action),
      setPlaying,
      report,
    );
  }, [item.embed, item.duration, manual]);
  useEffect(() => {
    if (compact) return;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = "";
    };
  }, [compact]);
  function minimize() {
    update({ ...session, compact: true });
  }
  return (
    <section
      className={compact ? "widgetView docked" : "widgetView"}
      aria-label="Онлайн-плеер"
    >
      <div className="row">
        <button
          className="add"
          onClick={() => {
            if (extra) update();
            else if (compact) update({ ...session, compact: false });
            else {
              minimize();
              library();
            }
          }}
        >
          {compact ? <ChevronUp /> : <ChevronDown />}
          {extra ? "К источникам" : compact ? "Развернуть" : "К трекам"}
        </button>
        <small>
          {item.label} · {index + 1} / {items.length}
        </small>
        <button aria-label="Закрыть онлайн-плеер" onClick={() => update()}>
          <X size={20} />
        </button>
      </div>
      {!extra && <Artwork url={item.cover} className="widgetCover" />}
      <div className="serviceTitle">
        <h2>{item.title}</h2>
        <p>{item.artist}</p>
      </div>
      <div className="serviceHost" ref={host} />
      {extra ? (
        <div className="row">
          {items.length > 1 && (
            <button
              aria-label="Предыдущий ролик"
              disabled={!index}
              onClick={() => move(-1)}
            >
              <SkipBack />
            </button>
          )}
          <a target="_blank" rel="noreferrer" href={extra.page}>
            Открыть на сайте {extra.label} ↗
          </a>
          {items.length > 1 && (
            <button
              aria-label="Следующий ролик"
              disabled={index === items.length - 1}
              onClick={() => move(1)}
            >
              <SkipForward />
            </button>
          )}
        </div>
      ) : (
        <>
          <div className="row switches">
            <button
              aria-label="Предыдущий онлайн-трек"
              disabled={!index}
              onClick={() => move(-1)}
            >
              <SkipBack />
            </button>
            {toggle && (
              <button
                className="serviceToggle"
                aria-label={playing ? "Пауза онлайн" : "Играть онлайн"}
                onClick={toggle}
              >
                {playing ? <Pause /> : <Play />}
              </button>
            )}
            <button
              className="add"
              onClick={() => {
                minimize();
                sources(item.id);
              }}
            >
              К источникам
            </button>
            <button
              aria-label="Следующий онлайн-трек"
              disabled={index === items.length - 1}
              onClick={() => move(1)}
            >
              <SkipForward />
            </button>
          </div>
          <div className="serviceSettings">
            {deezer ? (
              <p>
                Нажмите ▶ в Deezer. Возможен фрагмент.{" "}
                <a
                  target="_blank"
                  rel="noreferrer"
                  href={
                    "https://www.deezer.com/track/" +
                    encodeURIComponent(item.embed.slice(7))
                  }
                >
                  Открыть сайт ↗
                </a>
              </p>
            ) : (
              <>
                {spotify && reported > 0 && (
                  <p role="status">
                    {item.duration > reported + 5000
                      ? "Возможен фрагмент · "
                      : ""}
                    Spotify · {clock(reported / 1000)}
                    {item.duration > 0
                      ? " · В медиатеке " + clock(item.duration / 1000)
                      : ""}
                  </p>
                )}
                <p>Если звук не начался, нажмите ▶ в плеере {item.label}.</p>
                <div className="row">
                  <label>
                    <input
                      disabled={!toggle}
                      type="checkbox"
                      checked={auto && !!toggle}
                      onChange={(e) => setAuto(e.target.checked)}
                    />{" "}
                    Автопереход
                  </label>
                  <button
                    className="add"
                    onClick={() => {
                      if (!spotify) return setPlainSC(!manual);
                      setPlain(!manual);
                      try {
                        localStorage.setItem(
                          "tonlist:plainSpotify",
                          manual ? "0" : "1",
                        );
                      } catch {
                        /* session only */
                      }
                    }}
                  >
                    {manual ? "Вернуть управление" : "Обычный виджет"}
                  </button>
                </div>
              </>
            )}
          </div>
        </>
      )}
    </section>
  );
}
