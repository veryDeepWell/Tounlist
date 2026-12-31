"""Read local metadata only. Never publish private/."""
import csv
import re
from collections import Counter
from pathlib import Path
from mutagen.mp4 import MP4

root = Path(__file__).resolve().parents[1]
archive = root.parent / "Archive"
report = root / "private" / "audit.md"
report.parent.mkdir(exist_ok=True)
lines = ["# Локальная сверка"]
rows = {}
for path in sorted(archive.glob("*.csv")):
    with path.open(encoding="utf-8-sig", newline="") as stream:
        reader = csv.DictReader(stream)
        data = list(reader)
        lines.append(f"- {path.stem} — {len(data)} строк, {len(reader.fieldnames)} полей")
        for r in data:
            key = r["Track URI"].split(":")[-1]
            assert key not in rows and None not in r and None not in r.values()
            rows[key] = r

log = (archive / "output.txt").read_text(encoding="utf-8-sig")
queries = re.findall(r"Processing query: .*/track/(\w+)", log)
lines += [f"\nЗапросов {len(queries)}, загружено {log.count('Downloaded ')}, совпадение ID с CSV — {Counter(queries)==Counter(rows.keys())}",
          "\n## Ошибки и пропуски"]
lines += ["- " + line for line in log.splitlines() if line.startswith(("LookupError", "Skipping"))]
counts = Counter(r["ISRC"] for r in rows.values())
lines += ["\n## Повторяющиеся ISRC"]
seen = set()
review = []
unknown = []
for path in archive.rglob("*.m4a"):
    with path.open("rb") as stream:
        audio = MP4(stream)
    tag = bytes(audio.get("----:spotdl:WOAS", [b""])[0]).decode()
    key = tag.split("?")[0].split("/")[-1]
    if key not in rows or key in seen:
        unknown.append((path.name, tag))
        continue
    seen.add(key)
    r = rows[key]
    delta = audio.info.length - int(r["Duration (ms)"]) / 1000
    if abs(delta) > 5:
        review.append((delta, path.name))

for key, r in rows.items():
    if counts[r["ISRC"]] > 1:
        lines.append(f"- {r['ISRC']} — {r['Track Name']} / {r['Album Name']} ({key})")
lines += [f"\n## Нет файла с этим ID ({len(rows)-len(seen)})"]
lines += [f"- {r['Artist Name(s)']} — {r['Track Name']} ({key})" for key,r in rows.items() if key not in seen]
lines += [f"\n## Отклонение от CSV свыше 5 с ({len(review)})"]
lines += [f"- {d:+.1f} с — {name}" for d,name in sorted(review,key=lambda item:-abs(item[0]))]
lines += [f"\n## Неоднозначные файлы ({len(unknown)})"] + [f"- {n}" for n,_ in unknown]
report.write_text("\n".join(lines), encoding="utf-8")
print(len(rows), len(seen), len(review), len(unknown))

