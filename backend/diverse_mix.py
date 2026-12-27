"""Ta sama budowa zbiorów co playground klas: zamiana 20%, potem 60/20/20 reszty B.

Gdy pula −A jest pusta, wagi 60/20/20 zostają, a puste miejsca −A nie dokładają zdań.
"""

from __future__ import annotations

SWAP_PERCENT = 20
CLASS_MIX = {"a": 60, "negA": 20, "b": 20}


def _shuffle_take(items: list, count: int, rng) -> list:
    copy = list(items)
    for index in range(len(copy) - 1, 0, -1):
        swap = int(rng.random() * (index + 1))
        copy[index], copy[swap] = copy[swap], copy[index]
    return copy[: max(0, min(int(round(count)), len(copy)))]


def _cycle(items: list, count: int) -> list:
    if count <= 0 or not items:
        return []
    return [items[index % len(items)] for index in range(count)]


def _allocate_slots(total: int, weights: list[float]) -> list[int]:
    if total <= 0:
        return [0 for _ in weights]
    weight_sum = sum(max(0.0, value) for value in weights)
    if weight_sum <= 0:
        return [total, *[0 for _ in weights[1:]]]
    raw = [(max(0.0, weight) / weight_sum) * total for weight in weights]
    slots = [int(value) for value in raw]
    left = total - sum(slots)
    order = sorted(
        enumerate(raw),
        key=lambda item: (-(item[1] - int(item[1])), item[0]),
    )
    for index, _value in order:
        if left <= 0:
            break
        slots[index] += 1
        left -= 1
    return slots


def _clone(sentence: dict, copy_index: int) -> dict:
    cloned = dict(sentence)
    if "origins" in sentence:
        cloned["origins"] = set(sentence["origins"])
    if copy_index:
        cloned["id"] = f"{sentence['id']}#m{copy_index}"
    return cloned


def mix_diverse_sequences(
    pool_a: list[dict],
    pool_b: list[dict],
    pool_x: list[dict],
    rng,
    swap_percent: int = SWAP_PERCENT,
    class_mix: dict[str, int] | None = None,
) -> tuple[list[dict], list[dict]]:
    mix = class_mix or CLASS_MIX
    swap_count = min(
        len(pool_a),
        len(pool_b),
        int(round(len(pool_a) * max(0, min(100, swap_percent)) / 100)),
    )
    picked_a = _shuffle_take(pool_a, swap_count, rng)
    picked_b = _shuffle_take(pool_b, swap_count, rng)
    partner = {sentence["id"]: picked_b[index] for index, sentence in enumerate(picked_a)}
    swapped_b = {sentence["id"] for sentence in picked_b}
    source_a = [partner.get(sentence["id"], sentence) for sentence in pool_a]
    stayed_a = [sentence for sentence in pool_a if sentence["id"] not in partner]
    stayed_b = [sentence for sentence in pool_b if sentence["id"] not in swapped_b]
    a_slots, x_slots, b_slots = _allocate_slots(
        len(stayed_b),
        [mix["a"], mix["negA"], mix["b"]],
    )
    used = {sentence["id"] for sentence in source_a}
    copies: dict[str, int] = {}

    def take(sentence: dict) -> dict:
        seen = copies.get(sentence["id"], 0)
        if seen == 0 and sentence["id"] in used:
            seen = 1
        copies[sentence["id"]] = seen + 1
        cloned = _clone(sentence, seen)
        used.add(cloned["id"])
        return cloned

    mixed_b = [
        take(sentence)
        for sentence in (
            picked_a
            + _cycle(stayed_a, a_slots)
            + _cycle(pool_x, x_slots)
            + _cycle(stayed_b, b_slots)
        )
    ]
    return [dict(sentence) if "origins" not in sentence else {**sentence, "origins": set(sentence["origins"])} for sentence in source_a], mixed_b
