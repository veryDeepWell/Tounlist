alter table public.tracks
  add column audius_candidate text
  check (audius_candidate ~ '^[A-Za-z0-9_-]{1,64}$');
