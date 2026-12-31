begin;

create table public.tracks (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  spotify_id text check (spotify_id ~ '^[A-Za-z0-9]{22}$'),
  title text not null check (length(trim(title)) > 0),
  artists text[] not null check (cardinality(artists) > 0),
  album text not null,
  duration_ms integer not null check (duration_ms > 0),
  isrc text,
  release_date text,
  genres text[],
  explicit boolean,
  label text,
  audio_features jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (owner_id, id),
  unique (owner_id, spotify_id)
);

create table public.playlists (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  name text not null,
  import_key text,
  created_at timestamptz not null default now(),
  unique (owner_id, id),
  unique (owner_id, import_key)
);

create table public.playlist_tracks (
  owner_id uuid not null,
  playlist_id uuid not null,
  track_id uuid not null,
  position integer not null check (position >= 1),
  added_at timestamptz,
  primary key (owner_id, playlist_id, position),
  foreign key (owner_id, playlist_id) references public.playlists(owner_id, id) on delete cascade,
  foreign key (owner_id, track_id) references public.tracks(owner_id, id) on delete cascade
);
create index playlist_tracks_track on public.playlist_tracks(owner_id,track_id);

create table public.track_sources (
  owner_id uuid not null default auth.uid(),
  track_id uuid not null,
  provider text not null check (provider in ('audius','direct')),
  external_id text not null check (
    (provider='audius' and external_id ~ '^[a-zA-Z0-9_-]{1,64}$')
    or (provider='direct' and length(external_id)<=2048 and external_id ~ '^https://[^/@?#[:space:]]+/[^?#[:space:]]+$')
  ),
  confirmed_at timestamptz not null default now(),
  primary key (owner_id,track_id,provider),
  foreign key (owner_id,track_id) references public.tracks(owner_id,id) on delete cascade
);

alter table public.tracks enable row level security;
alter table public.playlists enable row level security;
alter table public.playlist_tracks enable row level security;
alter table public.track_sources enable row level security;
revoke all on public.tracks,public.playlists,public.playlist_tracks,public.track_sources from public,anon,authenticated;
grant select on public.tracks,public.playlists,public.playlist_tracks,public.track_sources to authenticated;
grant insert (owner_id,track_id,provider,external_id), update (external_id), delete on public.track_sources to authenticated;

create policy read_tracks on public.tracks for select to authenticated using (owner_id=(select auth.uid()));
create policy read_playlists on public.playlists for select to authenticated using (owner_id=(select auth.uid()));
create policy read_positions on public.playlist_tracks for select to authenticated using (owner_id=(select auth.uid()));
create policy own_sources on public.track_sources for all to authenticated
  using (owner_id=(select auth.uid())) with check (owner_id=(select auth.uid()));

commit;
