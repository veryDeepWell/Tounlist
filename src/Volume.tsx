import { Volume2, VolumeX } from "lucide-react";
import { useEffect, useState } from "react";

const key = "tonlist:master-volume";
export function useMasterVolume() {
  const [level, setLevel] = useState(() => {
    try {
      const raw = localStorage.getItem(key);
      const n = Number(raw);
      if (raw?.trim() && Number.isFinite(n) && n >= 0 && n <= 1) return n;
    } catch {}
    return 1;
  });
  useEffect(() => {
    try {
      localStorage.setItem(key, String(level));
    } catch {}
  }, [level]);
  return { level, setLevel };
}
export type Master = ReturnType<typeof useMasterVolume>;
export function Volume({ master: { level, setLevel } }: { master: Master }) {
  return (
    <label className="volume" title="Мастер-громкость">
      {level === 0 ? <VolumeX size={17} /> : <Volume2 size={17} />}
      <input
        aria-label="Громкость"
        type="range"
        min="0"
        max="1"
        value={level}
        step=".01"
        onChange={(e) => setLevel(+e.target.value)}
      />
      <small>{Math.round(level * 100)}%</small>
    </label>
  );
}
