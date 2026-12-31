import fs from "node:fs/promises";
import { archive, local } from "./archive.mjs";

const rows = await archive();
const ids = new Set(rows.map((r) => r.spotify_id));
console.log(
  "Preview",
  Object.fromEntries(
    [...new Set(rows.map((r) => r.list_name))].map((n) => [
      n,
      rows.filter((r) => r.list_name === n).length,
    ]),
  ),
  ids.size,
  "distinct IDs",
);
if (!process.argv.includes("--prepare")) process.exit(0);
if (ids.size !== 322 || rows.length !== 322)
  throw Error("Archive changed. Review first.");
// Encode only whitelisted fields. No untrusted text is interpolated as SQL.
const encoded = Buffer.from(JSON.stringify(rows)).toString("base64");
const sql = `do $import$
declare
  owner_uuid uuid;
  imported integer;
begin
  if (select count(*) from auth.users) <> 1 then
    raise exception 'Expected one account';
  end if;
  select id into strict owner_uuid from auth.users where email_confirmed_at is not null and deleted_at is null and not is_anonymous;
  create temporary table incoming on commit drop as
    select * from jsonb_to_recordset(convert_from(decode('${encoded}','base64'),'UTF8')::jsonb)
      as r(spotify_id text,artists text[],title text,album text,duration_ms int,isrc text,release_date text,genres text[],explicit boolean,label text,audio_features jsonb,added_at timestamptz,list_name text,ordinal int);
  insert into public.tracks(owner_id,spotify_id,artists,title,album,duration_ms,isrc,release_date,genres,explicit,label,audio_features)
    select owner_uuid,spotify_id,artists,title,album,duration_ms,isrc,release_date,genres,explicit,label,audio_features from incoming
    on conflict(owner_id,spotify_id) do nothing;
  insert into public.playlists(owner_id,name,import_key)
    select distinct owner_uuid,list_name,'spotify:'||list_name from incoming
    on conflict(owner_id,import_key) do nothing;
  insert into public.playlist_tracks(owner_id,playlist_id,track_id,position,added_at)
    select owner_uuid,p.id,t.id,i.ordinal,i.added_at from incoming i
    join public.playlists p on p.owner_id=owner_uuid and p.import_key='spotify:'||i.list_name
    join public.tracks t on t.owner_id=owner_uuid and t.spotify_id=i.spotify_id
    on conflict(owner_id,playlist_id,position) do nothing;
  select count(*) into imported from incoming i
    join public.playlists p on p.owner_id=owner_uuid and p.import_key='spotify:'||i.list_name
    join public.tracks t on t.owner_id=owner_uuid and t.spotify_id=i.spotify_id
    join public.playlist_tracks pt on pt.owner_id=owner_uuid and pt.playlist_id=p.id and pt.track_id=t.id and pt.position=i.ordinal and pt.added_at=i.added_at;
  if imported <> ${rows.length} then raise exception 'Playlist conflict, aborting import'; end if;
end $import$;`;
await fs.mkdir(local, { recursive: true });
await fs.writeFile(local + "import.sql", sql, { mode: 0o600 });
console.log("Prepared private/import.sql. Run only on the approved project.");
