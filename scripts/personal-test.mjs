// Isolated UI contract test. No requests are sent to Auth, Postgres or providers.
import { chromium, expect } from "@playwright/test";
import { preview } from "vite";
const origin = "http://127.0.0.1:4197";
const server = await preview({
  preview: { host: "127.0.0.1", port: 4197, strictPort: true },
});
let browser;
try {
  browser = await chromium.launch({ channel: "msedge" });
  const page = await browser.newPage({
    serviceWorkers: "block",
    viewport: { width: 375, height: 812 },
  });
  const user = {
    id: "00000000-0000-4000-8000-000000000001",
    email: "test@example.invalid",
  };
  const song = {
    id: "song",
    youtube_candidate: "Test0000003",
    title: "Test title",
    artists: ["Test artist"],
    album: "Test album",
    duration_ms: 98000,
    audius_candidate: "testId",
    spotify_id: "a".repeat(22),
    cover_url: "./art2.png",
    deezer_id: "123",
  };
  const responses = {
    tracks: [
      song,
      {
        ...song,
        id: "next",
        youtube_candidate: "Test0000004",
        title: "Next title",
        spotify_id: "b".repeat(22),
        audius_candidate: null,
      },
    ],
    playlists: [{ id: "p", name: "Test list" }],
    playlist_tracks: [{ track_id: "song", playlist_id: "p", position: 1 }],
    track_sources: [],
  };
  const errors = [];
  let rejectFirst = true;
  let archiveStatus = 200,
    searches = 0;
  page.on("pageerror", (err) => errors.push(err.message));
  await page.route("**/*", async (r) => {
    const req = r.request(),
      url = new URL(req.url());
    if (url.origin === origin) return r.continue();
    const reply = (json) =>
      r.fulfill({ json, headers: { "Access-Control-Allow-Origin": origin } });
    if (url.pathname === "/auth/v1/token")
      return reply({
        user,
        access_token: "test-session",
        refresh_token: "test-refresh",
        expires_in: 3600,
        token_type: "bearer",
      });
    if (url.pathname === "/auth/v1/logout") return reply({});
    if (url.pathname === "/iframe_api")
      return r.fulfill({
        contentType: "application/javascript",
        body: `
      window.YT={Player:class {
        constructor(node,{videoId,events}){
          this.frame=document.createElement("iframe")
          this.events=events
          node.replaceWith(this.frame)
          this.frame.src="https://www.youtube.com/embed/"+videoId
          window.testYouTubeEnd=()=>events.onStateChange({data:0})
          events.onReady({target:this})
        }
        getIframe(){return this.frame}
        setVolume(level){this.frame.dataset.volume=level}
        playVideo(){this.events.onStateChange({data:1})}
        loadVideoById(id){this.frame.src="https://www.youtube.com/embed/"+id;this.playVideo()}
        destroy(){this.frame.remove()}
      }}
      window.onYouTubeIframeAPIReady()
    `,
      });
    if (url.hostname === "www.youtube.com" || url.pathname === "/embed/demo")
      return r.fulfill({ contentType: "text/html", body: "test embed" });
    if (url.hostname === "open.audio" && url.pathname === "/api/v2/tracks/")
      return reply({
        results:
          url.searchParams.get("q") === "New song"
            ? [
                {
                  id: 123,
                  title: "New song CC0",
                  is_local: true,
                  is_playable: true,
                  content_category: "music",
                  license: "cc0-1.0",
                  listen_url:
                    "/api/v2/listen/12345678-abcd-4567-abcd-123456789abc/",
                  artist_credit: [{ credit: "Artist" }],
                  uploads: [
                    { is_local: true, mimetype: "audio/ogg", duration: 92 },
                  ],
                },
              ]
            : [],
      });
    if (url.hostname === "api-v2.hearthis.at")
      return reply([
        {
          id: "123",
          title: "Example",
          user: { username: "test" },
          duration: "92",
          private: "0",
          is_live: false,
          fan_exclusive_play: 0,
        },
      ]);
    if (url.hostname === "hearthis.at")
      return r.fulfill({ contentType: "text/html", body: "test embed" });
    if (url.hostname === "api.jamendo.com")
      return reply(
        url.searchParams.get("client_id") === "demo"
          ? {
              headers: { status: "success" },
              results: [{ name: "Example Jam", id: 12 }],
            }
          : { headers: { status: "failed", code: 11 } },
      );
    if (url.hostname === "vocadb.net")
      return reply({
        items: [
          {
            id: 12,
            name: "Demo",
            webLinks: [{ url: "https://artist.bandcamp.com/track/demo" }],
            pvs: [
              {
                service: "SoundCloud",
                pvType: "Original",
                url: "http://soundcloud.com/test/track",
              },
              { service: "Youtube", pvType: "Original", pvId: "Test0000001" },
            ],
          },
        ],
      });
    if (url.hostname === "api.openverse.org")
      return reply({
        results: [
          {
            title: "Piano",
            license: "cc0",
            url: "https://cdn.freesound.org/previews/test.mp3",
            foreign_landing_url: "https://freesound.org/people/demo/",
          },
        ],
      });
    if (url.hostname === "widget.deezer.com")
      return r.fulfill({ contentType: "text/html", body: "test embed" });
    if (url.hostname === "commons.wikimedia.org") {
      if (url.pathname === "/w/rest.php/v1/search/page")
        return reply({ pages: [{ id: 123, key: "File:Song.ogg" }] });
      return reply({
        query: {
          pages: [
            {
              pageid: 123,
              title: "File:Song.ogg",
              imageinfo: [
                {
                  mime: "audio/ogg",
                  url: "https://upload.wikimedia.org/wikipedia/commons/a/a2/Song.ogg?utm_source=demo",
                  extmetadata: {
                    License: { value: "cc0" },
                    LicenseShortName: { value: "CC0" },
                  },
                },
              ],
            },
          ],
        },
      });
    }
    if (url.pathname === "/metadata/demo")
      return reply({
        metadata: {
          identifier: "demo",
          mediatype: "audio",
          licenseurl: "https://creativecommons.org/publicdomain/zero/1.0/",
        },
        files: [{ name: "Demo.mp3" }, { name: "private.mp3", private: true }],
      });
    if (url.pathname === "/oembed") {
      expect(url.searchParams.get("url")).toBe(
        "https://open.spotify.com/track/" + "c".repeat(22),
      );
      return reply({ title: "New song" });
    }
    if (url.pathname === "/advancedsearch.php") {
      searches++;
      if (archiveStatus !== 200)
        return r.fulfill({
          status: archiveStatus,
          headers: { "Access-Control-Allow-Origin": origin },
        });
      return reply({
        response: {
          docs: [
            {
              identifier: "demo",
              title: "Archive result",
              licenseurl: "https://creativecommons.org/publicdomain/zero/1.0/",
            },
          ],
        },
      });
    }
    if (url.pathname === "/v1/tracks/search")
      return reply({
        data: [
          ...Array.from({ length: 11 }, (_, i) => ({
            id: "other" + i,
            title: "Alternate " + i,
            user: { name: "Other" },
            duration: 130,
          })),
          {
            id: "fresh",
            title: "New song",
            user: { name: "Artist" },
            duration: 92,
            is_available: true,
            is_streamable: true,
            is_stream_gated: false,
            access: { stream: true },
          },
        ],
      });
    if (url.pathname === "/rest/v1/rpc/save_recording") {
      const body = req.postDataJSON();
      expect(body.p_candidate).toBe("fresh");
      expect(body.p_playlist).toBe("p");
      responses.tracks.push({
        ...song,
        id: "fresh",
        spotify_id: body.p_spotify,
        youtube_candidate: null,
        title: body.p_title,
        artists: [body.p_artist],
        duration_ms: body.p_duration,
        audius_candidate: body.p_candidate,
      });
      responses.playlist_tracks.push({
        track_id: "fresh",
        playlist_id: "p",
        position: 2,
      });
      return reply("fresh");
    }
    if (
      url.hostname === "example.invalid" ||
      url.pathname === "/v1/tracks/testId/stream"
    )
      return r.fulfill({ status: 404 });
    if (url.pathname === "/embed/iframe-api/v1")
      return r.fulfill({
        contentType: "application/javascript",
        body: `
      window.onSpotifyIframeApiReady({createController(node,{uri},callback){
        const element=document.createElement("iframe")
        element.src="https://open.spotify.com/embed/track/"+uri.split(":")[2]
        node.replaceWith(element)
        const listeners={}
        let paused=true
        callback({loadUri(next){uri=next;element.dataset.uri=next;delete element.dataset.started},addListener:(key,fn)=>listeners[key]=fn,play(){element.dataset.started="yes";paused=false;listeners.playback_started()},togglePlay(){paused=!paused;listeners.playback_update({data:{isPaused:paused,playingURI:uri,position:500,duration:98000}})},destroy(){element.remove()}})
        window.testPreviewEnd=()=>[29500,0].forEach(position=>listeners.playback_update({data:{position,playingURI:uri,duration:30000,isPaused:!position}}))
        window.testFinish=()=>[300,98000,98000].forEach(position=>listeners.playback_update({data:{position,playingURI:uri,duration:98000,isPaused:position===98000}}))
        window.testPreview=()=>listeners.playback_update({data:{position:200,duration:30000,playingURI:uri,isPaused:false}})
        listeners.ready()
      }})
    `,
      });
    if (url.pathname === "/player/api.js")
      return r.fulfill({
        contentType: "application/javascript",
        body: `
    window.SC={Widget:Object.assign(frame=>({
      bind(k,cb){if(k==="ready")cb();if(k==="finish")window.testFinish=cb},
      unbind(){},setVolume(v){frame.dataset.volume=v},play(){frame.dataset.started="yes"},toggle(){frame.dataset.toggle="yes"}
    }),{Events:{READY:"ready",FINISH:"finish",PLAY:"play",PAUSE:"pause"}})}
    `,
      });
    if (
      url.hostname === "open.spotify.com" ||
      url.hostname === "w.soundcloud.com"
    )
      return r.fulfill({ contentType: "text/html", body: "test embed" });
    if (url.pathname === "/v1/tracks/fresh/stream")
      return r.fulfill({ status: 404 });
    if (url.pathname === "/v1/tracks/fresh")
      return reply({
        data: {
          id: "fresh",
          title: "New song",
          user: { name: "Artist" },
          duration: 92,
          is_available: true,
          is_streamable: true,
          is_stream_gated: false,
          access: { stream: true },
        },
      });
    if (url.pathname === "/v1/tracks/testId")
      return reply({
        data: {
          id: "testId",
          title: song.title,
          user: { name: "Test artist" },
          duration: 98,
          is_available: true,
          is_streamable: true,
          is_stream_gated: false,
          access: { stream: true },
        },
      });
    if (url.pathname.startsWith("/rest/v1/")) {
      const key = url.pathname.split("/").pop();
      if (key === "tracks" && req.method() === "PATCH") {
        song.preferred_source = req.postDataJSON().preferred_source;
        return reply({ id: song.id });
      }
      if (key === "track_sources" && req.method() === "POST") {
        const link = req.postDataJSON();
        expect(link.owner_id).toBe(user.id);
        expect(link.external_id).toBe(
          {
            audius: link.track_id === "fresh" ? "fresh" : "testId",
            soundcloud: "https://soundcloud.com/test/track",
            jamendo: "123",
          }[link.provider],
        );
        if (link.track_id === "fresh" && rejectFirst) {
          rejectFirst = false;
          return r.fulfill({
            status: 403,
            json: { message: "test" },
            headers: { "Access-Control-Allow-Origin": origin },
          });
        }
        responses.track_sources.push(link);
        return reply({ track_id: "song" });
      }
      return reply(responses[key]);
    }
    errors.push(url.pathname);
    return r.abort();
  });
  await page.goto(origin);
  const button = (name) => page.getByRole("button", { name, exact: true });
  await page.setViewportSize({ width: 1366, height: 830 });
  const volume = page.getByLabel("Громкость", { exact: true });
  const changeVolume = async (v) =>
    volume.evaluate((el, v) => {
      Object.getOwnPropertyDescriptor(
        HTMLInputElement.prototype,
        "value",
      ).set.call(el, String(v));
      el.dispatchEvent(new Event("input", { bubbles: true }));
    }, v);
  await changeVolume(0);
  await expect(page.locator("audio")).toHaveJSProperty("volume", 0);
  await page.reload();
  await expect(page.locator("audio")).toHaveJSProperty("volume", 0);
  await changeVolume(0.37);
  await page.reload();
  await expect(volume).toHaveValue("0.37");
  await expect(page.locator("audio")).toHaveJSProperty("volume", 0.37);
  await button("Аккаунт").click();
  await page.getByLabel("Электронная почта").fill(user.email);
  await page.getByLabel("Пароль").fill("offline-test-value");
  await button("Войти").click();
  await page.getByLabel("Источник", { exact: true }).selectOption("youtube");
  await expect(page.locator(".personal .song")).toHaveCount(2);
  await button("Слушать Test title").click();
  await expect(page.locator('iframe[title="YouTube"]')).toHaveAttribute(
    "src",
    "https://www.youtube.com/embed/Test0000003",
  );
  await expect(page.locator(".serviceHost iframe")).toHaveAttribute(
    "data-volume",
    "37",
  );
  await changeVolume(0.28);
  await page.evaluate(() => window.testYouTubeEnd());
  await expect(page.locator(".serviceHost iframe")).toHaveAttribute(
    "src",
    "https://www.youtube.com/embed/Test0000004",
  );
  await expect(page.locator(".serviceHost iframe")).toHaveAttribute(
    "data-volume",
    "28",
  );
  await button("К источникам").click();
  await page.getByLabel("Источник", { exact: true }).selectOption("");
  await button("Слушать Test title").click({ timeout: 8000 });
  await expect(page.locator('iframe[title="Spotify"]')).toBeVisible();
  const firstFrame = page.locator(".serviceHost iframe");
  await expect(firstFrame).toHaveAttribute("data-started", "yes");
  await firstFrame.evaluate((el) => (el.dataset.identity = "first"));
  await button("К трекам").click();
  await expect(firstFrame).toHaveAttribute("data-identity", "first");
  await button("Пауза онлайн").click();
  await button("Играть онлайн").click();
  await button("Очередь").click();
  await expect(
    page.getByText("Онлайн-очередь", { exact: false }),
  ).toBeVisible();
  await button("Развернуть").click();
  await page.evaluate(() => window.testPreview());
  await expect(
    page.getByText(/Возможен фрагмент · Spotify · 0:30/),
  ).toBeVisible();
  await page.evaluate(() => window.testFinish());
  await expect(page.locator(".serviceTitle h2")).toHaveText("Next title");
  await expect(firstFrame).toHaveAttribute("data-identity", "first");
  await expect(firstFrame).toHaveAttribute(
    "data-uri",
    "spotify:track:" + "b".repeat(22),
  );
  await expect(firstFrame).toHaveAttribute("data-started", "yes");
  await button("Предыдущий онлайн-трек").click();
  await expect(firstFrame).toHaveAttribute(
    "data-uri",
    "spotify:track:" + "a".repeat(22),
  );
  await page.evaluate(() => window.testPreviewEnd());
  await expect(page.locator(".serviceTitle h2")).toHaveText("Next title");
  await button("Предыдущий онлайн-трек").click();
  await expect(page.locator(".serviceTitle h2")).toHaveText("Test title");
  await button("Обычный виджет").click();
  await expect(firstFrame).not.toHaveAttribute("data-started", "yes");
  await button("Вернуть управление").click();
  await expect(firstFrame).toHaveAttribute("data-started", "yes");
  await page.setViewportSize({ width: 375, height: 812 });
  await button("К трекам").click();
  await page.getByRole("button", { name: /Test list/ }).click();
  await button("Слушать").click();
  await expect(page.locator('iframe[title="Spotify"]')).toBeVisible();
  await button("К трекам").click();
  await page
    .locator(".song")
    .getByText("Test title", { exact: true })
    .click({ timeout: 8000 });
  const group = async (name) =>
    page.locator(".sourceGroup summary").filter({ hasText: name }).click();
  await group("Jamendo");
  await expect(button("Искать в Jamendo")).toBeDisabled();
  await page.getByLabel("Jamendo Client ID").fill("invalid");
  await button("Искать в Jamendo").click();
  await expect(page.getByText(/Приложение приостановлено/)).toBeVisible();
  await page.getByLabel("Jamendo Client ID").fill("demo");
  await button("Искать в Jamendo").click();
  await expect(page.getByText("Example Jam ↗")).toBeVisible();
  await page.getByLabel("Jamendo Client ID").fill("");
  await group("Audius");
  await expect(button("Привязать Audius")).toBeEnabled();
  await expect(page.locator(".albumHead img")).toHaveAttribute(
    "src",
    "./art2.png",
  );
  await button("Открыть Spotify").click();
  await expect(page.locator('iframe[title="Spotify"]')).toBeVisible();
  await button("К источникам").click();
  await expect(page.locator(".sources details:not(.sourceGroup)")).toHaveCount(
    0,
  );
  await group("Автовыбор");
  await page.locator(".choice").filter({ hasText: "Deezer" }).click();
  await expect(page.getByText("Ваш выбор · Deezer")).toBeVisible();
  await button("Открыть Deezer").click();
  await expect(page.locator('iframe[title="Deezer"]')).toHaveAttribute(
    "src",
    "https://widget.deezer.com/widget/dark/track/123",
  );
  await button("К источникам").click();
  await button("Авто").click();
  await expect(page.getByText("Автовыбор · Spotify")).toBeVisible();
  await group("Привязки и настройки");
  for (const address of ["https://soundcloud.com/test/track", "123"]) {
    await page.getByLabel("Ссылка SoundCloud или ID Jamendo").fill(address);
    await button("Сохранить привязку").click();
    await expect(button("Отвязать")).toHaveCount(address === "123" ? 2 : 1);
  }
  await button("К списку").click();
  await expect(button("Слушать")).toBeVisible();
  await page.getByRole("button", { name: "Все", exact: true }).click();
  await button("Слушать Test title").click();
  await expect(page.locator('iframe[title="SoundCloud"]')).toHaveAttribute(
    "data-started",
    "yes",
  );
  await expect(page.locator('iframe[title="SoundCloud"]')).toHaveAttribute(
    "data-volume",
    "28",
  );
  await page.evaluate(() => window.testFinish());
  await expect(page.locator('iframe[title="Spotify"]')).toBeVisible();
  await button("Закрыть онлайн-плеер").click();
  await page.getByLabel("Источник", { exact: true }).selectOption("external");
  await page.getByText("Test title", { exact: true }).click();
  await group("Audius");
  await button("Привязать Audius").click({ timeout: 8000 });
  await expect(page.getByText("Источник сохранён в медиатеке")).toBeVisible();
  await button("К списку").click();
  await page.getByLabel("Источник", { exact: true }).selectOption("ready");
  await expect(button("Слушать")).toBeVisible();
  responses.track_sources.push({
    track_id: "song",
    provider: "direct",
    external_id: "https://example.invalid/broken.mp3",
  });
  await page.reload();
  await page
    .getByLabel("Источник", { exact: true })
    .selectOption("ready", { timeout: 8000 });
  await expect(page.getByText("Test title", { exact: true })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(
    375,
  );
  await button("Слушать").click();
  await page.locator("summary:visible").click();
  await expect(page.getByText(/Резервный источник · Audius/)).toHaveCount(1);
  await expect(page.getByText("Конец очереди")).toBeVisible();
  await button("Развернуть плеер").click();
  await expect(page.locator(".expanded .cover")).toHaveAttribute(
    "src",
    "./art2.png",
  );
  await button("Источники").click();
  await expect(page.getByText("Автовыбор · Прямая ссылка")).toBeVisible();
  await button("К списку").click();
  await button("＋ Добавить трек").click();
  await page
    .getByLabel("Ссылка Spotify")
    .fill("https://open.spotify.com/track/" + "c".repeat(22) + "?si=discard");
  await expect(page.getByLabel("Название", { exact: true })).toHaveValue(
    "New song",
  );
  await page.getByLabel("Исполнитель", { exact: true }).fill("Artist");
  await page.getByPlaceholder("3:45").fill("1:32");
  await page.getByLabel("Плейлист", { exact: true }).selectOption("p");
  await button("Найти источники").click();
  await expect(page.getByText(/вероятных открытых совпадений 1/)).toBeVisible();
  await button("Сохранить трек").click();
  await expect(page.locator(".albumHead h2")).toHaveText("New song");
  await expect(page.getByText("Song.ogg", { exact: true })).toBeHidden();
  if (process.env.SCAN_SCREENSHOT)
    await page.screenshot({ path: "private/menu.png" });
  await group("Audius");
  const visibleHits = page.locator(".sourceGroup[open] .result");
  await expect(visibleHits).toHaveCount(3);
  await button("Показать ещё · 9").click();
  await expect(visibleHits).toHaveCount(6);
  await group("Прямые варианты");
  await expect(page.getByText("Alternate 0", { exact: true })).toBeHidden();
  await expect(page.getByText("Song.ogg", { exact: true })).toBeVisible();
  await expect(page.getByText("Demo.mp3", { exact: true })).toBeVisible();
  await expect(button("Привязать поток")).toHaveCount(3);
  await expect(page.getByText("New song CC0", { exact: true })).toBeVisible();
  await button("Искать в open.audio").click();
  await expect(button("Искать в open.audio")).toBeEnabled();
  await expect(button("Привязать поток")).toHaveCount(3);
  await group("Internet Archive");
  await expect(page.getByText(/Archive result/)).toBeVisible();
  await button("Открыть в Archive").click();
  await expect(
    page.locator('iframe[title="Internet Archive"]'),
  ).toHaveAttribute("src", "https://archive.org/embed/demo");
  await button("К источникам").click();
  await group("hearthis.at");
  await button("Искать в hearthis.at").click();
  await button("Слушать в hearthis.at").click();
  await expect(page.locator('iframe[title="hearthis.at"]')).toHaveAttribute(
    "src",
    "https://hearthis.at/embed/123/transparent_black/",
  );
  await page
    .getByLabel("Сменить аудиоисточник")
    .selectOption("https://soundcloud.com/test/track");
  await expect(page.locator('iframe[title="SoundCloud"]')).toBeVisible();
  await button("Закрыть онлайн-плеер").click();
  await group("YouTube Music");
  await page
    .getByLabel("Ссылка YouTube или YouTube Music")
    .fill("https://music.youtube.com/watch?v=Test0000002&list=foo");
  await button("Открыть в плеере").click();
  await expect(page.locator('iframe[title="YouTube"]')).toHaveAttribute(
    "src",
    "https://www.youtube.com/embed/Test0000002",
  );
  await button("К источникам").click();
  await group("VocaDB");
  await expect(button("Смотреть на YouTube")).toBeVisible();
  await button("Искать в VocaDB").click();
  await expect(page.getByText("Bandcamp ↗")).toBeVisible();
  await button("Смотреть на YouTube").click();
  await expect(page.locator('iframe[title="YouTube"]')).toHaveAttribute(
    "src",
    "https://www.youtube.com/embed/Test0000001",
  );
  await button("К источникам").click();
  await group("Openverse");
  await expect(page.getByText(/· Превью/)).toBeVisible();
  await button("Искать в Openverse").click();
  await expect(button("Искать в Openverse")).toBeEnabled();
  await page.route("https://api.openverse.org/**", (r) =>
    r.fulfill({
      status: 429,
      headers: { "Access-Control-Allow-Origin": origin },
      json: { detail: "Expected available in 120 seconds." },
    }),
  );
  await button("Искать в Openverse").click();
  await expect(page.getByText(/Лимит запросов. Повторить после/)).toBeVisible();
  await expect(button("Искать в Openverse")).toBeDisabled();
  await page.unroute("https://api.openverse.org/**");
  await page.evaluate(() => localStorage.removeItem("tonlist:retry:Openverse"));
  await expect(page.getByText(/· Превью/)).toBeVisible();
  await button("К списку").click();
  await expect(button("Слушать New song")).toBeVisible();
  await button("＋ Добавить трек").click();
  await page.getByLabel("Название", { exact: true }).fill("Manual");
  await page.getByLabel("Исполнитель", { exact: true }).fill("Other");
  await button("Найти источники").click();
  await expect(page.getByText(/вероятных открытых совпадений 0/)).toBeVisible();
  await button("К списку").click();
  await button("Все").click();
  await page.locator(".scanToggle").click();
  const check = button("Проверить · Вся медиатека (3)");
  archiveStatus = 429;
  await check.click();
  await expect(page.getByText(/Каталог ограничил/)).toBeVisible();
  archiveStatus = 200;
  await button("Продолжить").click();
  await expect(page.locator(".scan progress")).toHaveAttribute("value", "1");
  await button("Приостановить").click();
  const before = searches;
  responses.tracks[1].audius_candidate = "testId";
  await button("Мой аккаунт").click();
  await button("Выйти").click();
  await page.reload();
  await button("Аккаунт").click();
  await page.getByLabel("Электронная почта").fill(user.email);
  await page.getByLabel("Пароль").fill("offline-test-value");
  await button("Войти").click();
  await expect(page.locator(".scanToggle")).toContainText("Пауза · 1/3");
  await page.locator(".scanToggle").click();
  expect(searches).toBe(before);
  archiveStatus = 503;
  await button("Продолжить").click();
  await expect(page.locator(".scanToggle")).toContainText("Готово · 3/3", {
    timeout: 13000,
  });
  expect(searches).toBe(before + 2);
  for (const mode of ["voca", "ov"]) {
    await page.getByLabel("Источник", { exact: true }).selectOption(mode);
    await expect(page.locator(".personal .song")).toHaveCount(3);
  }
  archiveStatus = 200;
  await button("Повторить ошибки · 2").click();
  await expect(page.locator(".scanToggle")).toContainText("Готово · 2/2");
  await page.getByLabel("Источник", { exact: true }).selectOption("openTracks");
  await expect(page.locator(".personal .song")).toHaveCount(3);
  await page.getByLabel("Источник", { exact: true }).selectOption("found");
  await expect(page.locator(".personal .song")).toHaveCount(1);
  await page.getByText("New song", { exact: true }).click();
  await group("Internet Archive");
  await expect(
    page.getByText("Archive result", { exact: false }),
  ).toBeVisible();
  await button("К списку").click();
  await page.getByRole("button", { name: /Test list/ }).click();
  await button("Проверить · Test list (2)").click();
  await expect(page.locator(".scanToggle")).toContainText("Готово · 2/2");
  expect(searches).toBe(before + 6);
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(375);
  if (process.env.SCAN_SCREENSHOT)
    await page.locator(".personal").screenshot({ path: "private/shot.png" });
  await expect(button("Проверить совпадения Audius · 1")).toBeVisible();
  await button("Все").click();
  await button("Проверить совпадения Audius · 2").click();
  await expect(page.locator(".review .albumHead h2")).toHaveText("New song");
  await expect(button("Привязать и дальше")).toBeEnabled();
  if (process.env.SCAN_SCREENSHOT)
    await page.screenshot({ path: "private/review.png" });
  await button("Проверить звук").click();
  await expect(page.locator(".review")).toBeVisible();
  await button("Привязать и дальше").click();
  await expect(page.getByText(/Не удалось сохранить привязку/)).toBeVisible();
  await button("Привязать и дальше").click();
  await expect(page.locator(".review .albumHead h2")).toHaveText("Next title");
  await expect(
    page.getByText("Совпадение не подтверждено", { exact: false }),
  ).toBeVisible();
  await expect(button("Привязать и дальше")).toHaveCount(0);
  await button("Пропустить").click();
  await expect(page.getByText(/Привязано 1 · Пропущено 1/)).toBeVisible();
  await button("К списку").click();
  await expect(button("Проверить совпадения Audius · 1")).toBeVisible();
  expect(
    responses.track_sources.filter((l) => l.track_id === "fresh"),
  ).toHaveLength(1);
  expect(responses.track_sources.some((l) => l.track_id === "next")).toBe(
    false,
  );
  await button("Мой аккаунт").click();
  await button("Выйти").click();
  await expect(button("Аккаунт")).toBeVisible();
  await expect(page.getByText("Test title", { exact: true })).toHaveCount(0);
  if (process.argv.includes("--folder")) {
    await page.setViewportSize({ width: 1366, height: 830 });
    const { archive } = await import("./archive.mjs");
    const { resolve } = await import("node:path");
    responses.tracks = (await archive()).map((t, i) => ({
      ...t,
      id: String(i),
      cover_url: "./art2.png",
    }));
    responses.track_sources = [];
    responses.playlist_tracks = [];
    await button("Аккаунт").click();
    await page.getByLabel("Электронная почта").fill(user.email);
    await page.getByLabel("Пароль").fill("offline-test-value");
    await button("Войти").click();
    await page
      .locator(".folderSource input")
      .setInputFiles(resolve("../Archive"));
    const status = page.locator(".folderSource [role=status]");
    await expect(status).toBeVisible({ timeout: 180000 });
    console.log(await status.textContent());
    await page.getByLabel("Источник", { exact: true }).selectOption("local");
    expect(await page.locator(".personal .song").count()).toBeGreaterThan(0);
    await button("Слушать").click();
    await page.waitForFunction(() => {
      const a = document.querySelector("audio");
      return a.src.startsWith("blob:") && a.currentTime > 0.3;
    });
    console.log("Folder audio OK");
  }
  expect(errors).toEqual([]);
  console.log(
    "Isolated UI passed: sign in, candidate, save, reload, filter, sign out",
  );
} finally {
  await browser?.close();
  await server.close();
}
