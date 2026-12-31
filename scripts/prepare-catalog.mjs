import fs from "node:fs/promises";
import { archive, local } from "./archive.mjs";
import Papa from "papaparse";
const read = async (n) =>
  JSON.parse(await fs.readFile(local + n + ".json", "utf8"));
const songs = await archive(),
  dz = await read("deezer-catalog"),
  sp = await read("spotify-catalog"),
  au = await read("audius");
const rows = songs.map((s) => {
  const spotify = s.spotify_id,
    deezer = dz[spotify]?.id ?? null;
  const cover = dz[spotify]?.cover || sp[spotify]?.cover || null;
  if (
    !sp[spotify] ||
    !dz[spotify] ||
    (deezer && !/^[1-9]\d{0,15}$/.test(deezer)) ||
    (cover &&
      !/^https:\/\/(cdn-images\.dzcdn\.net\/images\/cover\/|i\.scdn\.co\/image\/|image-cdn-[a-z]+\.spotifycdn\.com\/image\/)[a-zA-Z0-9/_.-]+$/.test(
        cover,
      ))
  )
    throw Error("Incomplete or unrecognized catalog data");
  return { spotify, deezer, cover };
});
const payload = Buffer.from(JSON.stringify(rows)).toString("base64");
const sql = `do $save$
declare owner_uuid uuid; edited integer;
begin
 select id into strict owner_uuid from auth.users where email_confirmed_at is not null and deleted_at is null and not is_anonymous;
 update public.tracks t set cover_url=coalesce(m.cover,t.cover_url),deezer_id=coalesce(m.deezer,t.deezer_id),updated_at=now()
 from jsonb_to_recordset(convert_from(decode('${payload}','base64'),'UTF8')::jsonb) as m(spotify text,deezer text,cover text)
 where t.owner_id=owner_uuid and t.spotify_id=m.spotify;
 get diagnostics edited = row_count;
 if edited <> ${rows.length} then raise exception 'Unexpected match count'; end if;
end $save$;`;
await fs.writeFile(local + "catalog.sql", sql, { mode: 0o600 });
await fs.writeFile(
  local + "coverage.csv",
  "\ufeff" +
    Papa.unparse(
      rows.map(({ spotify, deezer, cover }, i) => ({
        Плейлист: songs[i].list_name,
        Трек: songs[i].title,
        Исполнитель: songs[i].artists.join(", "),
        Spotify: sp[spotify].cover
          ? "https://open.spotify.com/track/" + spotify
          : "",
        "Deezer (ISRC)": deezer ? "https://www.deezer.com/track/" + deezer : "",
        "Кандидат Audius":
          au.find((a) => a.id === spotify && a.listed)?.candidate ?? "",
        Обложка: cover || "",
      })),
      { escapeFormulae: true },
    ),
);
console.log({
  checked: rows.length,
  spotify: rows.filter((r) => sp[r.spotify].cover).length,
  deezer: rows.filter((r) => r.deezer).length,
  covers: rows.filter((r) => r.cover).length,
  unique: new Set(rows.map((r) => r.cover).filter(Boolean)).size,
});
