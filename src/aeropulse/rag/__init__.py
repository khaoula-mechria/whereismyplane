"""RAG local et lexical sur la documentation du projet (FR-23, ADR-0019 proposée).

Version de test à coût nul : ni Knowledge Base Bedrock ni magasin vectoriel (D-15 : choix du
magasin différé). ``corpus`` choisit les documents (``README.md``, ``docs/**/*.md``), ``chunking``
les découpe en passages titrés, ``index`` calcule et sérialise un index BM25. L'index est construit
par ``scripts/build_rag_index.py`` et embarqué dans l'image d'exécution sous ``PACKAGED_INDEX``
(``scripts/build_lambda_context.py``). Ne dépend ni de Bedrock ni de ``api/``.
"""

from __future__ import annotations

from pathlib import Path

from aeropulse.rag.chunking import Passage, split_markdown
from aeropulse.rag.corpus import SecretCheck, build_index, corpus_files
from aeropulse.rag.index import (
    DocumentIndex,
    Hit,
    RagIndexError,
    load_index,
    save_index,
    tokenize,
)

PACKAGED_INDEX_NAME = "docs_index.json"
PACKAGED_INDEX = Path(__file__).with_name(PACKAGED_INDEX_NAME)
"""Emplacement de l'index dans l'image d'exécution (absent d'un dépôt fraîchement cloné)."""

__all__ = [
    "PACKAGED_INDEX",
    "PACKAGED_INDEX_NAME",
    "DocumentIndex",
    "Hit",
    "Passage",
    "RagIndexError",
    "SecretCheck",
    "build_index",
    "corpus_files",
    "load_index",
    "save_index",
    "split_markdown",
    "tokenize",
]
