import json
import sys
import tempfile
from pathlib import Path

_BACKEND = Path(__file__).resolve().parent.parent / "backend"
if str(_BACKEND) not in sys.path:
    sys.path.insert(0, str(_BACKEND))

from analyze import analyze


def _name(value: str) -> str:
    return Path(str(value)).name


def convert_articles(articles: list[dict], source: str, others: list[str]) -> dict:
    saved = {}
    for article in articles:
        file_name = _name(article.get("file") or "")
        text = str(article.get("text") or "").strip()
        if not file_name.endswith(".json") or not text:
            raise ValueError("Artykuł bez tekstu")
        saved[file_name] = {"title": str(article.get("title") or file_name)[:180], "text": text}

    source_name = _name(source)
    other_names = [_name(name) for name in others if name]
    if source_name not in saved:
        raise ValueError("Wybierz source")
    if any(name not in saved or name == source_name for name in other_names):
        raise ValueError("Zły wybór pozostałych artykułów")

    with tempfile.TemporaryDirectory() as tmp:
        folder = Path(tmp)
        for file_name, payload in saved.items():
            (folder / file_name).write_text(json.dumps(payload, ensure_ascii=False), encoding="utf-8")
        return analyze(folder, source_name, other_names)
