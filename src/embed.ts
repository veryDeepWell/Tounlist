import { extraPlayer } from "./moreSources";
export type Entry = {
  id: string;
  title: string;
  artist: string;
  cover?: string | null;
  choices?: { label: string; embed: string; detail?: string }[];
  embed: string;
  label: string;
  duration: number;
};
export type Session = { items: Entry[]; index: number; compact: boolean };
type SpotifyEvent = {
  data: {
    playingURI?: string;
    isPaused: boolean;
    isBuffering: boolean;
    position: number;
    duration: number;
  };
};
type SpotifyController = {
  loadUri: (uri: string) => void;
  togglePlay: () => void;
  addListener: (name: string, fn: (event: SpotifyEvent) => void) => void;
  play: () => void;
  destroy: () => void;
};
type SpotifyAPI = {
  createController: (
    el: HTMLElement,
    options: { width: number; height: number; uri: string },
    cb: (control: SpotifyController) => void,
  ) => void;
};
type SoundCloudWidget = {
  setVolume: (volume: number) => void;
  toggle: () => void;
  bind: (name: string, cb: () => void) => void;
  unbind: (name: string) => void;
  play: () => void;
};
type SoundCloudAPI = {
  Widget: ((iframe: HTMLIFrameElement) => SoundCloudWidget) & {
    Events: Record<string, string>;
  };
};
declare global {
  interface Window {
    onSpotifyIframeApiReady?: (api: SpotifyAPI) => void;
    SC?: SoundCloudAPI;
  }
}
let spotify: Promise<SpotifyAPI> | undefined;
let soundcloud: Promise<SoundCloudAPI> | undefined;
function load<T>(
  src: string,
  init: (done: (api: T) => void, script: HTMLScriptElement) => void,
) {
  return new Promise<T>((resolve, reject) => {
    const script = document.createElement("script");
    const timer = setTimeout(() => reject(Error("timeout")), 8000);
    script.async = true;
    script.src = src;
    script.referrerPolicy = "no-referrer";
    script.onerror = () => {
      clearTimeout(timer);
      reject(Error("offline"));
    };
    init((api) => {
      clearTimeout(timer);
      resolve(api);
    }, script);
    document.head.append(script);
  });
}
function spotifyAPI() {
  return (spotify ??= load<SpotifyAPI>(
    "https://open.spotify.com/embed/iframe-api/v1",
    (done) => {
      window.onSpotifyIframeApiReady = done;
    },
  ));
}
function scAPI() {
  return (soundcloud ??= load<SoundCloudAPI>(
    "https://w.soundcloud.com/player/api.js",
    (done, script) => {
      script.onload = () => {
        if (window.SC) done(window.SC);
      };
    },
  ));
}
// The widget may play a shorter preview and reset the cursor on completion.
export function endDetector(uri: string, expected: number) {
  let progressed = false,
    finished = false,
    last = 0;
  return (data: SpotifyEvent["data"]) => {
    if (
      finished ||
      (data.playingURI && data.playingURI !== uri) ||
      data.isBuffering ||
      !Number.isFinite(data.position) ||
      data.position < 0
    )
      return false;
    if (data.duration > 0 && Number.isFinite(data.duration))
      expected = data.duration;
    const length = expected;
    if (!length || length < 1000) return false;
    const reset =
      data.isPaused &&
      data.position === 0 &&
      last >= length - 1500 &&
      last <= length + 500;
    if (!data.isPaused && data.position > 0) progressed = true;
    last = data.position;
    if (
      progressed &&
      (reset ||
        ((data.isPaused
          ? data.position >= length - 350
          : data.position >= length) &&
          data.position <= length + 1000))
    ) {
      finished = true;
      return true;
    }
    return false;
  };
}
export function attach(
  host: HTMLElement,
  item: Entry,
  finish: () => void,
  manual: boolean,
  controls: (toggle: (() => void) | null) => void,
  playing: (state: boolean) => void,
  duration: (ms: number) => void,
  reuse: (load: ((next: Entry) => void) | null) => void,
  gain: (set: (volume: number) => void) => void,
) {
  let alive = true,
    failed = false,
    cleanup = () => {},
    timer: number | undefined;
  const isSpotify = item.embed.startsWith("spotify:");
  const isHear = /^hearthis:[1-9]\d{0,14}$/.test(item.embed);
  const isDeezer = item.embed.startsWith("deezer:");
  const extra = extraPlayer(item.embed);
  function frame() {
    const iframe = document.createElement("iframe");
    iframe.title = item.label;
    iframe.allow = "autoplay; encrypted-media; fullscreen; picture-in-picture";
    iframe.src = isHear
      ? "https://hearthis.at/embed/" +
        item.embed.slice(9) +
        "/transparent_black/"
      : extra
        ? extra.src
        : isDeezer
          ? "https://widget.deezer.com/widget/dark/track/" +
            encodeURIComponent(item.embed.slice(7))
          : isSpotify
            ? "https://open.spotify.com/embed/track/" +
              encodeURIComponent(item.embed.slice(8))
            : "https://w.soundcloud.com/player/?auto_play=false&url=" +
              encodeURIComponent(item.embed);
    host.replaceChildren(iframe);
    return iframe;
  }
  function fallback() {
    if (!alive || failed) return;
    failed = true;
    reuse(null);
    controls(null);
    clearTimeout(timer);
    cleanup();
    cleanup = () => {};
    frame();
  }
  async function connect() {
    if (manual || isHear || isDeezer || extra) {
      frame();
      return;
    }
    if (isSpotify) {
      const api = await spotifyAPI();
      if (!alive) return;
      const target = document.createElement("div");
      host.replaceChildren(target);
      let uri = "spotify:track:" + item.embed.slice(8);
      let end = endDetector(uri, item.duration);
      timer = window.setTimeout(fallback, 9000);
      api.createController(
        target,
        { width: host.clientWidth || 320, height: 152, uri },
        (c) => {
          if (!alive || failed) {
            c.destroy();
            return;
          }
          const current = () => alive && cleanup === dispose;
          function dispose() {
            c.destroy();
          }
          cleanup = dispose;
          c.addListener("ready", () => {
            if (!current()) return;
            clearTimeout(timer);
            const iframe = host.querySelector("iframe");
            if (iframe) iframe.title = "Spotify";
            controls(() => c.togglePlay());
            reuse((next) => {
              item = next;
              uri = "spotify:track:" + next.embed.slice(8);
              end = endDetector(uri, next.duration);
              c.loadUri(uri);
              c.play();
            });
            c.play();
          });
          c.addListener("playback_started", () => {
            if (current()) playing(true);
          });
          c.addListener("playback_update", (e) => {
            if (
              !current() ||
              !e.data ||
              (e.data.playingURI && e.data.playingURI !== uri)
            )
              return;
            if (Number.isFinite(e.data.duration) && e.data.duration > 0)
              duration(e.data.duration);
            playing(!e.data.isPaused);
            if (end(e.data)) finish();
          });
        },
      );
    } else {
      const iframe = frame();
      const sc = await scAPI();
      if (!alive) return;
      const w = sc.Widget(iframe),
        events = sc.Widget.Events;
      w.bind(events.READY, () => {
        if (alive) {
          controls(() => w.toggle());
          gain((value) => w.setVolume(Math.round(value * 100)));
          w.play();
        }
      });
      w.bind(events.PLAY, () => {
        if (alive) playing(true);
      });
      w.bind(events.PAUSE, () => {
        if (alive) playing(false);
      });
      w.bind(events.FINISH, () => {
        if (alive) {
          playing(false);
          finish();
        }
      });
      cleanup = () => {
        w.unbind(events.READY);
        w.unbind(events.PLAY);
        w.unbind(events.PAUSE);
        w.unbind(events.FINISH);
      };
    }
  }
  connect().catch(() => {
    if (isSpotify) fallback();
  });
  return () => {
    alive = false;
    clearTimeout(timer);
    cleanup();
    host.replaceChildren();
  };
}
