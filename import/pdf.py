import base64
import io
import re
from pathlib import Path

from pypdf import PdfReader


def _file_name(name: str, used: set[str]) -> str:
    stem = re.sub(r"[^A-Za-z0-9]+", "_", Path(name).stem).strip("_")[:40] or "article"
    candidate = f"{stem}.json"
    index = 2
    while candidate in used:
        candidate = f"{stem}_{index}.json"
        index += 1
    used.add(candidate)
    return candidate


def _unwrap(text: str) -> str:
    """Skleja łamanie wierszy z PDF. Pusta linia zostaje granicą akapitu."""
    text = text.replace("\u00ad", "").replace("\r\n", "\n").replace("\r", "\n")
    text = re.sub(r"(\w)[ \t]*-[ \t]*\n[ \t]*(\w)", r"\1\2", text)
    paragraphs = []
    for block in re.split(r"\n[ \t]*\n", text):
        line = re.sub(r"[ \t]*\n[ \t]*", " ", block)
        line = re.sub(r"[ \t]{2,}", " ", line).strip()
        if line:
            paragraphs.append(line)
    return "\n\n".join(paragraphs)


def _article(name: str, raw: bytes) -> dict:
    try:
        reader = PdfReader(io.BytesIO(raw))
    except Exception as exc:
        raise ValueError(f"{name}: nie da się odczytać PDF") from exc
    text = _unwrap("\n".join(page.extract_text() or "" for page in reader.pages))
    if not text:
        raise ValueError(f"{name}: brak tekstu (to skan, nie PDF z tekstem)")
    title = ""
    if reader.metadata and reader.metadata.title:
        title = str(reader.metadata.title).strip()
    return {"title": (title or Path(name).stem)[:180], "text": text}


def articles_from_files(files: list) -> list[dict]:
    used: set[str] = set()
    articles = []
    for item in files:
        name = Path(str(item.get("name") or "dokument.pdf")).name
        raw = base64.b64decode(str(item.get("data") or ""))
        articles.append({"file": _file_name(name, used), **_article(name, raw)})
    if not articles:
        raise ValueError("Nie załączono PDF")
    return articles
