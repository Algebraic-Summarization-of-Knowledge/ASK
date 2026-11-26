import re

from llm import generate

MASTER = """Rewrite the sentences below into ONE sentence in the same language. Combine every detail. Do not output the original sentences in sequence. Do not add facts. If two sentences conflict, keep both versions in that sentence and mark the conflict. Output only that sentence.

Sentences:
"""

RETRY = """Your previous answer only repeated the sentences. Rewrite them into ONE sentence in the same language. Combine every detail. Do not add facts. If they conflict, keep both versions in that sentence and mark the conflict. Output only that sentence.

Sentences:
"""


def _norm(text: str) -> str:
    text = re.sub(r"^\s*\d+\.\s*", "", text, flags=re.M)
    text = re.sub(r"[^\w\s]", " ", text.lower(), flags=re.U)
    return re.sub(r"\s+", " ", text).strip()


def _copied(clean: list[str], text: str) -> bool:
    got = _norm(text)
    numbered = " ".join(f"{i}. {sentence}" for i, sentence in enumerate(clean, start=1))
    return got in {_norm(" ".join(clean)), _norm("\n".join(clean)), _norm(numbered)}


def fuse(sentences: list[str], model: str | None = None) -> str:
    clean = [text.strip() for text in sentences if text.strip()]
    if len(clean) < 2:
        raise ValueError("Podaj co najmniej dwa zdania.")

    numbered = "\n".join(f"{i}. {text}" for i, text in enumerate(clean, start=1))
    text = generate(f"{MASTER}{numbered}", model=model)
    if _copied(clean, text):
        text = generate(f"{RETRY}{numbered}", model=model)
    return text
