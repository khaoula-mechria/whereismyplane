"""Construit l'index RAG local (BM25) de la documentation AeroPulse (FR-23, ADR-0019 proposée).

Lit uniquement ``README.md`` et ``docs/**/*.md`` (jamais ``data/``) ; un document contenant un
motif de secret (``scripts/check_secrets.py``) arrête la construction. Écrit un JSON déterministe,
par défaut ``build/rag/docs_index.json`` (ignoré par git). Aucune ressource AWS.

Commandes :
- ``uv run python scripts/build_rag_index.py`` — construire l'index ;
- ``uv run python scripts/build_rag_index.py --query "qu'est-ce que l'horizon T-2h ?"`` — construire
  puis afficher les passages trouvés (contrôle manuel).

Pour l'utiliser en local avec ``/v1/chat`` : ``AEROPULSE_RAG_INDEX=build/rag/docs_index.json``.
L'image d'exécution l'embarque automatiquement (``scripts/build_lambda_context.py``).
"""

from __future__ import annotations

import argparse
import io
import json
import sys
from collections.abc import Sequence
from pathlib import Path

import check_secrets
from aeropulse import rag

ROOT = Path(__file__).resolve().parent.parent
DEFAULT_OUT = ROOT / "build" / "rag" / rag.PACKAGED_INDEX_NAME


def secret_labels(text: str) -> list[str]:
    """Libellés des motifs de secret présents (jamais la valeur détectée)."""
    return [label for label, rx in check_secrets.PATTERNS.items() if rx.search(text)]


def build(root: Path, out: Path) -> dict[str, object]:
    index = rag.build_index(root, secret_check=secret_labels)
    rag.save_index(index, out)
    return {
        "out": str(out),
        "documents": len(index.documents),
        "passages": len(index),
        "bytes": out.stat().st_size,
    }


def main(argv: Sequence[str] | None = None) -> int:
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--root", type=Path, default=ROOT)
    p.add_argument("--out", type=Path, default=DEFAULT_OUT)
    p.add_argument("--query", help="afficher les passages trouvés pour cette requête")
    p.add_argument("--top-k", type=int, default=3)
    args = p.parse_args(argv)
    for stream in (sys.stdout, sys.stderr):  # console Windows : pas d'échec sur « → »
        if isinstance(stream, io.TextIOWrapper):
            stream.reconfigure(errors="replace")
    try:
        info = build(args.root, args.out)
    except rag.RagIndexError as exc:
        print(f"ÉCHEC : {exc}", file=sys.stderr)
        return 1
    print(json.dumps(info, indent=2, ensure_ascii=False))
    if args.query:
        for hit in rag.load_index(args.out).search(args.query, args.top_k):
            print(f"{hit.score:8.3f}  {hit.passage.path}  —  {hit.passage.title}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
