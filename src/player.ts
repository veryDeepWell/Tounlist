export type Track = {
  title: string;
  artist: string;
  url: string;
  personal?: boolean;
  localFile?: File;
  cover?: string | null;
  album?: string;
  source?: string;
  recordingId?: string;
  alternatives?: { source: string; url: string }[];
};
export const samples: Track[] = [
  "The Fox and the Grapes",
  "The Goose That Laid the Golden Eggs",
  "The Cat and the Mice",
].map((title, i) => ({
  title,
  artist: "LibriVox · " + (i === 2 ? "Kristin LeMoine" : "Joplin James"),
  url:
    "https://archive.org/download/aesop_fables_volume_one_librivox/fables_01_0" +
    (i + 1) +
    "_aesop.mp3",
}));
export function parseSource(value: string): Track {
  const u = new URL(value);
  if (u.protocol !== "https:" || u.username || u.password) throw Error();
  return {
    title: decodeURIComponent(u.pathname.split("/").pop() || "Прямой эфир"),
    artist: u.hostname,
    url: u.href,
  };
}
export function clock(n: number) {
  return Number.isFinite(n) && n >= 0
    ? Math.floor(n / 60) + ":" + String(Math.floor(n % 60)).padStart(2, "0")
    : "–:––";
}
export function nextIndex(i: number, size: number) {
  return i + 1 < size ? i + 1 : null;
}

export function seekAction(
  time: number,
  duration: number,
  paused: boolean,
  hasNext: boolean,
) {
  if (!Number.isFinite(time) || !Number.isFinite(duration) || duration <= 0)
    return null;
  const target = Math.min(duration, Math.max(0, time));
  // The range control rounds to tenths of a second.
  return !paused && hasNext && target >= duration - 0.1 ? "next" : target;
}
