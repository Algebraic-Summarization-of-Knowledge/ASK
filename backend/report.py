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

    def paragraph(text: object, size: int = 11, gap: float = 2) -> None:
        pdf.set_font(family, size=size)
        pdf.multi_cell(pdf.epw, 5.5, line_of(text), align="L")
        pdf.ln(gap)

    def heading(text: str) -> None:
        pdf.ln(2)
        pdf.set_font(family, "B", 13)
        pdf.multi_cell(pdf.epw, 7, line_of(text), align="L")
        pdf.set_draw_color(190, 190, 190)
        pdf.line(pdf.l_margin, pdf.get_y(), pdf.w - pdf.r_margin, pdf.get_y())
        pdf.ln(3)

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

    pdf.set_font(family, "B", 16)
    pdf.multi_cell(pdf.epw, 9, "ASK benchmark", align="L")
    pdf.ln(1)
    paragraph(f"Data: {stamp}", gap=1)
    paragraph(f"Liczba przykładów: {payload.get('runs', len(examples))}. Każdy jest niżej rozpisany osobno.", gap=1)
    paragraph(f"Algorytm łączenia: {payload.get('scoreMode') or '-'}", gap=1)
    paragraph(f"Wstrzyknięcie: {payload.get('inject') or '-'}", gap=1)
    paragraph(f"Metryka celu: {payload.get('metric') or '-'}", gap=1)
    paragraph(
        "Wagi między faktami są losowane raz na przykład i zostają zamrożone. "
        "Zdania dostają etykietę z progów D, F, A i R. Kopiec scala w kolejności D, F, A, R."
    )

    heading("Średnie")
    paragraph("Gwiazdka oznacza metrykę wybraną jako cel tego przebiegu.", size=10, gap=2)
    for item in metrics:
        label = str(item.get("label") or "")
        if item.get("goal"):
            label = f"* {label}"
        mean = float(item.get("mean") or 0) * 100
        pdf.set_font(family, "B" if item.get("goal") else "", 11)
        pdf.cell(118, 7, line_of(label))
        pdf.cell(0, 7, f"{mean:.1f}%", new_x="LMARGIN", new_y="NEXT")
    pdf.ln(2)

    heading("Co mierzy każda metryka")
    for item in metrics:
        pdf.set_font(family, "B", 11)
        pdf.multi_cell(pdf.epw, 6, line_of(item.get("label") or ""), align="L")
        paragraph(item.get("about") or "", gap=3)

    heading("Przykłady")
    paragraph(
        "Dla każdego losowania podane są wszystkie metryki, potem co zostało w dokumencie "
        "i lista zdań końcowych. Identyfikator faktu mówi, z którego artykułu pochodzi.",
        size=10,
    )
    if not examples:
        paragraph("Brak przykładów.")
    for example in examples:
        pdf.set_font(family, "B", 12)
        pdf.multi_cell(pdf.epw, 7, line_of(f"Przykład {example.get('index', '')}"), align="L")
        scores = example.get("scores") if isinstance(example.get("scores"), dict) else {}
        for item in metrics:
            value = float(scores.get(item.get("id"), 0) or 0) * 100
            mark = "* " if item.get("goal") else ""
            pdf.set_font(family, "B" if item.get("goal") else "", 10)
            pdf.cell(118, 6, line_of(f"{mark}{item.get('label') or ''}"))
            pdf.cell(0, 6, f"{value:.1f}%", new_x="LMARGIN", new_y="NEXT")
        pdf.ln(1)
        paragraph(f"Brakujące nowe fakty: {names(example.get('missing'))}", size=10, gap=1)
        paragraph(f"Szum w dokumencie: {names(example.get('noise'))}", size=10, gap=1)
        paragraph(f"Skopiowane duplikaty: {names(example.get('copied'))}", size=10, gap=1)
        paragraph(f"Podzbiory: {names(example.get('redundant'))}", size=10, gap=1)
        pdf.set_font(family, "B", 10)
        pdf.multi_cell(pdf.epw, 5.5, "Dokument końcowy", align="L")
        document = example.get("document") if isinstance(example.get("document"), list) else []
        if not document:
            paragraph("brak", size=10, gap=1)
        for sentence in document:
            paragraph(sentence, size=10, gap=0.4)
        rule()

    pdf.output(path)
    return path


def save_class_benchmark_report(payload: dict) -> Path:
    folder = REPORTS / "benchmark"
    folder.mkdir(parents=True, exist_ok=True)
    stamp = datetime.now().strftime("%Y-%m-%d %H:%M:%S")
    path = folder / f"{datetime.now().strftime('%Y%m%d-%H%M%S')}_klasy.pdf"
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

    def block(text: object, size: int = 11, bold: bool = False, gap: float = 1.4) -> None:
        pdf.set_x(pdf.l_margin)
        pdf.set_font(family, "B" if bold else "", size)
        pdf.multi_cell(pdf.epw, 5.5, line_of(text), align="L", new_x="LMARGIN", new_y="NEXT")
        if gap:
            pdf.ln(gap)

    def heading(text: str) -> None:
        pdf.ln(2)
        block(text, size=13, bold=True, gap=1)
        pdf.set_draw_color(190, 190, 190)
        pdf.line(pdf.l_margin, pdf.get_y(), pdf.w - pdf.r_margin, pdf.get_y())
        pdf.ln(3)

    settings = [str(item) for item in (payload.get("settings") or []) if str(item).strip()]
    experiments = [item for item in (payload.get("experiments") or []) if isinstance(item, dict)]
    means = [item for item in (payload.get("means") or []) if isinstance(item, dict)]

    block("ASK, powtórzenie eksperymentu na klasach", size=16, bold=True, gap=2)
    block(f"Data: {stamp}", size=10, gap=1)
    block(
        f"Liczba dokumentów: {payload.get('runs', len(experiments))}. "
        "Każdy dokument losuje wagi i skład zbiorów od nowa, przy tych samych ustawieniach.",
        size=10,
        gap=2,
    )
    heading("Ustawienia")
    for line in settings:
        block(line, size=10, gap=1)
    if not settings:
        block("Brak opisu ustawień.", size=10)

    heading("Dokumenty")
    if not experiments:
        block("Brak dokumentów.")
    for item in experiments:
        block(f"Dokument {item.get('index', '')}", size=12, bold=True, gap=1)
        block(f"Dane. {item.get('data') or 'brak opisu'}", size=10, gap=1)
        results = item.get("results") if isinstance(item.get("results"), list) else []
        if not results:
            block("Wyniki. brak", size=10, gap=2)
        for result in results:
            block(f"Wynik. {result}", size=10, gap=0.6)
        pdf.ln(1.5)

    heading("Średnie")
    if not means:
        block("Brak średnich.")
    for item in means:
        block(f"{item.get('label') or ''}: {item.get('value') or ''}", size=11, bold=True, gap=1)

    pdf.output(path)
    return path


def save_diverse_article_report(payload: dict) -> Path:
    folder = REPORTS / "benchmark"
    folder.mkdir(parents=True, exist_ok=True)
    stamp = datetime.now().strftime("%Y-%m-%d %H:%M:%S")
    path = folder / f"{datetime.now().strftime('%Y%m%d-%H%M%S')}_diversesumm.pdf"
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

    def block(text: object, size: int = 11, bold: bool = False, gap: float = 1.4) -> None:
        pdf.set_x(pdf.l_margin)
        pdf.set_font(family, "B" if bold else "", size)
        pdf.multi_cell(pdf.epw, 5.5, line_of(text), align="L", new_x="LMARGIN", new_y="NEXT")
        if gap:
            pdf.ln(gap)

    def heading(text: str) -> None:
        pdf.ln(2)
        block(text, size=13, bold=True, gap=1)
        pdf.set_draw_color(190, 190, 190)
        pdf.line(pdf.l_margin, pdf.get_y(), pdf.w - pdf.r_margin, pdf.get_y())
        pdf.ln(3)

    block("ASK, artykuł z DiverseSumm", size=16, bold=True, gap=2)
    block(f"Data: {stamp}", size=10, gap=1)
    block(f"Dział: {payload.get('folder') or ''}", size=10, gap=1)
    block(f"Źródło: {payload.get('source') or ''}", size=10, gap=1)
    others = payload.get("others") if isinstance(payload.get("others"), list) else []
    block("Reszta: " + (", ".join(str(item) for item in others) if others else "brak"), size=10, gap=1)
    block(
        "Skala od −1 do 1. Podobieństwo to cosinus zdań MiniLM.",
        size=10,
        gap=2,
    )

    heading("Progi")
    for line in payload.get("thresholds") or []:
        block(line, size=10, gap=0.8)
    heading("Dlaczego te progi")
    for line in payload.get("why") or []:
        block(line, size=10, gap=0.8)
    heading("Podobieństwa")
    for line in payload.get("stats") or []:
        block(line, size=10, gap=0.8)
    heading("Scalanie")
    for line in payload.get("merge") or []:
        block(line, size=10, gap=0.8)

    heading("Artykuł")
    document = payload.get("document") if isinstance(payload.get("document"), list) else []
    if not document:
        block("Brak zdań.", size=10)
    for index, sentence in enumerate(document, start=1):
        block(f"{index}. {sentence}", size=10, gap=0.8)

    pdf.output(path)
    return path


def save_diverse_benchmark_report(payload: dict) -> Path:
    folder = REPORTS / "benchmark"
    folder.mkdir(parents=True, exist_ok=True)
    stamp = datetime.now().strftime("%Y-%m-%d %H:%M:%S")
    path = folder / f"{datetime.now().strftime('%Y%m%d-%H%M%S')}_diversesumm_benchmark.pdf"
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

    def block(text: object, size: int = 11, bold: bool = False, gap: float = 1.4) -> None:
        pdf.set_x(pdf.l_margin)
        pdf.set_font(family, "B" if bold else "", size)
        pdf.multi_cell(pdf.epw, 5.5, line_of(text), align="L", new_x="LMARGIN", new_y="NEXT")
        if gap:
            pdf.ln(gap)

    def heading(text: str) -> None:
        pdf.ln(2)
        block(text, size=13, bold=True, gap=1)
        pdf.set_draw_color(190, 190, 190)
        pdf.line(pdf.l_margin, pdf.get_y(), pdf.w - pdf.r_margin, pdf.get_y())
        pdf.ln(3)

    block("ASK, benchmark DiverseSumm", size=16, bold=True, gap=2)
    block(f"Data: {stamp}", size=10, gap=1)
    block(
        "Każdy temat scala artykuł źródłowy z pozostałymi artykułami tego tematu. "
        "Progi i sposób liczenia są te same dla wszystkich tematów.",
        size=10,
        gap=2,
    )

    heading("Ustawienia")
    for line in payload.get("settings") or []:
        block(line, size=10, gap=0.8)
    heading("Dlaczego te progi")
    for line in payload.get("why") or []:
        block(line, size=10, gap=0.8)

    heading("Tematy")
    topics = payload.get("topics") if isinstance(payload.get("topics"), list) else []
    if not topics:
        block("Brak tematów.", size=10)
    for item in topics:
        if not isinstance(item, dict):
            continue
        block(str(item.get("folder") or ""), size=11, bold=True, gap=0.6)
        for line in item.get("lines") or []:
            block(line, size=10, gap=0.4)
        pdf.ln(1)

    heading("Średnie")
    means = payload.get("means") if isinstance(payload.get("means"), list) else []
    if not means:
        block("Brak średnich.", size=10)
    for item in means:
        if isinstance(item, dict):
            block(f"{item.get('label') or ''}: {item.get('value') or ''}", size=11, bold=True, gap=0.8)

    heading("Odczyt przebiegu")
    notes = payload.get("notes") if isinstance(payload.get("notes"), list) else []
    if not notes:
        block("Brak odczytu.", size=10)
    for line in notes:
        block(line, size=10, gap=0.8)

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
