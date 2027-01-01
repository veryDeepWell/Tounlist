import { useState } from "react";
import { soundCloudLink, jamendoId } from "./providers";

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
