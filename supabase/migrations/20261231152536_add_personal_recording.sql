begin;
-- For a manually entered track, duration may be unknown until a source is chosen.
alter table public.tracks alter column duration_ms drop not null;

create function public.save_recording(
  p_title text, p_artist text, p_duration integer default null,
  p_spotify text default null, p_cover text default null,
  p_playlist uuid default null, p_candidate text default null, p_existing uuid default null
) returns uuid language plpgsql security definer set search_path = '' as $$
declare
  who uuid := auth.uid();
  target uuid;
begin
  if who is null then raise exception 'Sign in required'; end if;
  if p_title is null or length(trim(p_title)) not between 1 and 500
    or p_artist is null or length(trim(p_artist)) not between 1 and 500
    or (p_duration is not null and p_duration <= 0)
    or (p_spotify is not null and p_spotify !~ '^[A-Za-z0-9]{22}$')
    or (p_candidate is not null and p_candidate !~ '^[a-zA-Z0-9_-]{1,64}$')
  then raise exception 'Invalid metadata'; end if;
  -- Serialize additions by account, including duplicate checks and appends.
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(who::text,0));
  if p_playlist is not null and not exists
    (select 1 from public.playlists where owner_id=who and id=p_playlist)
  then raise exception 'Playlist unavailable'; end if;
  if p_existing is not null then
    select id into strict target from public.tracks where owner_id=who and id=p_existing;
  elsif p_spotify is not null then
    select id into target from public.tracks where owner_id=who and spotify_id=p_spotify;
  else
    select id into target from public.tracks where owner_id=who
      and lower(title)=lower(trim(p_title)) and lower(artists[1])=lower(trim(p_artist))
      and (p_duration is null or duration_ms is null or abs(duration_ms-p_duration)<=1000)
      order by created_at limit 1;
  end if;
  if target is null then
    insert into public.tracks(owner_id,title,artists,album,duration_ms,spotify_id,cover_url,audius_candidate)
      values(who,trim(p_title),array[trim(p_artist)],'',p_duration,p_spotify,p_cover,p_candidate)
      returning id into target;
  elsif p_candidate is not null then
    update public.tracks set audius_candidate=p_candidate,updated_at=now()
      where owner_id=who and id=target and audius_candidate is null;
  end if;
  if p_playlist is not null and not exists
    (select 1 from public.playlist_tracks where owner_id=who and playlist_id=p_playlist and track_id=target)
  then
    insert into public.playlist_tracks(owner_id,playlist_id,track_id,position,added_at)
      select who,p_playlist,target,coalesce(max(position),0)+1,now()
      from public.playlist_tracks where owner_id=who and playlist_id=p_playlist;
  end if;
  return target;
end $$;
revoke all on function public.save_recording(text,text,integer,text,text,uuid,text,uuid) from public,anon;
grant execute on function public.save_recording(text,text,integer,text,text,uuid,text,uuid) to authenticated;
commit;
