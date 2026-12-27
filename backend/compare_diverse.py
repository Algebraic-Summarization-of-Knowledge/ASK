"""Porównanie DiverseSumm na progach klas.

Źródło tematu jest klasą A. Pozostałe artykuły tematu są klasą B.
Jeden artykuł następnego tematu jest klasą −A, żeby dało się sprawdzić,
czy zdanie spoza tematu wchodzi do dokumentu.
Mieszanie zbiorów powtarza playground klas: zamiana 20%, potem 60/20/20.
Gdy nie ma −A, wagi 60/20/20 zostają, a puste miejsca −A nie dokładają zdań.
"""

from __future__ import annotations

import json
import sys
import time
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "backend"))

from diverse_mix import mix_diverse_sequences  # noqa: E402
from diverse_play import (  # noqa: E402
    _article,
    _cache_root,
    _choose_source,
    _label,
    _loaded,
    _pair_scores,
)
from embeddings import embed_texts  # noqa: E402
import random  # noqa: E402

CORPUS = ROOT / "corpus"
OUT = ROOT / "frontend" / "src" / "researchData" / "playgroundCompareDiverse.json"

THRESHOLDS = {
    "klasy": {
        "duplicateFrom": 0.9,
        "duplicateTo": 1.0,
        "fusionFrom": 0.5,
        "fusionTo": 0.9,
        "addFrom": 0.1,
        "addTo": 0.5,
        "rejectFrom": -1.0,
        "rejectTo": 0.1,
    },
}


def _mark(rows: list[dict], role: str) -> list[dict]:
    marked = []
    for row in rows:
        marked.append({**row, "origins": {(role, row["id"])}})
    return marked


def merge_topic(
    folder: Path,
    foreign: Path | None,
    limits: dict[str, float],
    seed: int,
    mix: bool = False,
) -> dict:
    files = sorted(folder.glob("article_*.json"))
    source_index, source_path = _choose_source(files, "random", seed, folder.name)
    cache_root = _cache_root(CORPUS)
    source = _mark(_loaded(_article(source_path, cache_root)), "A")
    others = []
    for path in files:
        if path == source_path:
            continue
        others.extend(_mark(_loaded(_article(path, cache_root)), "B"))
    foreign_rows = []
    if foreign is not None:
        foreign_rows = _mark(_loaded(_article(foreign, cache_root)), "X")
    offered_source = list(source)
    offered_others = list(others)
    offered_foreign = list(foreign_rows)
    if mix:
        source, pending = mix_diverse_sequences(
            source,
            others,
            foreign_rows,
            random.Random(f"mix:{seed}:{folder.name}"),
        )
    else:
        pending = others + foreign_rows

    current = [dict(item) for item in source]
    merge_counts = {"D": 0, "F": 0, "A": 0, "R": 0}
    priority = {"D": 0, "F": 1, "A": 2, "R": 3}
    while pending:
        scores = _pair_scores(current, pending, False)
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
                "origins": set(target["origins"]) | set(incoming["origins"]),
            }

    kept = {"A": set(), "B": set(), "X": set()}
    a_sentences = 0
    for sentence in current:
        roles = {role for role, _id in sentence["origins"]}
        if "A" in roles:
            a_sentences += 1
        for role, item_id in sentence["origins"]:
            kept[role].add(item_id)
    offered = {
        "A": {item["id"] for item in offered_source},
        "B": {item["id"] for item in offered_others},
        "X": {item["id"] for item in offered_foreign},
    }
    final_units = len(kept["A"]) + len(kept["B"]) + len(kept["X"])
    return {
        "folder": folder.name,
        "sourceIndex": source_index + 1,
        "sourceSentences": len(source),
        "bSentences": len(offered_others),
        "negSentences": len(offered_foreign),
        "mixed": mix,
        "finalSentences": len(current),
        "aCoverage": 1.0 if not current else a_sentences / len(current),
        "aKept": len(kept["A"]),
        "aSeen": len(offered["A"]),
        "bEntered": len(kept["B"]),
        "bSeen": len(offered["B"]),
        "negEntered": len(kept["X"]),
        "negSeen": len(offered["X"]),
        "negHit": len(kept["X"]) > 0,
        "purity": 1.0 if final_units == 0 else len(kept["A"]) / final_units,
        "merge": merge_counts,
    }


def summarize(rows: list[dict], threshold_id: str, with_negative: bool, mixed: bool = False) -> dict:
    merge = {"D": 0, "F": 0, "A": 0, "R": 0}
    for row in rows:
        for label in merge:
            merge[label] += row["merge"][label]
    incoming = sum(merge.values())
    if mixed and with_negative:
        label = "DiverseSumm z mieszaniem zbiorów i artykułem innego tematu jako −A, progi klas"
        condition_id = "diverse-mix-neg-klasy"
    elif mixed:
        label = "DiverseSumm z mieszaniem zbiorów, bez artykułu −A, progi klas"
        condition_id = "diverse-mix-klasy"
    elif with_negative:
        label = "DiverseSumm z artykułem innego tematu jako −A, progi klas"
        condition_id = "diverse-neg-klasy"
    else:
        label = "DiverseSumm, tylko artykuły tematu, progi klas"
        condition_id = "diverse-temat-klasy"
    return {
        "id": condition_id,
        "label": label,
        "system": "diversesumm",
        "thresholds": threshold_id,
        "withNegative": with_negative,
        "mixed": mixed,
        "runs": len(rows),
        "aCoverageMean": sum(row["aCoverage"] for row in rows) / len(rows),
        "aCoverageMin": min(row["aCoverage"] for row in rows),
        "aUnitMean": sum(row["aKept"] / row["aSeen"] for row in rows) / len(rows),
        "bMean": sum(row["bEntered"] for row in rows) / len(rows),
        "bSeenMean": sum(row["bSeen"] for row in rows) / len(rows),
        "negMean": sum(row["negEntered"] for row in rows) / len(rows),
        "negSeenMean": sum(row["negSeen"] for row in rows) / len(rows),
        "negDocs": sum(1 for row in rows if row["negHit"]),
        "purityMean": sum(row["purity"] for row in rows) / len(rows),
        "purityMin": min(row["purity"] for row in rows),
        "finalSentences": sum(row["finalSentences"] for row in rows) / len(rows),
        "decisions": {label: (100 * merge[label] / incoming if incoming else 0) for label in merge},
        "topics": rows,
    }


def _condition_id(with_negative: bool, mixed: bool) -> str:
    if mixed and with_negative:
        return "diverse-mix-neg-klasy"
    if mixed:
        return "diverse-mix-klasy"
    if with_negative:
        return "diverse-neg-klasy"
    return "diverse-temat-klasy"


def main() -> None:
    folders = sorted(path for path in CORPUS.iterdir() if path.is_dir())
    limits = THRESHOLDS["klasy"]
    runs = (
        (False, False),
        (True, False),
        (True, True),
        (False, True),
    )
    only = None
    if "--only" in sys.argv:
        only = sys.argv[sys.argv.index("--only") + 1]
    existing = {}
    if OUT.is_file():
        saved = json.loads(OUT.read_text(encoding="utf-8"))
        existing = {item["id"]: item for item in saved.get("conditions", [])}
    conditions = []
    for with_negative, mixed in runs:
        condition_id = _condition_id(with_negative, mixed)
        if only and condition_id != only and condition_id in existing:
            conditions.append(existing[condition_id])
            print(f"keep {condition_id}", flush=True)
            continue
        if only and condition_id != only:
            continue
        rows = []
        started = time.time()
        for index, folder in enumerate(folders):
            foreign = None
            if with_negative:
                foreign_folder = folders[(index + 1) % len(folders)]
                foreign = sorted(foreign_folder.glob("article_*.json"))[0]
            row = merge_topic(folder, foreign, limits, 1, mix=mixed)
            rows.append(row)
            print(
                f"klasy neg={with_negative} mix={mixed} {index + 1}/{len(folders)} "
                f"A {row['aCoverage']:.3f} B {row['bEntered']} -A {row['negEntered']} "
                f"{time.time() - started:.0f}s",
                flush=True,
            )
        conditions.append(summarize(rows, "klasy", with_negative, mixed))
    if only:
        kept_ids = {item["id"] for item in conditions}
        for item in existing.values():
            if item["id"] not in kept_ids:
                conditions.append(item)
        order = [_condition_id(neg, mixed) for neg, mixed in runs]
        conditions.sort(key=lambda item: order.index(item["id"]) if item["id"] in order else 99)
    OUT.write_text(json.dumps({"seed": 1, "conditions": conditions}, ensure_ascii=False), encoding="utf-8")
    print("wrote", OUT)


if __name__ == "__main__":
    main()
