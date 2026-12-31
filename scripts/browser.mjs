import { chromium, expect } from "@playwright/test";
import { preview } from "vite";
const server = await preview({
  preview: { host: "127.0.0.1", port: 4188, strictPort: true },
});
let browser;
try {
  browser = await chromium.launch({ channel: "msedge", headless: true });
  const context = await browser.newContext({
    viewport: { width: 1280, height: 840 },
  });
  const page = await context.newPage();
  page.on("pageerror", (err) => console.error(err.message));
  page.on("requestfailed", (r) =>
    console.log(new URL(r.url()).hostname, r.failure()),
  );
  await page.goto("http://127.0.0.1:4188/");
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => true));
  await page.getByLabel("Играть", { exact: true }).click();
  const background = process.argv.includes("--background");
  if (background) {
    const second = await page.context().newPage();
    await second.bringToFront();
    console.log(
      "visibility",
      await page.evaluate(() => document.visibilityState),
    );
  }
  for (let i = 1; i <= 3; i++) {
    await expect(page.locator(".track").nth(i - 1)).toHaveAttribute(
      "aria-current",
      "true",
      { timeout: 120000 },
    );
    await page.waitForFunction(
      (n) => {
        const a = document.querySelector("audio");
        return (
          a.src.includes("0" + n + "_aesop") &&
          a.currentTime > 0.3 &&
          !a.paused &&
          Number.isFinite(a.duration)
        );
      },
      i,
      { polling: 250, timeout: 25000 },
    );
    console.log(i, await page.locator("audio").evaluate((a) => a.duration));
    if (background) continue;
    if (i === 1) {
      await page.getByLabel("Пауза").click();
      await page.getByLabel("Играть", { exact: true }).click();
    }
    if (i === 2) {
      const bar = await page.getByLabel("Позиция").boundingBox();
      const y = bar.y + bar.height / 2;
      await page.mouse.move(bar.x + 8, y);
      await page.mouse.down();
      await page.mouse.move(bar.x + bar.width - 1, y, { steps: 10 });
      await page.mouse.up();
    } else {
      await page
        .locator("audio")
        .evaluate((a) => (a.currentTime = a.duration - 1));
    }
  }
  await page.waitForFunction(
    () => document.querySelector("audio").ended,
    null,
    { polling: 250, timeout: 130000 },
  );
  await page.bringToFront();
  await page.locator("summary").click();
  await expect(page.getByText("Конец очереди")).toBeVisible();
  if (!background)
    await expect(page.getByText(/Перемотка №2 → следующая запись/)).toHaveCount(
      1,
    );
  if (process.argv.includes("--cloud")) {
    await page.getByText("Проверить Supabase").click();
    await expect(page.getByText(/Auth доступен/)).toBeVisible();
    console.log("Auth OK");
  }
  await page.setViewportSize({ width: 375, height: 812 });
  await page.getByLabel("Развернуть плеер").click();
  await expect(page.locator(".expanded .cover")).toBeVisible();
  await page.getByLabel("Повтор записи").click();
  await expect(page.getByLabel("Повтор записи")).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await page.getByLabel("Повтор записи").click();
  await page.getByLabel("Свернуть плеер").click();
  await page.getByText("Аккаунт").click();
  if (process.argv.includes("--cloud"))
    await expect(page.getByLabel("Электронная почта")).toBeVisible();
  await page.getByText("Скрыть").click();
  await page.getByText("Добавить").click();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(
    375,
  );
  console.log("Mobile layout OK");
  await page.route("https://example.invalid/**", (r) =>
    r.fulfill({ status: 404 }),
  );
  await page
    .getByLabel("Ссылка на аудио")
    .fill("https://example.invalid/missing.mp3");
  await page.getByText("В очередь", { exact: true }).click();
  await page.getByText("Добавить").click();
  const wav = Buffer.alloc(8044);
  wav.write("RIFF");
  wav.writeUInt32LE(8036, 4);
  wav.write("WAVEfmt ", 8);
  wav.writeUInt32LE(16, 16);
  wav.writeUInt16LE(1, 20);
  wav.writeUInt16LE(1, 22);
  wav.writeUInt32LE(8000, 24);
  wav.writeUInt32LE(8000, 28);
  wav.writeUInt16LE(1, 32);
  wav.writeUInt16LE(8, 34);
  wav.write("data", 36);
  wav.writeUInt32LE(8000, 40);
  wav.fill(128, 44);
  await page
    .locator("input[type=file]")
    .setInputFiles({ name: "silence.wav", mimeType: "audio/wav", buffer: wav });
  await page.getByText("missing.mp3").click();
  await expect(page.getByText(/Ошибка №4/)).toBeVisible();
  await expect(page.getByText(/Завершено №5/)).toBeVisible();
  console.log("Skip unavailable and play local file OK");
} finally {
  await browser?.close();
  await server.close();
}
