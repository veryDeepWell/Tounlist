alter table public.tracks
  add column cover_url text check (length(cover_url) <= 512 and cover_url ~ '^https://(cdn-images[.]dzcdn[.]net/images/cover/|i[.]scdn[.]co/image/|image-cdn-[a-z]+[.]spotifycdn[.]com/image/)[a-zA-Z0-9/_.-]+$'),
  add column deezer_id text check (deezer_id ~ '^[1-9][0-9]{0,15}$'),
  add column preferred_source text check (preferred_source in ('direct','audius','soundcloud','jamendo','spotify','deezer'));

grant update (preferred_source) on public.tracks to authenticated;
create policy choose_track_source on public.tracks for update to authenticated
  using (owner_id = (select auth.uid()))
  with check (owner_id = (select auth.uid()));
