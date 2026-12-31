import { useState } from "react";
import { soundCloudLink, jamendoId, lookup, type Hit } from "./providers";
import { clock } from "./player";
import type { Link, Recording } from "./remote";
export default function External({
  song,
  busy,
  store,
  links,
  widget,
  open,
}: {
  song: Recording;
  busy: boolean;
  store: (l: Link, remove?: boolean) => Promise<void>;
  links: Link[];
  widget: string;
  open: (url: string) => void;
}) {
  const [client, setClient] = useState(
    () => localStorage.getItem("jamendoClient") ?? "",
  );
  const [status, setStatus] = useState("");
  const [hits, setHits] = useState<Hit[]>([]);
  const [jam, setJam] = useState(false);
  const [pending, setPending] = useState(false);
  async function find(isJam: boolean) {
    setJam(isJam);
    setHits([]);
    setPending(true);
    setStatus("Поиск…");
    try {
      const data = await lookup(song.title, isJam ? client : undefined);
      setHits(data);
      setStatus(
        data.length
          ? "Сверьте название, исполнителя и длительность."
          : "Ничего не найдено.",
      );
    } catch {
      setStatus("Поиск недоступен. Проверьте сеть и настройки.");
    } finally {
      setPending(false);
    }
  }
  return (
    <div className="extras">
      <h3>Другие источники</h3>
      <p>
        SoundCloud открывается в виджете, Jamendo — на сайте. Оба работают
        отдельно от очереди.
      </p>
      {links.map((l) => (
        <div key={l.provider} className="row bound">
          {l.provider === "soundcloud" ? (
            <button
              onClick={() =>
                open(
                  widget === l.external_id ? "" : soundCloudLink(l.external_id),
                )
              }
            >
              {widget === l.external_id
                ? "Закрыть виджет"
                : "Открыть SoundCloud"}
            </button>
          ) : (
            <a
              href={"https://www.jamendo.com/track/" + jamendoId(l.external_id)}
              target="_blank"
              rel="noreferrer"
            >
              Jamendo ↗
            </a>
          )}
          <button
            disabled={busy}
            onClick={() => {
              if (l.provider === "soundcloud") open("");
              void store(l, true);
            }}
          >
            Отвязать
          </button>
        </div>
      ))}
      {widget && (
        <iframe
          title="SoundCloud"
          width="100%"
          height="166"
          loading="lazy"
          src={
            "https://w.soundcloud.com/player/?auto_play=false&url=" +
            encodeURIComponent(widget)
          }
        />
      )}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          const input = String(new FormData(e.currentTarget).get("address"));
          const sc = input.includes("soundcloud.com/");
          try {
            const provider = sc ? "soundcloud" : "jamendo";
            const external_id = sc ? soundCloudLink(input) : jamendoId(input);
            setStatus("");
            if (sc) open("");
            void store({ track_id: song.id, provider, external_id });
          } catch {
            setStatus(
              "Нужна публичная ссылка на трек без параметров или числовой ID Jamendo.",
            );
          }
        }}
      >
        <label>
          Ссылка SoundCloud или ID Jamendo
          <input
            name="address"
            required
            placeholder="https://soundcloud.com/artist/track"
          />
        </label>
        <div className="load">
          <button disabled={busy}>Сохранить привязку</button>
          <a
            href={
              "https://soundcloud.com/search/sounds?q=" +
              encodeURIComponent(song.artists[0] + " " + song.title)
            }
            target="_blank"
            rel="noreferrer"
          >
            Поиск SoundCloud ↗
          </a>
        </div>
        <p>Новая привязка заменит старую для того же сервиса.</p>
      </form>
      <h3>Поиск по названию</h3>
      <label>
        Jamendo Client ID · только на этом устройстве
        <input
          autoComplete="off"
          placeholder="Публичный Client ID"
          value={client}
          onChange={(e) => {
            const v = e.target.value.trim();
            localStorage.setItem("jamendoClient", v);
            setClient(v);
          }}
        />
      </label>
      <div className="load">
        <button
          className="add"
          disabled={pending || !client}
          onClick={() => find(true)}
        >
          Искать в Jamendo
        </button>
        <button className="add" disabled={pending} onClick={() => find(false)}>
          Искать в VocaDB
        </button>
      </div>
      <p role="status">{status}</p>
      {hits.map((h) => (
        <div className="result" key={h.id}>
          <a
            target="_blank"
            rel="noreferrer"
            href={
              (jam
                ? "https://www.jamendo.com/track/"
                : "https://vocadb.net/S/") + h.id
            }
          >
            {h.name} ↗
          </a>
          <p>
            {h.artist} {h.seconds ? clock(h.seconds) : ""}
          </p>
          {jam && (
            <button
              className="add"
              disabled={busy}
              onClick={() =>
                store({
                  track_id: song.id,
                  provider: "jamendo",
                  external_id: h.id,
                })
              }
            >
              Привязать Jamendo
            </button>
          )}
        </div>
      ))}
    </div>
  );
}
