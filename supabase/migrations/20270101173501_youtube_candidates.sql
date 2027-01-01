alter table public.tracks
  add column youtube_candidate text
  check (youtube_candidate ~ '^[A-Za-z0-9_-]{11}$');
