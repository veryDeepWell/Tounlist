import { useEffect, useState } from "react";
import { db } from "./cloud";

export default function Account() {
  const [email, setEmail] = useState<string>();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    const subscription = db?.auth.onAuthStateChange((_event, session) =>
      setEmail(session?.user.email),
    ).data.subscription;
    return () => subscription?.unsubscribe();
  }, []);
  if (!db) return <p>Подключение не настроено</p>;
  return (
    <form
      className="account"
      onSubmit={async (e) => {
        e.preventDefault();
        const form = e.currentTarget;
        const data = new FormData(form);
        setBusy(true);
        setError("");
        try {
          if (!db) return;
          if (email) {
            const { error } = await db.auth.signOut({ scope: "local" });
            if (error) setError("Не удалось выйти на этом устройстве.");
          } else {
            const { error } = await db.auth.signInWithPassword({
              email: String(data.get("email")).trim(),
              password: String(data.get("password")),
            });
            if (error)
              setError("Не удалось войти. Проверьте данные и соединение.");
            else form.reset();
          }
        } catch {
          setError("Ошибка сети. Повторите позже.");
        } finally {
          setBusy(false);
        }
      }}
    >
      {email ? (
        <p>{email}</p>
      ) : (
        <>
          <input
            name="email"
            type="email"
            required
            autoComplete="username"
            placeholder="Электронная почта"
            aria-label="Электронная почта"
          />
          <input
            name="password"
            type="password"
            required
            autoComplete="current-password"
            placeholder="Пароль"
            aria-label="Пароль"
          />
          <small>Вход в личную медиатеку. Регистрация закрыта.</small>
        </>
      )}
      <button disabled={busy}>
        {busy ? "Подождите…" : email ? "Выйти" : "Войти"}
      </button>
      {error && <p role="alert">{error}</p>}
    </form>
  );
}
