"""Wagi okna na trójkącie previous + lead + next = 1.

f = w_prev · cos(prev) + w_lead · cos(lead) + w_next · cos(next)

Dwie straty na tej samej siatce (krok 0.025, 861 punktów).

Niespójna, zostawiona do ilustracji: minimum liczone wewnątrz artykułu
o tym samym wydarzeniu. Leady zostają podobne, więc waga ucieka w róg.

Spójna: odległość najlepszego dopasowania w tym samym temacie od 1
plus średni moduł wyniku wobec okien z innego tematu.

Próg θ jest Youdenem (TPR − FPR) policzonym przy wagach spójnej straty.
"""

import numpy as np

STEP = 0.025
TOP = 12
LAMBDAS = (0.01, 0.02, 0.05, 0.1, 0.2, 0.5)


def grid(step: float = STEP) -> np.ndarray:
    slots = int(round(1 / step))
    rows = [
        (prev / slots, lead / slots, (slots - prev - lead) / slots)
        for prev in range(slots + 1)
        for lead in range(slots - prev + 1)
    ]
    return np.asarray(rows, dtype=np.float32)


def _accumulate(pairs, weights, fold) -> tuple[np.ndarray, int]:
    total = np.zeros(weights.shape[0], dtype=np.float64)
    count = 0
    for start in range(0, weights.shape[0], 64):
        chunk = weights[start : start + 64]
        part = np.zeros(chunk.shape[0], dtype=np.float64)
        seen = 0
        for prev, lead, nxt in pairs:
            scores = np.einsum("wc,cnm->wnm", chunk, np.stack((prev, lead, nxt)))
            folded, seen_here = fold(scores)
            part += folded
            seen += seen_here
        total[start : start + chunk.shape[0]] = part
        count = seen
    return total, count


def _same_article_min(scores: np.ndarray) -> tuple[np.ndarray, int]:
    """|max − 1| + |min| wewnątrz jednego artykułu. Min jest tu tym, co psuje wagi."""
    folded = (np.abs(scores.max(axis=2) - 1) + np.abs(scores.min(axis=2))).sum(axis=1)
    return folded, int(scores.shape[1])


def _best_to_one(scores: np.ndarray) -> tuple[np.ndarray, int]:
    folded = np.abs(scores.max(axis=2) - 1).sum(axis=1)
    return folded, int(scores.shape[1])


def _abs_mean_mass(scores: np.ndarray) -> tuple[np.ndarray, int]:
    folded = np.abs(scores).sum(axis=(1, 2))
    return folded, int(scores.shape[1] * scores.shape[2])


def _best_matches(pairs: list[tuple[np.ndarray, np.ndarray, np.ndarray]], weight: np.ndarray) -> np.ndarray:
    found = []
    for prev, lead, nxt in pairs:
        scores = weight[0] * prev + weight[1] * lead + weight[2] * nxt
        found.append(scores.max(axis=1))
    return np.concatenate(found) if found else np.zeros(0, dtype=np.float32)


def _pairwise(pairs: list[tuple[np.ndarray, np.ndarray, np.ndarray]], weight: np.ndarray) -> np.ndarray:
    found = []
    for prev, lead, nxt in pairs:
        scores = weight[0] * prev + weight[1] * lead + weight[2] * nxt
        found.append(scores.ravel())
    return np.concatenate(found) if found else np.zeros(0, dtype=np.float32)


def youden(positive: np.ndarray, negative: np.ndarray) -> dict:
    if positive.size == 0 or negative.size == 0:
        raise ValueError("Za mało par, żeby wyznaczyć próg.")
    best_t = 0.0
    best_j = -2.0
    best_tpr = 0.0
    best_fpr = 0.0
    for threshold in np.linspace(-1, 1, 201):
        tpr = float(np.mean(positive >= threshold))
        fpr = float(np.mean(negative >= threshold))
        gap = tpr - fpr
        if gap > best_j:
            best_t = float(threshold)
            best_j = gap
            best_tpr = tpr
            best_fpr = fpr
    return {
        "theta": round(best_t, 2),
        "tpr": best_tpr,
        "fpr": best_fpr,
        "positives": int(positive.size),
        "negatives": int(negative.size),
    }


def _study(
    weights: np.ndarray,
    mean: np.ndarray,
    same_topic: list[tuple[np.ndarray, np.ndarray, np.ndarray]],
    other_topic: list[tuple[np.ndarray, np.ndarray, np.ndarray]],
) -> dict:
    winner = int(np.argmin(mean))
    order = np.argsort(mean)[:TOP]
    prev, lead, nxt = (float(value) for value in weights[winner])
    cut = youden(_best_matches(same_topic, weights[winner]), _pairwise(other_topic, weights[winner]))
    return {
        "prev": round(prev, 3),
        "lead": round(lead, 3),
        "next": round(nxt, 3),
        "loss": float(mean[winner]),
        "h1": abs(prev - nxt) > STEP / 2,
        "h2": lead > prev + nxt,
        "best": [
            {
                "prev": round(float(weights[index, 0]), 3),
                "lead": round(float(weights[index, 1]), 3),
                "next": round(float(weights[index, 2]), 3),
                "loss": float(mean[index]),
            }
            for index in order
        ],
        **cut,
    }


def _entropy(weights: np.ndarray) -> np.ndarray:
    """Σ w ln w. W wierzchołku 0, w środku trójkąta ujemne. Dodane do straty ściąga z rogu."""
    logged = np.log(np.maximum(weights, np.finfo(np.float32).tiny))
    safe = np.where(weights > 0, weights * logged, 0.0)
    return safe.sum(axis=1)


def _open(prev: float, lead: float, nxt: float) -> bool:
    return min(prev, lead, nxt) > 0 and max(prev, lead, nxt) < 1


NEIGHBORS = 3


def _rows(channels: tuple[np.ndarray, np.ndarray, np.ndarray]) -> np.ndarray:
    return np.stack([np.asarray(channel, dtype=np.float64).ravel() for channel in channels], axis=1)


def _reservoir(pairs: list[tuple[np.ndarray, np.ndarray, np.ndarray]], limit: int, rng) -> tuple[np.ndarray, int]:
    """Losowa próbka par o zadanym rozmiarze. Zwraca też liczbę par w całym zbiorze."""
    store = np.empty((limit, 3), dtype=np.float64)
    seen = 0
    for channels in pairs:
        block = _rows(channels)
        count = block.shape[0]
        if seen < limit and count:
            take = min(limit - seen, count)
            store[seen : seen + take] = block[:take]
            seen += take
            block = block[take:]
            count = block.shape[0]
        if count:
            draw = rng.integers(0, np.arange(seen + 1, seen + count + 1))
            keep = draw < limit
            store[draw[keep]] = block[keep]
            seen += count
    if seen < limit:
        store = store[:seen]
    return store, seen


def _mi_bits(features: np.ndarray, labels: np.ndarray) -> float:
    """I(X; T) w bitach. X ciągłe, T dyskretne, k najbliższych sąsiadów, metryka Czebyszewa."""
    from scipy.special import digamma
    from sklearn.neighbors import KDTree, NearestNeighbors

    features = np.asarray(features, dtype=np.float64)
    if features.ndim == 1:
        features = features.reshape(-1, 1)
    n_samples = features.shape[0]
    radius = np.empty(n_samples, dtype=np.float64)
    label_counts = np.empty(n_samples, dtype=np.float64)
    k_all = np.empty(n_samples, dtype=np.float64)
    neighbors = NearestNeighbors(metric="chebyshev")
    for label in np.unique(labels):
        mask = labels == label
        count = int(np.sum(mask))
        if count > 1:
            k = min(NEIGHBORS, count - 1)
            neighbors.set_params(n_neighbors=k)
            neighbors.fit(features[mask])
            distance = neighbors.kneighbors()[0]
            radius[mask] = np.nextafter(distance[:, -1], 0)
            k_all[mask] = k
        label_counts[mask] = count
    usable = label_counts > 1
    kept = features[usable]
    radius = radius[usable]
    k_all = k_all[usable]
    label_counts = label_counts[usable]
    tree = KDTree(kept, metric="chebyshev")
    inside = np.asarray(tree.query_radius(kept, radius, count_only=True, return_distance=False))
    nats = (
        digamma(kept.shape[0])
        + float(np.mean(digamma(k_all)))
        - float(np.mean(digamma(label_counts)))
        - float(np.mean(digamma(inside)))
    )
    return max(0.0, float(nats) / np.log(2))


def _gram(pairs: list[tuple[np.ndarray, np.ndarray, np.ndarray]]) -> tuple[int, np.ndarray, np.ndarray]:
    count = 0
    total = np.zeros(3, dtype=np.float64)
    cross = np.zeros((3, 3), dtype=np.float64)
    for channels in pairs:
        columns = [np.asarray(channel, dtype=np.float64).ravel() for channel in channels]
        count += columns[0].size
        for left in range(3):
            total[left] += columns[left].sum()
            for right in range(left, 3):
                product = float(np.dot(columns[left], columns[right]))
                cross[left, right] += product
                if left != right:
                    cross[right, left] += product
    return count, total, cross


def _fit_bits(xtx: np.ndarray, xty: np.ndarray, columns: tuple[int, ...], parts: list[tuple]) -> tuple[np.ndarray, float]:
    chosen = (0,) + columns
    beta_small = np.linalg.solve(xtx[np.ix_(chosen, chosen)], xty[list(chosen)])
    beta = np.zeros(4, dtype=np.float64)
    beta[list(chosen)] = beta_small
    sse = 0.0
    sst = 0.0
    for count, total, cross, target, scale in parts:
        center = target - beta[0]
        slope = beta[1:]
        sse += scale * (
            count * center * center - 2.0 * center * float(slope @ total) + float(slope @ cross @ slope)
        )
        sst += scale * count * (target - 0.5) ** 2
    r2 = 0.0 if sst <= 0.0 else float(1.0 - sse / sst)
    return beta, r2


def regression_weights(
    same_topic: list[tuple[np.ndarray, np.ndarray, np.ndarray]],
    other_topic: list[tuple[np.ndarray, np.ndarray, np.ndarray]],
) -> dict:
    """Y = 1 w temacie, 0 poza nim. Waga to udział dodatnich β w ich sumie."""
    intra_n, intra_sum, intra_xx = _gram(same_topic)
    inter_n, inter_sum, inter_xx = _gram(other_topic)
    if intra_n == 0 or inter_n == 0:
        raise ValueError("Za mało par do regresji.")

    def normal(count: int, total: np.ndarray, cross: np.ndarray, target: float) -> tuple[np.ndarray, np.ndarray]:
        xtx = np.empty((4, 4), dtype=np.float64)
        xtx[0, 0] = count
        xtx[0, 1:] = total
        xtx[1:, 0] = total
        xtx[1:, 1:] = cross
        xty = np.empty(4, dtype=np.float64)
        xty[0] = target * count
        xty[1:] = target * total
        return xtx, xty

    intra_xtx, intra_xty = normal(intra_n, intra_sum, intra_xx, 1.0)
    inter_xtx, inter_xty = normal(inter_n, inter_sum, inter_xx, 0.0)
    parts = [
        (intra_n, intra_sum, intra_xx, 1.0, 1.0 / intra_n),
        (inter_n, inter_sum, inter_xx, 0.0, 1.0 / inter_n),
    ]
    xtx = intra_xtx / intra_n + inter_xtx / inter_n
    xty = intra_xty / intra_n + inter_xty / inter_n
    subsets = {cols: _fit_bits(xtx, xty, cols, parts)[1] for cols in ((), (1,), (2,), (3,), (1, 2), (1, 3), (2, 3), (1, 2, 3))}
    beta, _ = _fit_bits(xtx, xty, (1, 2, 3), parts)
    full = subsets[(1, 2, 3)]
    slopes = beta[1:]
    shown = _shares(float(slopes[1]), float(slopes[0]), float(slopes[2]))
    names = ("prev", "lead", "next")
    columns = (1, 2, 3)
    orders = ((0, 1, 2), (0, 2, 1), (1, 0, 2), (1, 2, 0), (2, 0, 1), (2, 1, 0))
    shapley = np.zeros(3, dtype=np.float64)
    for order in orders:
        held: tuple[int, ...] = ()
        base = subsets[()]
        for place in order:
            grown = tuple(sorted(held + (place + 1,)))
            shapley[place] += subsets[grown] - base
            held = grown
            base = subsets[grown]
    shapley /= len(orders)
    channels = []
    for index, name in enumerate(names):
        without = tuple(item for item in columns if item != columns[index])
        drop = full - subsets[without]
        leftover = 1.0 - subsets[without]
        channels.append(
            {
                "name": name,
                "beta": float(slopes[index]),
                "drop": float(drop),
                "partial": float(drop / leftover) if leftover > 1e-12 else 0.0,
                "shapley": float(shapley[index]),
                "weight": float(shown[index]),
            }
        )
    cut = youden(_best_matches(same_topic, shown.astype(np.float32)), _pairwise(other_topic, shown.astype(np.float32)))
    prev, lead, nxt = (float(value) for value in shown)
    return {
        "prev": prev,
        "lead": lead,
        "next": nxt,
        "h1": abs(prev - nxt) > 0.0,
        "h2": lead > prev + nxt,
        "intercept": float(beta[0]),
        "r2": float(full),
        "channels": channels,
        **cut,
    }


def _cube(pairs: list[tuple[np.ndarray, np.ndarray, np.ndarray]], slots: int) -> np.ndarray:
    edges = np.linspace(-1.0, 1.0, slots + 1)
    cube = np.zeros((slots, slots, slots), dtype=np.float64)
    area = slots * slots
    for channels in pairs:
        prev = np.asarray(channels[0], dtype=np.float64).ravel()
        lead = np.asarray(channels[1], dtype=np.float64).ravel()
        nxt = np.asarray(channels[2], dtype=np.float64).ravel()
        prev_bin = np.clip(np.searchsorted(edges, prev, side="right") - 1, 0, slots - 1)
        lead_bin = np.clip(np.searchsorted(edges, lead, side="right") - 1, 0, slots - 1)
        next_bin = np.clip(np.searchsorted(edges, nxt, side="right") - 1, 0, slots - 1)
        flat = lead_bin * area + prev_bin * slots + next_bin
        cube += np.bincount(flat, minlength=cube.size).reshape(cube.shape)
    return cube


def _pool_cube(hist: np.ndarray, factor: int) -> np.ndarray:
    if factor == 1:
        return hist
    width = hist.shape[0] // factor
    return hist.reshape(width, factor, width, factor, width, factor).sum(axis=(1, 3, 5))


def _mutual_bits(joint: np.ndarray) -> float:
    labels = joint.reshape(-1, joint.shape[-1]).sum(axis=0)
    margin = joint.sum(axis=-1)
    total = 0.0
    for label in range(joint.shape[-1]):
        mass = joint[..., label]
        mask = mass > 0
        total += float(np.sum(mass[mask] * (np.log2(mass[mask]) - np.log2(margin[mask]) - np.log2(labels[label]))))
    return max(total, 0.0)


def binned_weights(
    same_topic: list[tuple[np.ndarray, np.ndarray, np.ndarray]],
    other_topic: list[tuple[np.ndarray, np.ndarray, np.ndarray]],
) -> dict:
    """I(lead; T) oraz I(prev; T | lead) i I(next; T | lead) na 20 przedziałach."""
    intra = _cube(same_topic, 40)
    inter = _cube(other_topic, 40)
    intra_n = int(intra.sum())
    inter_n = int(inter.sum())
    if intra_n == 0 or inter_n == 0:
        raise ValueError("Za mało par do informacji na przedziałach.")
    joint = np.stack((0.5 * _pool_cube(inter, 2) / inter_n, 0.5 * _pool_cube(intra, 2) / intra_n), axis=-1)
    mi_lead_prev = _mutual_bits(joint.sum(axis=2))
    mi_lead_next = _mutual_bits(joint.sum(axis=1))
    mi_lead = _mutual_bits(joint.sum(axis=(1, 2)))
    mi_prev = _mutual_bits(joint.sum(axis=(0, 2)))
    mi_next = _mutual_bits(joint.sum(axis=(0, 1)))
    cmi_prev = max(mi_lead_prev - mi_lead, 0.0)
    cmi_next = max(mi_lead_next - mi_lead, 0.0)
    shown = _shares(mi_lead, cmi_prev, cmi_next)
    names = ("prev", "lead", "next")
    marginals = (mi_prev, mi_lead, mi_next)
    conditionals = (cmi_prev, None, cmi_next)
    channels = [
        {
            "name": names[index],
            "marginal": float(marginals[index]),
            "conditional": None if conditionals[index] is None else float(conditionals[index]),
            "weight": float(shown[index]),
        }
        for index in range(3)
    ]
    cut = youden(_best_matches(same_topic, shown.astype(np.float32)), _pairwise(other_topic, shown.astype(np.float32)))
    prev, lead, nxt = (float(value) for value in shown)
    return {
        "prev": prev,
        "lead": lead,
        "next": nxt,
        "h1": abs(prev - nxt) > 0.0,
        "h2": lead > prev + nxt,
        "bin_count": 20,
        "channels": channels,
        **cut,
    }


def _shares(lead: float, prev: float, nxt: float) -> np.ndarray:
    raw = np.maximum(np.array([prev, lead, nxt], dtype=np.float64), 0.0)
    if float(raw.sum()) == 0.0:
        raw = np.ones(3, dtype=np.float64)
    raw = raw / raw.sum()
    shown = np.round(raw, 3)
    shown[int(np.argmax(raw))] = np.round(shown[int(np.argmax(raw))] + (1.0 - float(shown.sum())), 3)
    return shown


def signal_weights(
    same_topic: list[tuple[np.ndarray, np.ndarray, np.ndarray]],
    other_topic: list[tuple[np.ndarray, np.ndarray, np.ndarray]],
) -> dict:
    """Lead wchodzi pierwszy. Przyrost sąsiadów to średnia z dwóch kolejności reguły łańcuchowej."""
    from sklearn.preprocessing import scale

    rng = np.random.default_rng(0)
    intra_n = sum(int(np.asarray(channels[0]).size) for channels in same_topic)
    inter_n = sum(int(np.asarray(channels[0]).size) for channels in other_topic)
    if intra_n == 0 or inter_n == 0:
        raise ValueError("Za mało par, żeby wyznaczyć informację wzajemną.")
    limit = min(intra_n, inter_n)
    intra, _ = _reservoir(same_topic, limit, rng)
    inter, _ = _reservoir(other_topic, limit, rng)
    features = scale(np.concatenate((intra, inter), axis=0), with_mean=False)
    spread = np.maximum(1.0, np.mean(np.abs(features), axis=0))
    features += 1e-10 * spread * rng.standard_normal(size=features.shape)
    labels = np.concatenate(
        (np.ones(intra.shape[0], dtype=np.int8), np.zeros(inter.shape[0], dtype=np.int8))
    )

    def bits(columns: list[int]) -> float:
        return _mi_bits(features[:, columns], labels)

    mi_prev = bits([0])
    mi_lead = bits([1])
    mi_next = bits([2])
    mi_lead_prev = bits([1, 0])
    mi_lead_next = bits([1, 2])
    mi_all = bits([0, 1, 2])
    given_lead_prev = max(mi_lead_prev - mi_lead, 0.0)
    given_lead_next = max(mi_lead_next - mi_lead, 0.0)
    given_both_prev = max(mi_all - mi_lead_next, 0.0)
    given_both_next = max(mi_all - mi_lead_prev, 0.0)
    gain_prev = 0.5 * (given_lead_prev + given_both_prev)
    gain_next = 0.5 * (given_lead_next + given_both_next)
    shown = _shares(mi_lead, gain_prev, gain_next)
    names = ("prev", "lead", "next")
    marginals = (mi_prev, mi_lead, mi_next)
    conditionals = (given_lead_prev, None, given_lead_next)
    boths = (given_both_prev, None, given_both_next)
    gains = (gain_prev, mi_lead, gain_next)
    channels = [
        {
            "name": names[index],
            "marginal": float(marginals[index]),
            "conditional": None if conditionals[index] is None else float(conditionals[index]),
            "both": None if boths[index] is None else float(boths[index]),
            "gain": float(gains[index]),
            "weight": float(shown[index]),
        }
        for index in range(3)
    ]
    vector = shown.astype(np.float32)
    cut = youden(_best_matches(same_topic, vector), _pairwise(other_topic, vector))
    prev, lead, nxt = (float(value) for value in shown)
    return {
        "prev": prev,
        "lead": lead,
        "next": nxt,
        "h1": abs(prev - nxt) > 0.0,
        "h2": lead > prev + nxt,
        "neighbors": NEIGHBORS,
        "sample": int(limit),
        "pairs_intra": int(intra_n),
        "pairs_inter": int(inter_n),
        "channels": channels,
        **cut,
    }


def optimize(
    same_topic: list[tuple[np.ndarray, np.ndarray, np.ndarray]],
    other_topic: list[tuple[np.ndarray, np.ndarray, np.ndarray]],
) -> dict:
    """Siatka dwóch strat. Wagi do użycia bierze spójna, z negatywem z innego tematu."""
    weights = grid()
    if not same_topic or not other_topic:
        raise ValueError("Za mało okien, żeby ustalić wagi.")

    broken_sum, broken_n = _accumulate(same_topic, weights, _same_article_min)
    match_sum, match_n = _accumulate(same_topic, weights, _best_to_one)
    neg_sum, neg_n = _accumulate(other_topic, weights, _abs_mean_mass)
    coherent = match_sum / match_n + neg_sum / neg_n
    penalty = _entropy(weights)

    trace = []
    held = []
    for lam in LAMBDAS:
        total = coherent + lam * penalty
        index = int(np.argmin(total))
        prev, lead, nxt = (float(value) for value in weights[index])
        trace.append(
            {
                "lam": lam,
                "prev": round(prev, 3),
                "lead": round(lead, 3),
                "next": round(nxt, 3),
                "contrast": float(coherent[index]),
                "total": float(total[index]),
            }
        )
        if _open(prev, lead, nxt) and lead > prev + nxt:
            held.append((lam, total))
    if held:
        chosen, chosen_total = held[-1]
    else:
        chosen = LAMBDAS[-1]
        chosen_total = coherent + chosen * penalty

    regularized = _study(weights, chosen_total, same_topic, other_topic)
    center = np.array([regularized["prev"], regularized["lead"], regularized["next"]], dtype=np.float32)
    distance = np.abs(weights - center).sum(axis=1)
    nearby = np.flatnonzero(distance <= 0.05 + 1e-4)
    nearby = nearby[np.argsort(chosen_total[nearby])]
    around = [
        {
            "prev": round(float(weights[index, 0]), 3),
            "lead": round(float(weights[index, 1]), 3),
            "next": round(float(weights[index, 2]), 3),
            "loss": float(chosen_total[index]),
        }
        for index in nearby[:8]
    ]

    return {
        "step": STEP,
        "points": int(weights.shape[0]),
        "windows": int(match_n),
        "negatives_raw": int(neg_n),
        "corner": _study(weights, broken_sum / broken_n, same_topic, other_topic),
        "fit": _study(weights, coherent, same_topic, other_topic),
        "lam": chosen,
        "trace": trace,
        "regularized": regularized,
        "around": around,
        "regression": regression_weights(same_topic, other_topic),
        "binned": binned_weights(same_topic, other_topic),
        "signal": signal_weights(same_topic, other_topic),
    }
