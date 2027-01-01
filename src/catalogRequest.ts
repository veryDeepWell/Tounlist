export const catalogs = [
  "Openverse",
  "hearthis.at",
  "VocaDB",
  "Jamendo",
] as const;
export type Catalog = (typeof catalogs)[number];
type Service = Catalog | "open.audio";
const key = (name: Service) => "tonlist:retry:" + name;
export function retryAt(name: Service) {
  try {
    const time = Number(localStorage.getItem(key(name)));
    return time > Date.now() ? time : 0;
  } catch {
    return 0;
  }
}
export function delayCatalog(name: Service, header: string | null) {
  const time =
    header && /^\d+$/.test(header)
      ? Date.now() + Number(header) * 1000
      : Date.parse(header ?? "");
  const until = time > Date.now() ? time : Date.now() + 60000;
  try {
    localStorage.setItem(key(name), String(until));
  } catch {
    /* In-memory scan also stops on 429. */
  }
}
export async function catalogJSON(
  name: Service,
  url: URL,
  signal: AbortSignal,
) {
  if (retryAt(name)) throw Error("HTTP 429");
  const res = await fetch(url, {
    signal,
    credentials: "omit",
    referrerPolicy: "no-referrer",
  });
  if (res.status === 429) {
    let after = res.headers.get("Retry-After");
    if (!after && name === "Openverse") {
      const body = await res.json().catch(() => null);
      after =
        String(body?.detail).match(/available in (\d+) seconds?/i)?.[1] ?? null;
    }
    delayCatalog(name, after);
  }
  if (!res.ok) throw Error("HTTP " + res.status);
  const data = await res.json();
  if (
    name === "Openverse" &&
    typeof data?.detail === "string" &&
    /throttled/i.test(data.detail)
  ) {
    delayCatalog(name, null);
    throw Error("HTTP 429");
  }
  return data;
}
export function explain(code?: string) {
  if (code === "HTTP 429" || code === "cooldown")
    return "Лимит запросов. Повторите позже.";
  if (code === "client") return "Jamendo отклонил Client ID.";
  if (code === "suspended") return "Приложение приостановлено в Jamendo.";
  if (code === "HTTP 403") return "Каталог запретил доступ.";
  if (code === "timeout") return "Истекло время ожидания.";
  return "Не удалось получить ответ. Проверьте сеть или откройте каталог.";
}
export function failure(e: unknown) {
  return e instanceof Error
    ? ["TimeoutError", "AbortError"].includes(e.name)
      ? "timeout"
      : e.message
    : "";
}
