import numpy as np


LEADING_WEIGHT = 0.7
NEIGHBOR_WEIGHT = 0.15


def _cosine(vector_a, vector_b) -> float:
    a = np.asarray(vector_a, dtype=float)
    b = np.asarray(vector_b, dtype=float)
    norms = np.linalg.norm(a) * np.linalg.norm(b)
    if norms == 0:
        return 0.0
    return float(np.dot(a, b) / norms)


def _components(source_window: dict, other_window: dict) -> tuple[float, float | None, float | None]:
    lead = _cosine(source_window["leading_embedding"], other_window["leading_embedding"])
    previous = None
    nxt = None
    if source_window["previous_embedding"] is not None and other_window["previous_embedding"] is not None:
        previous = _cosine(source_window["previous_embedding"], other_window["previous_embedding"])
    if source_window["next_embedding"] is not None and other_window["next_embedding"] is not None:
        nxt = _cosine(source_window["next_embedding"], other_window["next_embedding"])
    return lead, previous, nxt


def _score(
    lead: float,
    previous: float | None,
    nxt: float | None,
    leading_weight: float,
    previous_weight: float,
    next_weight: float,
) -> float:
    score = leading_weight * lead
    if previous is not None:
        score += previous_weight * previous
    if nxt is not None:
        score += next_weight * nxt
    return score


def _window_similarity(
    source_window: dict,
    other_window: dict,
    leading_weight: float = LEADING_WEIGHT,
    neighbor_weight: float = NEIGHBOR_WEIGHT,
    next_weight: float | None = None,
) -> float:
    if next_weight is None:
        next_weight = neighbor_weight
    lead, previous, nxt = _components(source_window, other_window)
    return _score(lead, previous, nxt, leading_weight, neighbor_weight, next_weight)


def _as_text(window: dict) -> dict:
    return {
        "index": window["index"],
        "previous": window["previous"],
        "leading": window["leading"],
        "next": window["next"],
    }


def assign_windows_to_source(
    source_windows: list[dict],
    other_articles: list[list[dict]],
    leading_weight: float = LEADING_WEIGHT,
    neighbor_weight: float = NEIGHBOR_WEIGHT,
    next_weight: float | None = None,
) -> list[dict]:
    """Przypisuje każde okno z pozostałych artykułów do najbliższego okna źródłowego (1-NN).

    Domyślne wagi: 0.7 dla zdania wiodącego Sn, 0.15 dla Sn-1 i 0.15 dla Sn+1.
    Jedno okno źródłowe może dostać wiele okien z pozostałych artykułów.
    """
    groups = [
        {
            "source": _as_text(source_window),
            "assigned": [],
        }
        for source_window in source_windows
    ]

    if not source_windows:
        return groups
    if next_weight is None:
        next_weight = neighbor_weight

    for article_index, article_windows in enumerate(other_articles):
        for other_window in article_windows:
            best_index = 0
            best_score = -1.0
            best_lead = 0.0
            best_previous = None
            best_next = None

            for source_index, source_window in enumerate(source_windows):
                lead, previous, nxt = _components(source_window, other_window)
                score = _score(lead, previous, nxt, leading_weight, neighbor_weight, next_weight)
                if score > best_score:
                    best_score = score
                    best_index = source_index
                    best_lead = lead
                    best_previous = previous
                    best_next = nxt

            groups[best_index]["assigned"].append(
                {
                    "article_index": article_index,
                    "score": best_score,
                    "lead": best_lead,
                    "previous_cos": best_previous,
                    "next_cos": best_next,
                    **_as_text(other_window),
                }
            )

    return groups
