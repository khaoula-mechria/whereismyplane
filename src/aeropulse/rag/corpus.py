"""Corpus documentaire du RAG local : ``README.md`` et ``docs/**/*.md`` uniquement (ADR-0019).

Rien d'autre n'est lu : ni ``data/``, ni code, ni fichiers cachés (``.env``…), ni liens
symboliques, ni fichiers hors de la racine. Chaque document passe par un contrôle de secrets
fourni par l'appelant (les scripts utilisent les motifs de ``scripts/check_secrets.py``) : un
document suspect arrête la construction, sans que la valeur détectée soit affichée.
"""

from __future__ import annotations

from collections.abc import Callable
from pathlib import Path

from aeropulse.rag.chunking import Passage, split_markdown
from aeropulse.rag.index import DocumentIndex, RagIndexError

ROOT_FILES = ("README.md",)
DOC_DIR = "docs"
EXCLUDED_PARTS = frozenset({"data", "build", "dist", "node_modules", "cdk.out", "frontend"})
MAX_DOCUMENT_BYTES = 512 * 1024

SecretCheck = Callable[[str], list[str]]
"""Renvoie les libellés des motifs de secret trouvés dans un texte (liste vide si aucun)."""


def _indexable(root: Path, path: Path) -> bool:
    rel = path.relative_to(root)
    if path.is_symlink() or not path.is_file() or path.suffix.lower() != ".md":
        return False
    if any(part.startswith(".") or part.lower() in EXCLUDED_PARTS for part in rel.parts):
        return False
    return path.resolve().is_relative_to(root.resolve())


def corpus_files(root: Path) -> list[Path]:
    """Documents indexés, triés par chemin relatif."""
    candidates = [root / name for name in ROOT_FILES]
    docs = root / DOC_DIR
    if docs.is_dir() and not docs.is_symlink():
        candidates.extend(docs.rglob("*.md"))
    selected = {p for p in candidates if p.exists() and _indexable(root, p)}
    return sorted(selected, key=lambda p: p.relative_to(root).as_posix())


def corpus_passages(root: Path, secret_check: SecretCheck) -> list[Passage]:
    passages: list[Passage] = []
    for path in corpus_files(root):
        rel = path.relative_to(root).as_posix()
        if path.stat().st_size > MAX_DOCUMENT_BYTES:
            raise RagIndexError(f"document trop volumineux pour l'index : {rel}")
        text = path.read_text(encoding="utf-8")
        found = secret_check(text)
        if found:
            raise RagIndexError(f"secret possible ({', '.join(found)}) dans {rel} : non indexé")
        passages.extend(split_markdown(rel, text))
    return passages


def build_index(root: Path, *, secret_check: SecretCheck) -> DocumentIndex:
    passages = corpus_passages(root, secret_check)
    if not passages:
        raise RagIndexError(f"aucun document à indexer sous {root}")
    return DocumentIndex.from_passages(passages)
