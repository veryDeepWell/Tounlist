alter table public.track_sources
  drop constraint track_sources_provider_check,
  drop constraint track_sources_check,
  add constraint track_sources_provider_check check (provider in ('audius','direct','soundcloud','jamendo')),
  add constraint track_sources_check check (
    (provider='audius' and external_id ~ '^[a-zA-Z0-9_-]{1,64}$')
    or (provider='direct' and length(external_id)<=2048 and external_id ~ '^https://[^/@?#[:space:]]+/[^?#[:space:]]+$')
    or (provider='soundcloud' and external_id ~ '^https://soundcloud[.]com/[a-zA-Z0-9_-]{1,100}/[a-zA-Z0-9_-]{1,200}$')
    or (provider='jamendo' and external_id ~ '^[1-9][0-9]{0,11}$')
  );
