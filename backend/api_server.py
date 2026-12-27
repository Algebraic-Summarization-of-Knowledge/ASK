import json
import sys
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlparse

from analyze import analyze


HOST = "127.0.0.1"
PORT = 8000
PROJECT_ROOT = Path(__file__).resolve().parent.parent
CORPUS = PROJECT_ROOT / "corpus"
sys.path.append(str(PROJECT_ROOT / "import"))


def _list_topics() -> list[dict]:
    topics = []
    if not CORPUS.exists():
        return topics
    for folder in sorted(path for path in CORPUS.iterdir() if path.is_dir()):
        articles = []
        for path in sorted(folder.glob("article_*.json")):
            data = json.loads(path.read_text(encoding="utf-8"))
            articles.append({"file": path.name, "title": str(data.get("title") or path.name)})
        if articles:
            topics.append({"folder": folder.name, "articles": articles})
    return topics


def _model(payload: dict) -> str | None:
    name = str(payload.get("model") or "").strip()
    return name or None


class Handler(BaseHTTPRequestHandler):
    def _write_bytes(self, body: bytes, content_type: str, filename: str) -> None:
        self.send_response(200)
        self.send_header("Content-Type", content_type)
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Content-Disposition", f'attachment; filename="{filename}"')
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Headers", "Content-Type")
        self.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
        self.end_headers()
        self.wfile.write(body)

    def _write_json(self, payload: dict, status_code: int = 200) -> None:
        body = json.dumps(payload, ensure_ascii=False).encode("utf-8")
        self.send_response(status_code)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Headers", "Content-Type")
        self.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
        self.end_headers()
        self.wfile.write(body)

    def do_OPTIONS(self) -> None:
        self._write_json({}, status_code=204)

    def do_GET(self) -> None:
        path = urlparse(self.path).path
        if path == "/api/labels":
            from judge import LABELS, PRE_PROMPT
            from llm import MODEL, list_models

            self._write_json(
                {"labels": list(LABELS), "prompt": PRE_PROMPT, "model": MODEL, "models": list_models()}
            )
            return
        if path == "/api/context-weight/result":
            saved = PROJECT_ROOT / "data" / "weights" / "result.json"
            if not saved.is_file():
                self._write_json({"error": "Brak zapisanego wyniku."}, status_code=404)
                return
            self._write_json(json.loads(saved.read_text(encoding="utf-8")))
            return
        if path != "/api/topics":
            self._write_json({"error": "Nieznany endpoint."}, status_code=404)
            return
        from llm import MODEL, list_models

        self._write_json({"topics": _list_topics(), "model": MODEL, "models": list_models()})

    def do_POST(self) -> None:
        try:
            payload = json.loads(self.rfile.read(int(self.headers.get("Content-Length", "0"))))
            if self.path == "/api/fusion":
                from fusion import fuse

                sentences = [str(item) for item in payload.get("sentences", [])]
                self._write_json({"text": fuse(sentences, _model(payload))})
                return
            if self.path == "/api/judge":
                from judge import classify

                self._write_json(
                    {
                        "label": classify(
                            payload.get("source") or {},
                            payload.get("other") or {},
                            _model(payload),
                        )
                    }
                )
                return
            if self.path == "/api/benchmark-report":
                from report import save_benchmark_report

                path = save_benchmark_report(payload)
                self._write_bytes(path.read_bytes(), "application/pdf", path.name)
                return
            if self.path == "/api/class-benchmark-report":
                from report import save_class_benchmark_report

                path = save_class_benchmark_report(payload)
                self._write_bytes(path.read_bytes(), "application/pdf", path.name)
                return
            if self.path == "/api/report":
                from report import save_report

                path = save_report(
                    str(payload.get("folder") or "topic"),
                    str(payload.get("source") or ""),
                    [str(name) for name in payload.get("others") or [] if name],
                    list(payload.get("pairs") or []),
                    _model(payload),
                )
                self._write_json({"file": path})
                return
            if self.path == "/api/import/extract":
                from pdf import articles_from_files

                self._write_json({"articles": articles_from_files(payload.get("files") or [])})
                return
            if self.path == "/api/import/convert":
                from convert import convert_articles

                self._write_json(
                    convert_articles(
                        list(payload.get("articles") or []),
                        str(payload.get("source") or ""),
                        [str(name) for name in payload.get("others") or [] if name],
                    )
                )
                return
            if self.path == "/api/context-weight/analyze":
                from weights.run import analyze_corpus

                self._write_json(analyze_corpus(CORPUS))
                return
            if self.path == "/api/diverse-play":
                from diverse_play import load_topic

                folder = Path(str(payload.get("folder", ""))).name
                source = Path(str(payload.get("source", ""))).name
                others = [Path(str(name)).name for name in payload.get("others", []) if name]
                if not folder or not source or not others:
                    raise ValueError("Wybierz dział, artykuł źródłowy i co najmniej jeden pozostały.")
                self._write_json(
                    load_topic(
                        CORPUS,
                        folder,
                        source,
                        others,
                        mix=bool(payload.get("mix")),
                        seed=int(payload.get("seed") or 1),
                        mix_negative=bool(payload.get("mixNegative", True)),
                    )
                )
                return
            if self.path == "/api/diverse-article-report":
                from report import save_diverse_article_report

                path = save_diverse_article_report(payload)
                self._write_bytes(path.read_bytes(), "application/pdf", path.name)
                return
            if self.path == "/api/diverse-benchmark-topic":
                from diverse_play import run_benchmark_topic

                self._write_json(
                    run_benchmark_topic(
                        CORPUS,
                        str(payload.get("folder") or ""),
                        str(payload.get("sourceMode") or "random"),
                        int(payload.get("seed") or 1),
                        payload.get("limits"),
                        bool(payload.get("context")),
                    )
                )
                return
            if self.path == "/api/diverse-benchmark-report":
                from report import save_diverse_benchmark_report

                path = save_diverse_benchmark_report(payload)
                self._write_bytes(path.read_bytes(), "application/pdf", path.name)
                return
            if self.path == "/api/diverse-embed":
                from diverse_play import embed_sentences

                self._write_json(embed_sentences([str(text) for text in payload.get("texts") or []]))
                return
            if self.path == "/api/context-weight":
                from analyze import context_weight

                lead = float(payload.get("lead"))
                previous = float(payload.get("prev", payload.get("neighbor")))
                nxt = float(payload.get("next", payload.get("neighbor")))
                raw_theta = payload.get("theta")
                theta = None if raw_theta is None else float(raw_theta)
                weights = (lead, previous, nxt)
                if any(value != value or value < 0 or value > 1 for value in weights):
                    raise ValueError("Wagi previous, lead i next muszą być z zakresu 0–1.")
                if lead == 0 and previous == 0 and nxt == 0:
                    raise ValueError("Wagi są zerowe.")
                folder = Path(str(payload.get("folder", ""))).name
                source = Path(str(payload.get("source", ""))).name
                others = [Path(str(name)).name for name in payload.get("others", []) if name]
                if not folder or not source or not others:
                    raise ValueError("Wybierz zbiór, source i co najmniej jeden inny artykuł.")
                self._write_json(context_weight(CORPUS / folder, source, others, lead, previous, nxt, theta))
                return
            if self.path != "/api/convert":
                self._write_json({"error": "Nieznany endpoint."}, status_code=404)
                return

            folder = Path(str(payload.get("folder", ""))).name
            source = Path(str(payload.get("source", ""))).name
            others = [Path(str(name)).name for name in payload.get("others", []) if name]
            self._write_json(analyze(CORPUS / folder, source, others))
        except Exception as exc:
            self._write_json({"error": str(exc)}, status_code=400)


def main() -> None:
    server = ThreadingHTTPServer((HOST, PORT), Handler)
    print(f"API server listening on http://{HOST}:{PORT}", flush=True)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        server.server_close()


if __name__ == "__main__":
    main()
