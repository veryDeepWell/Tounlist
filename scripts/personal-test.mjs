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
    tracks: [song],
    playlists: [{ id: "p", name: "Test list" }],
    playlist_tracks: [{ track_id: "song", playlist_id: "p", position: 1 }],
    track_sources: [],
  };
  const errors = [];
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
    if (
      url.hostname === "example.invalid" ||
      url.pathname === "/v1/tracks/testId/stream"
    )
      return r.fulfill({ status: 404 });
    if (url.hostname === "open.spotify.com")
      return r.fulfill({ contentType: "text/html", body: "test embed" });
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
            audius: "testId",
            soundcloud: "https://soundcloud.com/test/track",
            jamendo: "123",
          }[link.provider],
        );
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
  await button("Аккаунт").click();
  await page.getByLabel("Электронная почта").fill(user.email);
  await page.getByLabel("Пароль").fill("offline-test-value");
  await button("Войти").click();
  await button("Слушать Test title").click({ timeout: 8000 });
  await expect(page.locator('iframe[title="Spotify"]')).toBeVisible();
  await button("К трекам").click();
  await page.getByRole("button", { name: /Test list/ }).click();
  await button("Слушать").click();
  await expect(page.locator('iframe[title="Spotify"]')).toBeVisible();
  await button("К трекам").click();
  await page.getByText("Test title", { exact: true }).click({ timeout: 8000 });
  await expect(button("Искать в Jamendo")).toBeDisabled();
  await expect(button("Привязать Audius")).toBeEnabled();
  await expect(page.locator(".albumHead img")).toHaveAttribute(
    "src",
    "./art2.png",
  );
  await button("Открыть Spotify").click();
  await expect(page.locator('iframe[title="Spotify"]')).toBeVisible();
  await button("К источникам").click();
  await page.locator(".choice").filter({ hasText: "Deezer" }).click();
  await expect(page.getByText("Ваш выбор · Deezer")).toBeVisible();
  await button("Авто").click();
  await expect(page.getByText("Автовыбор · Spotify")).toBeVisible();
  for (const address of ["https://soundcloud.com/test/track", "123"]) {
    await page.getByLabel("Ссылка SoundCloud или ID Jamendo").fill(address);
    await button("Сохранить привязку").click();
    await expect(button("Отвязать")).toHaveCount(address === "123" ? 2 : 1);
  }
  await button("К списку").click();
  await expect(button("Слушать")).toBeVisible();
  await page.getByLabel("Источник", { exact: true }).selectOption("external");
  await page.getByText("Test title", { exact: true }).click();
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
  await page.locator("summary").click();
  await expect(page.getByText(/Резервный источник · Audius/)).toHaveCount(1);
  await expect(page.getByText("Конец очереди")).toBeVisible();
  await button("Развернуть плеер").click();
  await expect(page.locator(".expanded .cover")).toHaveAttribute(
    "src",
    "./art2.png",
  );
  await button("Источники").click();
  await expect(page.getByText("Автовыбор · Прямая ссылка")).toBeVisible();
  await button("Мой аккаунт").click();
  await button("Выйти").click();
  await expect(button("Аккаунт")).toBeVisible();
  await expect(page.getByText("Test title", { exact: true })).toHaveCount(0);
  expect(errors).toEqual([]);
  console.log(
    "Isolated UI passed: sign in, candidate, save, reload, filter, sign out",
  );
} finally {
  await browser?.close();
  await server.close();
}
