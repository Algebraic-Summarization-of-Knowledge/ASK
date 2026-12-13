from datetime import datetime
from pathlib import Path

from fpdf import FPDF

from judge import LABELS
from llm import MODEL

REPORTS = Path(__file__).resolve().parent.parent / "reports"
WEIGHT_REPORTS = REPORTS / "context_window_weight"
COLS = (18, 22, 42, 95, 95)
WEIGHT_COLS = (16, 16, 16, 16, 40, 86, 86)


def _text(value: object) -> str:
    raw = "" if value is None else str(value)
    return raw.replace("—", "-").replace("–", "-").replace("’", "'").replace("“", '"').replace("”", '"').encode(
        "latin-1", "replace"
    ).decode("latin-1")


def _lead(window: object) -> str:
    if isinstance(window, dict):
        return str(window.get("leading") or "")
    return ""


def _stats(pairs: list[dict]) -> list[tuple[str, int, str, str]]:
    rows = []
    for label in LABELS:
        scores = [float(pair["score"]) for pair in pairs if pair.get("label") == label]
        if not scores:
            rows.append((label, 0, "-", "-"))
            continue
        rows.append((label, len(scores), f"{min(scores):.3f}", f"{max(scores):.3f}"))
    return rows


def save_report(
    folder: str, source: str, others: list[str], pairs: list[dict], model: str | None = None
) -> str:
    used = (model or MODEL).strip() or MODEL
    REPORTS.mkdir(exist_ok=True)
    stamp = datetime.now().strftime("%Y-%m-%d %H:%M:%S")
    name = f"{datetime.now().strftime('%Y%m%d-%H%M%S')}_{used.replace(':', '-')}_{folder[:50]}.pdf"
    path = REPORTS / name.replace("/", "_")

    pdf = FPDF(orientation="L", format="A4")
    pdf.set_auto_page_break(auto=True, margin=10)
    pdf.add_page()
    pdf.set_font("Helvetica", "B", 14)
    pdf.cell(0, 8, "ASK judge report", new_x="LMARGIN", new_y="NEXT")
    pdf.set_font("Helvetica", size=10)
    for line in (
        f"date: {stamp}",
        f"model: {used}",
        f"folder: {folder}",
        f"source: {source}",
        f"others: {', '.join(others)}",
        f"pairs: {len(pairs)}",
        "",
    ):
        pdf.cell(0, 6, _text(line), new_x="LMARGIN", new_y="NEXT")

    with pdf.table(col_widths=(40, 25, 30, 30)) as table:
        head = table.row()
        for cell in ("label", "n", "min", "max"):
            head.cell(cell)
        for label, n, low, high in _stats(pairs):
            row = table.row()
            row.cell(label)
            row.cell(str(n))
            row.cell(low)
            row.cell(high)

    pdf.ln(6)
    with pdf.table(col_widths=COLS) as table:
        head = table.row()
        for cell in ("score", "label", "file", "source", "other"):
            head.cell(cell)
        for pair in pairs:
            other = pair.get("other") or {}
            index = other.get("index", "") if isinstance(other, dict) else ""
            row = table.row()
            row.cell(f"{float(pair.get('score') or 0):.3f}")
            row.cell(_text(pair.get("label") or "-"))
            row.cell(_text(f"{pair.get('file', '')} #{index}"))
            row.cell(_text(_lead(pair.get("source"))))
            row.cell(_text(_lead(other)))

    pdf.output(path)
    return str(path)


def save_benchmark_report(payload: dict) -> Path:
    folder = REPORTS / "benchmark"
    folder.mkdir(parents=True, exist_ok=True)
    stamp = datetime.now().strftime("%Y-%m-%d %H:%M:%S")
    path = folder / f"{datetime.now().strftime('%Y%m%d-%H%M%S')}_playground.pdf"
    pdf = FPDF(format="A4")
    pdf.set_margins(16, 16, 16)
    pdf.set_auto_page_break(auto=True, margin=16)
    regular = Path("C:/Windows/Fonts/arial.ttf")
    bold = Path("C:/Windows/Fonts/arialbd.ttf")
    family = "Helvetica"
    if regular.is_file() and bold.is_file():
        pdf.add_font("App", "", str(regular))
        pdf.add_font("App", "B", str(bold))
        family = "App"
    pdf.add_page()
    unicode_ok = family == "App"

    def line_of(value: object) -> str:
        text = "" if value is None else str(value)
        return text if unicode_ok else _text(text)

    def block(text: object, size: int = 11, bold: bool = False, height: float = 5.5, gap: float = 1.5) -> None:
        pdf.set_x(pdf.l_margin)
        pdf.set_font(family, "B" if bold else "", size)
        pdf.multi_cell(
            pdf.epw,
            height,
            line_of(text),
            align="L",
            new_x="LMARGIN",
            new_y="NEXT",
        )
        if gap:
            pdf.ln(gap)

    def heading(text: str) -> None:
        pdf.ln(2)
        block(text, size=13, bold=True, height=7, gap=1)
        pdf.set_draw_color(190, 190, 190)
        y = pdf.get_y()
        pdf.line(pdf.l_margin, y, pdf.w - pdf.r_margin, y)
        pdf.ln(3)

    def score_row(label: str, value: str, bold: bool = False) -> None:
        pdf.set_x(pdf.l_margin)
        pdf.set_font(family, "B" if bold else "", 11)
        pdf.cell(130, 7, line_of(label), new_x="RIGHT", new_y="TOP")
        pdf.cell(pdf.epw - 130, 7, value, align="R", new_x="LMARGIN", new_y="NEXT")

    def rule() -> None:
        pdf.ln(1)
        pdf.set_draw_color(220, 220, 220)
        pdf.line(pdf.l_margin, pdf.get_y(), pdf.w - pdf.r_margin, pdf.get_y())
        pdf.ln(3)

    def names(values: object, empty: str = "brak") -> str:
        if not isinstance(values, list) or not values:
            return empty
        return ", ".join(str(item) for item in values)

    metrics = [item for item in (payload.get("metrics") or []) if isinstance(item, dict)]
    examples = [item for item in (payload.get("examples") or []) if isinstance(item, dict)]

    block("ASK benchmark", size=16, bold=True, height=9, gap=2)
    block(f"Data: {stamp}", gap=0.6)
    block(f"Liczba przykładów: {payload.get('runs', len(examples))}. Każdy jest niżej rozpisany osobno.", gap=0.6)
    block(f"Algorytm łączenia: {payload.get('scoreMode') or '-'}", gap=0.6)
    block(f"Wstrzyknięcie: {payload.get('inject') or '-'}", gap=0.6)
    block(f"Metryka celu: {payload.get('metric') or '-'}", gap=0.6)
    block(
        "Wagi między faktami są losowane raz na przykład i zostają zamrożone. "
        "Zdania dostają etykietę z progów D, F, A i R. Kopiec scala w kolejności D, F, A, R."
    )

    heading("Średnie")
    block("Gwiazdka oznacza metrykę wybraną jako cel tego przebiegu.", size=10, gap=2)
    for item in metrics:
        label = str(item.get("label") or "")
        if item.get("goal"):
            label = f"* {label}"
        mean = float(item.get("mean") or 0) * 100
        score_row(label, f"{mean:.1f}%", bold=bool(item.get("goal")))
    pdf.ln(2)

    heading("Co mierzy każda metryka")
    for item in metrics:
        block(item.get("label") or "", bold=True, height=6, gap=0.4)
        block(item.get("about") or "", gap=3)

    heading("Przykłady")
    block(
        "Dla każdego losowania podane są wszystkie metryki, potem co zostało w dokumencie "
        "i lista zdań końcowych. Identyfikator faktu mówi, z którego artykułu pochodzi.",
        size=10,
    )
    if not examples:
        block("Brak przykładów.")
    for example in examples:
        block(f"Przykład {example.get('index', '')}", size=12, bold=True, height=7, gap=1)
        scores = example.get("scores") if isinstance(example.get("scores"), dict) else {}
        for item in metrics:
            value = float(scores.get(item.get("id"), 0) or 0) * 100
            mark = "* " if item.get("goal") else ""
            score_row(f"{mark}{item.get('label') or ''}", f"{value:.1f}%", bold=bool(item.get("goal")))
        pdf.ln(1)
        block(f"Brakujące nowe fakty: {names(example.get('missing'))}", size=10, gap=0.4)
        block(f"Szum w dokumencie: {names(example.get('noise'))}", size=10, gap=0.4)
        block(f"Skopiowane duplikaty: {names(example.get('copied'))}", size=10, gap=0.4)
        block(f"Podzbiory: {names(example.get('redundant'))}", size=10, gap=0.8)
        block("Dokument końcowy", size=10, bold=True, gap=0.4)
        document = example.get("document") if isinstance(example.get("document"), list) else []
        if not document:
            block("brak", size=10, gap=0.4)
        for sentence in document:
            block(sentence, size=10, gap=0.3)
        rule()

    pdf.output(path)
    return path


def _cos(value: object) -> str:
    if value is None:
        return "-"
    return f"{float(value):.3f}"


def save_weight_report(
    folder: str,
    source: str,
    others: list[str],
    pairs: list[dict],
    lead: float,
    previous: float,
    nxt: float,
    theta: float | None = None,
) -> str:
    WEIGHT_REPORTS.mkdir(parents=True, exist_ok=True)
    stamp = datetime.now().strftime("%Y-%m-%d %H:%M:%S")
    tag = f"p{previous:.2f}_l{lead:.2f}_n{nxt:.2f}"
    name = f"{datetime.now().strftime('%Y%m%d-%H%M%S')}_{folder[:40]}_{tag}.pdf"
    path = WEIGHT_REPORTS / name.replace("/", "_")

    scores = [float(pair.get("score") or 0) for pair in pairs]
    if scores:
        summary = f"n: {len(scores)}   min: {min(scores):.3f}   max: {max(scores):.3f}   mean: {sum(scores) / len(scores):.3f}"
    else:
        summary = "n: 0"

    pdf = FPDF(orientation="L", format="A4")
    pdf.set_auto_page_break(auto=True, margin=10)
    pdf.add_page()
    pdf.set_font("Helvetica", "B", 14)
    pdf.cell(0, 8, "ASK context window weight", new_x="LMARGIN", new_y="NEXT")
    pdf.set_font("Helvetica", size=10)
    for line in (
        f"date: {stamp}",
        f"folder: {folder}",
        f"source: {source}",
        f"others: {', '.join(others)}",
        f"previous: {previous:.2f}",
        f"lead: {lead:.2f}",
        f"next: {nxt:.2f}",
        "score = previous * cos(prev) + lead * cos(lead) + next * cos(next)",
        "neighbor cosine counts only when both windows have that neighbor",
        f"theta: {theta:.2f}" if theta is not None else "theta: none",
        summary,
        "",
    ):
        pdf.cell(0, 6, _text(line), new_x="LMARGIN", new_y="NEXT")

    pdf.set_font("Helvetica", size=8)
    with pdf.table(col_widths=WEIGHT_COLS) as table:
        head = table.row()
        for cell in ("score", "lead", "prev", "next", "file", "source", "other"):
            head.cell(cell)
        for pair in pairs:
            row = table.row()
            row.cell(f"{float(pair.get('score') or 0):.3f}")
            row.cell(_cos(pair.get("lead")))
            row.cell(_cos(pair.get("previous")))
            row.cell(_cos(pair.get("next")))
            row.cell(_text(f"{pair.get('file', '')} #{pair.get('other_index', '')}"))
            row.cell(_text(pair.get("source") or ""))
            row.cell(_text(pair.get("other") or ""))

    pdf.output(path)
    return str(path)
