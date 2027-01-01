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
import { attach, type Entry, type Session } from "./embed";
import { Volume, type Master } from "./Volume";
import YouTubePlayer from "./YouTubePlayer";
import { clock } from "./player";
import { extraPlayer } from "./moreSources";

export default function ServiceDeck({
  master,
  session,
  update,
  library,
  sources,
}: {
  session: Session;
  master: Master;
  update: (s?: Session) => void;
  library: () => void;
  sources: (id: string) => void;
}) {
  const { items, index, compact } = session;
  const item = items[index];
  const extra = extraPlayer(item.embed);
  const hear = item.embed.startsWith("hearthis:");
  const deezer = item.embed.startsWith("deezer:");
  const spotify = item.embed.startsWith("spotify:");
  const youtube = item.embed.startsWith("youtube:");
  const [plain, setPlain] = useState(() => {
    try {
      return localStorage.getItem("tonlist:plainSpotify") === "1";
    } catch {
      return false;
    }
  });
  const [plainSC, setPlainSC] = useState(false);
  const manual = spotify ? plain : !extra && !hear && !deezer && plainSC;
  const [reported, report] = useState(0);
  const [auto, setAuto] = useState(true);
  const [toggle, setToggle] = useState<(() => void) | null>(null);
  const [playing, setPlaying] = useState(false);
  const host = useRef<HTMLDivElement>(null);
  const end = useRef(() => {});
  const controller = useRef<((entry: Entry) => void) | null>(null);
  const cleanup = useRef(() => {});
  const last = useRef("");
  const gain = useRef<((level: number) => void) | null>(null);
  const level = useRef(master.level);
  level.current = master.level;
  const [adjustable, adjust] = useState(false);
  const [ytReady, setYTReady] = useState(false);
  useEffect(() => {
    gain.current?.(master.level);
  }, [master.level]);
  useEffect(
    () => () => {
      cleanup.current();
      controller.current = null;
      gain.current = null;
    },
    [],
  );
  function move(offset: number) {
    if (items[index + offset]) update({ ...session, index: index + offset });
  }
  end.current = () => {
    if (auto) move(1);
  };
  useEffect(() => {
    setPlaying(false);
    report(0);
    if (
      spotify &&
      !manual &&
      controller.current &&
      last.current !== item.embed
    ) {
      last.current = item.embed;
      try {
        controller.current(item);
        return;
      } catch {
        /* Recreate a failed controller. */
      }
    }
    last.current = item.embed;
    cleanup.current();
    cleanup.current = () => {};
    controller.current = null;
    gain.current = null;
    adjust(false);
    setToggle(null);
    if (youtube) return;
    cleanup.current = attach(
      host.current!,
      item,
      () => end.current(),
      manual,
      (action) => setToggle(() => action),
      setPlaying,
      report,
      (load) => {
        controller.current = load;
      },
      (apply) => {
        gain.current = apply;
        apply(level.current);
        adjust(true);
      },
    );
  }, [item.embed, item.duration, manual, index]);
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
      {!compact && item.choices && item.choices.length > 1 && (
        <select
          style={{ maxWidth: "100%" }}
          aria-label="Сменить аудиоисточник"
          value={item.embed}
          onChange={(e) => {
            const choice = item.choices?.find(
              (o) => o.embed === e.target.value,
            );
            if (choice)
              update({
                ...session,
                items: items.map((entry, i) =>
                  i === index
                    ? { ...entry, label: choice.label, embed: choice.embed }
                    : entry,
                ),
              });
          }}
        >
          {item.choices.map((o) => (
            <option key={o.embed} value={o.embed}>
              {o.label}
              {o.detail ? " · " + o.detail : ""}
            </option>
          ))}
        </select>
      )}
      {!extra && <Artwork url={item.cover} className="widgetCover" />}
      <div className="serviceTitle">
        <h2>{item.title}</h2>
        <p>{item.artist}</p>
      </div>
      {youtube ? (
        <YouTubePlayer
          enabled={setYTReady}
          id={item.embed.slice(8)}
          index={index}
          level={master.level}
          finish={() => end.current()}
        />
      ) : (
        <div className="serviceHost" ref={host} />
      )}
      {!compact && (youtube ? ytReady : adjustable) && (
        <Volume master={master} />
      )}
      {youtube && ytReady && items.length > 1 && (
        <label>
          <input
            type="checkbox"
            checked={auto}
            onChange={(e) => setAuto(e.target.checked)}
          />{" "}
          Автопереход
        </label>
      )}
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
            {hear ? (
              <p>Нажмите ▶ в hearthis.at.</p>
            ) : deezer ? (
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
                {manual ? (
                  <p>Для автоперехода нажмите «Вернуть управление».</p>
                ) : !toggle ? (
                  <p>Автопереход недоступен без связи с виджетом.</p>
                ) : spotify ? (
                  <p>Громкость Spotify регулируется отдельно.</p>
                ) : null}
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
