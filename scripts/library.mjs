import { chromium, expect } from "@playwright/test";
import { preview } from "vite";
import { readdir } from "node:fs/promises";
import path from "node:path";

const archive = path.resolve("../Archive");
const files = (await readdir(archive, { recursive: true })).map((name) =>
  path.join(archive, name),
);
const csv = files.filter((f) => /\.csv$/i.test(f)),
  audio = files.filter((f) => /\.m4a$/i.test(f));
const server = await preview({
  preview: { host: "127.0.0.1", port: 4191, strictPort: true },
});
const origin = "http://127.0.0.1:4191";
let browser;
try {
  browser = await chromium.launch({ channel: "msedge" });
  const page = await browser.newPage({
    serviceWorkers: "block",
    viewport: { width: 375, height: 812 },
  });
  let blocked = 0;
  await page.route("**/*", (r) => {
    if (new URL(r.request().url()).origin === origin) return r.continue();
    blocked++;
    return r.abort();
  });
  await page.goto(origin);
  await page.getByText("Медиатека", { exact: true }).click();
  if (process.argv.includes("--folder")) {
    await page.locator("input[webkitdirectory]").setInputFiles(archive);
  } else {
    await page.locator('input[accept=".csv"]').setInputFiles(csv);
    await expect(page.locator(".library .track").first()).toBeVisible();
    await page.locator('input[accept=".m4a"]').setInputFiles(audio);
  }
  await expect(page.getByRole("status")).toContainText(
    "ID в M4A · " + audio.length,
    { timeout: 180000 },
  );
  console.log(await page.getByRole("status").textContent());
  for (const status of [
    "Доступно",
    "Сверить длину",
    "Нет файла",
    "Несколько файлов",
  ]) {
    await page.getByLabel("Статус").selectOption({ label: status });
    console.log(status, await page.locator(".library .track").count());
  }
  await page.getByLabel("Статус").selectOption({ label: "Доступно" });
  const count = await page.locator(".library .track").count();
  expect(count).toBeGreaterThan(1);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(
    375,
  );
  await page.locator(".library .track").first().click();
  await page.waitForFunction(
    () => document.querySelector("audio").currentTime > 0.3,
  );
  await expect(page.locator(".track:visible")).toHaveCount(count);
  await page.getByLabel("Позиция").press("End");
  await expect(page.locator(".track:visible").nth(1)).toHaveAttribute(
    "aria-current",
    "true",
  );
  await page.waitForFunction(
    () => document.querySelector("audio").currentTime > 0.3,
  );
  await page.getByLabel("Пауза").click();
  await page.locator("summary").click();
  await expect(page.getByText(/Перемотка №1 → следующая запись/)).toBeVisible();
  expect(blocked).toBe(0);
  console.log("Local playback, seek, layout and network isolation OK");
} finally {
  await browser?.close();
  await server.close();
}
