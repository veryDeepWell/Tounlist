import { useState, useEffect } from "react";
import { soundCloudLink, jamendoId, lookup, type Hit } from "./providers";
import { clock } from "./player";
import type { Link, Recording } from "./remote";
type Common = {
  busy: boolean;
  store: (l: Link, remove?: boolean) => Promise<void>;
};
export default function External({
  song,
  busy,
  store,
  links,
  open,
}: Common & {
  song: Recording;
  links: Link[];
  open: (url: string) => void;
}) {
  const [status, setStatus] = useState("");
  return (
    <div className="extras">
      {" "}
      {links.map((l) => (
        <div key={l.provider} className="row bound">
          <a
            href={
              l.provider === "soundcloud"
                ? soundCloudLink(l.external_id)
                : "https://www.jamendo.com/track/" + jamendoId(l.external_id)
            }
            target="_blank"
            rel="noreferrer"
          >
            {l.provider === "soundcloud" ? "SoundCloud" : "Jamendo"} ↗
          </a>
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
      </form>
      <p role="status">{status}</p>
    </div>
  );
}
export function CatalogSearch({
  initial,
  song,
  busy,
  store,
  video,
}: Common & { initial?: Hit[]; song: Recording; video: (id: string) => void }) {
  const [client, setClient] = useState(
    () => localStorage.getItem("jamendoClient") ?? "",
  );
  const [status, setStatus] = useState("");
  const [hits, setHits] = useState<Hit[]>(initial ?? []);
  useEffect(() => {
    setHits(initial ?? []);
    setJam(false);
    setStatus("");
  }, [initial]);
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
      setStatus(data.length ? "" : "Ничего не найдено.");
    } catch {
      setStatus("Поиск недоступен. Проверьте сеть и настройки.");
    } finally {
      setPending(false);
    }
  }
  return (
    <div className="extras">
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
          {h.video && (
            <button className="add" onClick={() => video(h.video!)}>
              Смотреть на YouTube
            </button>
          )}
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
