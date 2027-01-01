import type { Recording, Link } from "./remote";
export type Provider = Link["provider"] | "spotify" | "deezer";
export type Option = {
  provider: Provider;
  label: string;
  reason: string;
  link?: Link;
  page?: string;
  embed?: string;
};
export function rank(song: Recording, links: Link[]): Option[] {
  const options: Option[] = [];
  const find = (p: Provider) =>
    links.find((l) => l.track_id === song.id && l.provider === p);
  const direct = find("direct"),
    audius = find("audius"),
    sc = find("soundcloud"),
    jam = find("jamendo");
  if (direct)
    options.push({
      provider: "direct",
      label: "Прямая ссылка",
      reason: "В очереди · выбрано вами",
      link: direct,
    });
  if (audius)
    options.push({
      provider: "audius",
      label: "Audius",
      reason: "В очереди · подтверждено вами",
      link: audius,
    });
  if (sc)
    options.push({
      provider: "soundcloud",
      label: "SoundCloud",
      reason: "Виджет · ваша привязка",
      embed: sc.external_id,
      page: sc.external_id,
    });
  if (jam)
    options.push({
      provider: "jamendo",
      label: "Jamendo",
      reason: "Сайт · ваша привязка",
      page: "https://www.jamendo.com/track/" + jam.external_id,
    });
  if (song.spotify_id)
    options.push({
      provider: "spotify",
      label: "Spotify",
      reason: "Виджет · исходный ID · возможен фрагмент",
      embed: "spotify:" + song.spotify_id,
      page: "https://open.spotify.com/track/" + song.spotify_id,
    });
  if (song.deezer_id)
    options.push({
      provider: "deezer",
      label: "Deezer",
      reason: "Виджет · возможен фрагмент",
      embed: "deezer:" + song.deezer_id,
      page: "https://www.deezer.com/track/" + song.deezer_id,
    });
  return options;
}
export function chosen(song: Recording, options: Option[]) {
  return (
    options.find((o) => o.provider === song.preferred_source) ?? options[0]
  );
}
