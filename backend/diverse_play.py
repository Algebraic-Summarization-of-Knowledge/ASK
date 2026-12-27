"""Zdania i embeddingi jednego działu DiverseSumm dla playgroundu."""

import json
import random
from pathlib import Path

import numpy as np

from context_windows import sentences_from_json
from diverse_mix import mix_diverse_sequences
from embeddings import embed_texts

CONTEXT = {"previous": 0.196, "lead": 0.614, "next": 0.19}
LIMIT_KEYS = (
    "duplicateFrom",
    "duplicateTo",
    "fusionFrom",
    "fusionTo",
    "addFrom",
    "addTo",
    "rejectFrom",
    "rejectTo",
)


def _cache_root(corpus: Path) -> Path:
    return corpus.parent / "data" / "diverse-embed"


def _vectors(path: Path, sentences: list[str], cache_root: Path) -> np.ndarray:
    cache = cache_root / path.parent.name / f"{path.stem}.npz"
    if cache.is_file():
        saved = np.load(cache, allow_pickle=True)
        texts = [str(item) for item in saved["texts"].tolist()]
        if texts == sentences:
            return np.asarray(saved["vectors"], dtype=np.float32)
    vectors = embed_texts(sentences)
    cache.parent.mkdir(parents=True, exist_ok=True)
    np.savez(cache, texts=np.array(sentences, dtype=object), vectors=vectors)
    return vectors


def _article(path: Path, cache_root: Path | None = None) -> dict:
    data = json.loads(path.read_text(encoding="utf-8"), strict=False)
    sentences = sentences_from_json(path)
    vectors = embed_texts(sentences) if cache_root is None else _vectors(path, sentences, cache_root)
    items = []
    for index, text in enumerate(sentences):
        items.append(
            {
                "id": f"{path.stem}-{index}",
                "text": text,
                "embedding": vectors[index].astype(float).tolist(),
                "previous": None if index == 0 else vectors[index - 1].astype(float).tolist(),
                "next": None if index == len(sentences) - 1 else vectors[index + 1].astype(float).tolist(),
            }
        )
    return {
        "file": path.name,
        "title": str(data.get("title") or path.name),
        "sentences": items,
    }


def _next_topic_article(corpus: Path, folder: str) -> tuple[Path, dict]:
    folders = sorted(path for path in corpus.iterdir() if path.is_dir())
    names = [path.name for path in folders]
    if folder not in names:
        raise ValueError("Nie ma takiego działu.")
    foreign_folder = folders[(names.index(folder) + 1) % len(folders)]
    files = sorted(foreign_folder.glob("article_*.json"))
    if not files:
        raise ValueError("Następny temat nie ma artykułu na klasę −A.")
    cache_root = _cache_root(corpus)
    return files[0], _article(files[0], cache_root)


def load_topic(
    corpus: Path,
    folder: str,
    source: str,
    others: list[str],
    mix: bool = False,
    seed: int = 1,
    mix_negative: bool = True,
) -> dict:
    root = (corpus / Path(folder).name).resolve()
    if not root.is_dir() or root.parent != corpus.resolve():
        raise ValueError("Nie ma takiego działu.")
    source_path = root / Path(source).name
    other_paths = [root / Path(name).name for name in others]
    if not source_path.is_file() or any(not path.is_file() for path in other_paths):
        raise ValueError("Wybierz artykuł źródłowy i co najmniej jeden pozostały.")
    if source_path.name in {path.name for path in other_paths}:
        raise ValueError("Artykuł źródłowy nie może być jednocześnie w pozostałych.")
    cache_root = _cache_root(corpus)
    loaded = {
        "folder": root.name,
        "source": _article(source_path, cache_root),
        "others": [_article(path, cache_root) for path in other_paths],
        "mix": False,
    }
    if not mix:
        return loaded
    source_rows = [{**sentence, "file": loaded["source"]["file"]} for sentence in loaded["source"]["sentences"]]
    other_rows = [
        {**sentence, "file": article["file"]}
        for article in loaded["others"]
        for sentence in article["sentences"]
    ]
    negative_rows = []
    foreign = None
    foreign_path = None
    if mix_negative:
        foreign_path, foreign = _next_topic_article(corpus, root.name)
        negative_rows = [{**sentence, "file": foreign["file"]} for sentence in foreign["sentences"]]
    mixed_source, mixed_others = mix_diverse_sequences(
        source_rows,
        other_rows,
        negative_rows,
        random.Random(f"mix:{int(seed)}:{root.name}"),
    )
    mixed = {
        "folder": root.name,
        "source": {**loaded["source"], "sentences": mixed_source},
        "others": [{
            "file": "mixed.json",
            "title": "Zbiór po mieszaniu klas",
            "sentences": mixed_others,
        }],
        "mix": True,
        "mixNegative": bool(mix_negative),
    }
    if foreign is not None and foreign_path is not None:
        mixed["negativeTitle"] = foreign["title"]
        mixed["negativeFolder"] = Path(foreign_path).parent.name
    return mixed


def embed_sentences(texts: list[str]) -> dict:
    clean = [str(text) for text in texts]
    vectors = embed_texts(clean)
    return {"embeddings": [vector.astype(float).tolist() for vector in vectors]}


def _limits(raw: object) -> dict[str, float]:
    if not isinstance(raw, dict):
        raise ValueError("Brak progów D, F, Add i R.")
    limits = {}
    for key in LIMIT_KEYS:
        try:
            value = float(raw[key])
        except (KeyError, TypeError, ValueError) as exc:
            raise ValueError("Progi muszą być liczbami.") from exc
        if value != value or value < -1 or value > 1:
            raise ValueError("Progi muszą być z zakresu −1–1.")
        limits[key] = value
    return limits


def _covers(sim: float, start: float, end: float) -> bool:
    low = min(start, end)
    high = max(start, end)
    return low <= sim <= high


def _label(sim: float, limits: dict[str, float]) -> str:
    if _covers(sim, limits["duplicateFrom"], limits["duplicateTo"]):
        return "D"
    if _covers(sim, limits["fusionFrom"], limits["fusionTo"]):
        return "F"
    if _covers(sim, limits["addFrom"], limits["addTo"]):
        return "A"
    return "R"


def _median(values: list[float]) -> float:
    if not values:
        return 0.0
    ordered = sorted(values)
    mid = len(ordered) // 2
    if len(ordered) % 2 == 0:
        return (ordered[mid - 1] + ordered[mid]) / 2
    return ordered[mid]


def _pair_scores(left: list[dict], right: list[dict], context: bool) -> np.ndarray:
    if not left or not right:
        return np.zeros((len(left), len(right)), dtype=np.float32)
    left_lead = np.stack([item["embedding"] for item in left])
    right_lead = np.stack([item["embedding"] for item in right])
    lead = left_lead @ right_lead.T
    if not context:
        return np.clip(lead, -1.0, 1.0)
    score = CONTEXT["lead"] * lead
    weight = np.full(lead.shape, CONTEXT["lead"], dtype=np.float32)
    for name in ("previous", "next"):
        left_ok = np.array([item[name] is not None for item in left])
        right_ok = np.array([item[name] is not None for item in right])
        both = left_ok[:, None] & right_ok[None, :]
        if not np.any(both):
            continue
        left_vec = np.stack([
            item[name] if item[name] is not None else np.zeros(384, dtype=np.float32)
            for item in left
        ])
        right_vec = np.stack([
            item[name] if item[name] is not None else np.zeros(384, dtype=np.float32)
            for item in right
        ])
        neighbor = left_vec @ right_vec.T
        score = score + np.where(both, CONTEXT[name] * neighbor, 0.0)
        weight = weight + np.where(both, CONTEXT[name], 0.0)
    return np.clip(score / weight, -1.0, 1.0)


def _loaded(article: dict) -> list[dict]:
    rows = []
    for sentence in article["sentences"]:
        rows.append(
            {
                "id": sentence["id"],
                "text": sentence["text"],
                "embedding": np.asarray(sentence["embedding"], dtype=np.float32),
                "previous": None if sentence["previous"] is None else np.asarray(sentence["previous"], dtype=np.float32),
                "next": None if sentence["next"] is None else np.asarray(sentence["next"], dtype=np.float32),
            }
        )
    return rows


def _choose_source(files: list[Path], source_mode: str, seed: int, folder: str) -> tuple[int, Path]:
    if source_mode == "random":
        index = random.Random(f"{seed}:{folder}").randrange(len(files))
        return index, files[index]
    try:
        number = int(source_mode)
    except ValueError as exc:
        raise ValueError("Źródło to losowanie albo numer artykułu 1–5.") from exc
    if number < 1 or number > len(files):
        raise ValueError(f"W dziale {folder} nie ma artykułu {number}.")
    return number - 1, files[number - 1]


def run_benchmark_topic(
    corpus: Path,
    folder: str,
    source_mode: str,
    seed: int,
    raw_limits: object,
    context: bool,
) -> dict:
    root = (corpus / Path(folder).name).resolve()
    if not root.is_dir() or root.parent != corpus.resolve():
        raise ValueError("Nie ma takiego działu.")
    files = sorted(root.glob("article_*.json"))
    if len(files) < 2:
        raise ValueError("Dział musi mieć co najmniej dwa artykuły.")
    limits = _limits(raw_limits)
    source_index, source_path = _choose_source(files, str(source_mode), int(seed), root.name)
    cache_root = _cache_root(corpus)
    source_article = _article(source_path, cache_root)
    other_articles = [_article(path, cache_root) for path in files if path != source_path]
    source = _loaded(source_article)
    others = []
    for article in other_articles:
        others.extend(_loaded(article))

    matrix = _pair_scores(source, others, context)
    flat = [float(value) for value in matrix.reshape(-1)]
    best = matrix.max(axis=0) if len(source) and len(others) else np.zeros(len(others))
    start_counts = {"D": 0, "F": 0, "A": 0, "R": 0}
    for value in best:
        start_counts[_label(float(value), limits)] += 1

    current = [dict(item) for item in source]
    pending = [dict(item) for item in others]
    merge_counts = {"D": 0, "F": 0, "A": 0, "R": 0}
    priority = {"D": 0, "F": 1, "A": 2, "R": 3}
    while pending:
        scores = _pair_scores(current, pending, context)
        ranked = []
        for column, incoming in enumerate(pending):
            target_index = int(np.argmax(scores[:, column]))
            sim = float(scores[target_index, column])
            ranked.append((priority[_label(sim, limits)], -sim, column, target_index, sim))
        ranked.sort()
        _priority, _neg, column, target_index, sim = ranked[0]
        incoming = pending.pop(column)
        label = _label(sim, limits)
        merge_counts[label] += 1
        if label == "A":
            current.insert(target_index + 1, {**incoming, "previous": None, "next": None})
        elif label == "F":
            target = current[target_index]
            joined = target["text"] if incoming["text"] in target["text"] else f"{target['text']} {incoming['text']}"
            vector = embed_texts([joined])[0]
            current[target_index] = {
                **target,
                "text": joined,
                "embedding": np.asarray(vector, dtype=np.float32),
                "previous": None,
                "next": None,
            }

    return {
        "folder": root.name,
        "sourceIndex": source_index + 1,
        "sourceFile": source_path.name,
        "sourceTitle": source_article["title"],
        "sourceSentences": len(source),
        "otherSentences": len(others),
        "min": min(flat) if flat else 0.0,
        "median": _median(flat),
        "max": max(flat) if flat else 0.0,
        "start": start_counts,
        "merge": merge_counts,
        "finalSentences": len(current),
    }
