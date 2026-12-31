import fs from "node:fs/promises";
import { archive, local } from "./archive.mjs";
const songs = await archive();
const results = JSON.parse(await fs.readFile(local + "audius.json", "utf8"));
const matches = results.filter((r) => r.listed && r.likely && !r.error);
if (
  !matches.length ||
  matches.some(
    (r) =>
      !songs.some(
        (s) =>
          s.spotify_id === r.id &&
          s.title === r.title &&
          s.artists[0] === r.artist,
      ) || !/^[a-zA-Z0-9_-]{1,64}$/.test(r.candidate),
  )
)
  throw Error("Review benchmark first");
const payload = Buffer.from(
  JSON.stringify(matches.map((r) => ({ spotify: r.id, audius: r.candidate }))),
).toString("base64");
const sql = `do $save$
declare owner_uuid uuid; edited integer;
begin
 select id into strict owner_uuid from auth.users where email_confirmed_at is not null and deleted_at is null and not is_anonymous;
 update public.tracks t set audius_candidate=m.audius,updated_at=now()
 from jsonb_to_recordset(convert_from(decode('${payload}','base64'),'UTF8')::jsonb) as m(spotify text,audius text)
 where t.owner_id=owner_uuid and t.spotify_id=m.spotify and (t.audius_candidate is null or t.audius_candidate=m.audius);
 get diagnostics edited = row_count;
 if edited <> ${matches.length} then raise exception 'Unexpected match count'; end if;
end $save$;`;
await fs.writeFile(local + "candidates.sql", sql, { mode: 0o600 });
console.log("Prepared candidate IDs", matches.length);
