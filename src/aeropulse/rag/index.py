"""Index lexical BM25 en Python pur, sérialisé en JSON (FR-23, ADR-0019).

Aucun modèle d'embedding ni magasin vectoriel : le texte est normalisé (minuscules, accents
retirés), découpé en mots, privé des mots vides français et anglais, réduit au singulier par une
règle simple (``retards`` → ``retard``). Les identifiants du projet contenant un chiffre (``T-1h``,
``FR-23``, ``ADR-0003``, ``us-east-1``) sont gardés entiers en plus de leurs parties, et les zéros
de tête sont retirés (``0003`` → ``3``). Les mots du titre de section comptent double.
``b = 0,5`` (normalisation de longueur modérée) : les sections très courtes ne l'emportent pas
systématiquement sur les sections explicatives.

Le fichier sérialisé porte un format, une version, la version du découpage en mots et les
paramètres : un index produit autrement est refusé (le reconstruire avec
``scripts/build_rag_index.py``).
"""

from __future__ import annotations

import json
import math
import re
import unicodedata
from collections import Counter
from collections.abc import Iterable, Mapping, Sequence
from dataclasses import dataclass
from pathlib import Path
from typing import Any

from aeropulse.rag.chunking import Passage

FORMAT = "aeropulse-rag-bm25"
VERSION = 1
TOKENIZER_VERSION = 1
K1 = 1.5
B = 0.5
TITLE_WEIGHT = 2
SCORE_DECIMALS = 3

_WORD = re.compile(r"[a-z0-9]+(?:-[a-z0-9]+)*")
_MAX_COMPOUND_PARTS = 3
# Mots vides (accents retirés) et mots de formulation d'une question (« veut dire »…).
_STOPWORDS_TEXT = """
    a ai as au aux avec c ca ce ces cet cette ceci cela comme comment d dans de des donc du elle
    elles en est et etre ete eu il ils j je l la le les leur leurs lui m ma mais me mes moi mon n
    ne ni nos notre nous on ont or ou par pas peu peut plus pour pourquoi qu quand que quel quelle
    quelles quels qui quoi s sa sans se ses si son sont sur t ta te tes toi ton tous tout toute
    toutes tu un une vos votre vous y
    veut dire signifie definition definit explique expliquer
    an and are be by for from how in is it of on or that the this to what when where which why
    with
"""
STOPWORDS = frozenset(_STOPWORDS_TEXT.split())


def _params() -> dict[str, float]:
    return {"k1": K1, "b": B, "title_weight": TITLE_WEIGHT}


class RagIndexError(ValueError):
    """Index absent, illisible, d'un autre format ou construit par une autre version."""


def normalize(text: str) -> str:
    """Minuscules, sans accents, apostrophes typographiques unifiées."""
    decomposed = unicodedata.normalize("NFKD", text.lower().replace("’", "'"))
    return "".join(c for c in decomposed if not unicodedata.combining(c))


def _strip_zeros(part: str) -> str:
    if not part.isdigit():
        return part
    return part.lstrip("0") or "0"


def _stem(word: str) -> str:
    if len(word) > 3 and word[-1] in "sx" and not word[-2].isdigit():
        return word[:-1]
    return word


def tokenize(text: str) -> list[str]:
    """Termes indexables d'un texte (même traitement pour les documents et les requêtes)."""
    tokens: list[str] = []
    for match in _WORD.finditer(normalize(text)):
        parts = [_strip_zeros(p) for p in match.group().split("-")]
        if 1 < len(parts) <= _MAX_COMPOUND_PARTS and any(c.isdigit() for c in match.group()):
            tokens.append("-".join(parts))
        for part in parts:
            if part in STOPWORDS or (len(part) < 2 and not part.isdigit()):
                continue
            tokens.append(_stem(part))
    return tokens


@dataclass(frozen=True)
class Hit:
    passage: Passage
    score: float

    def as_dict(self) -> dict[str, Any]:
        p = self.passage
        return {"path": p.path, "title": p.title, "text": p.text, "score": self.score}


class DocumentIndex:
    """Passages et fréquences de termes ; recherche BM25 (k1 = 1,5 ; b = 0,5)."""

    def __init__(self, passages: Sequence[Passage], terms: Sequence[Mapping[str, int]]) -> None:
        if len(passages) != len(terms):
            raise RagIndexError("index incohérent : passages et termes de tailles différentes")
        self._passages = list(passages)
        self._terms = [dict(t) for t in terms]
        self._lengths = [sum(t.values()) for t in self._terms]
        self._avg_length = (sum(self._lengths) / len(self._lengths)) if self._lengths else 0.0
        df: Counter[str] = Counter()
        for t in self._terms:
            df.update(t.keys())
        n = len(passages)
        self._idf = {term: math.log(1 + (n - d + 0.5) / (d + 0.5)) for term, d in df.items()}

    @classmethod
    def from_passages(cls, passages: Iterable[Passage]) -> DocumentIndex:
        items = list(passages)
        terms: list[dict[str, int]] = []
        for p in items:
            counts = Counter(tokenize(p.text))
            for term in tokenize(p.title):
                counts[term] += TITLE_WEIGHT
            terms.append(dict(sorted(counts.items())))
        return cls(items, terms)

    def __len__(self) -> int:
        return len(self._passages)

    @property
    def documents(self) -> list[str]:
        return sorted({p.path for p in self._passages})

    def search(self, query: str, top_k: int) -> list[Hit]:
        """``top_k`` passages de score strictement positif, du plus au moins pertinent."""
        terms = set(tokenize(query))
        if not terms or top_k < 1 or self._avg_length == 0:
            return []
        scored: list[tuple[float, int]] = []
        for i, tf in enumerate(self._terms):
            norm = K1 * (1 - B + B * self._lengths[i] / self._avg_length)
            score = sum(self._idf[t] * tf[t] * (K1 + 1) / (tf[t] + norm) for t in terms if t in tf)
            if score > 0:
                scored.append((score, i))
        scored.sort(key=lambda item: (-item[0], item[1]))
        return [Hit(self._passages[i], round(score, SCORE_DECIMALS)) for score, i in scored[:top_k]]

    # ------------------------------------------------------------------ sérialisation
    def to_dict(self) -> dict[str, Any]:
        return {
            "format": FORMAT,
            "version": VERSION,
            "tokenizer": TOKENIZER_VERSION,
            "params": _params(),
            "documents": self.documents,
            "passages": [
                {"path": p.path, "title": p.title, "text": p.text, "terms": t}
                for p, t in zip(self._passages, self._terms, strict=True)
            ],
        }

    @classmethod
    def from_dict(cls, data: object) -> DocumentIndex:
        if not isinstance(data, dict) or data.get("format") != FORMAT:
            raise RagIndexError("fichier qui n'est pas un index AeroPulse")
        if (
            data.get("version") != VERSION
            or data.get("tokenizer") != TOKENIZER_VERSION
            or data.get("params") != _params()
        ):
            raise RagIndexError(
                "index construit par une autre version : relancer scripts/build_rag_index.py"
            )
        raw = data.get("passages")
        if not isinstance(raw, list):
            raise RagIndexError("index sans passages")
        passages: list[Passage] = []
        terms: list[dict[str, int]] = []
        for item in raw:
            if not isinstance(item, dict):
                raise RagIndexError("passage mal formé")
            fields = [item.get(k) for k in ("path", "title", "text")]
            counts = item.get("terms")
            if not all(isinstance(f, str) for f in fields) or not isinstance(counts, dict):
                raise RagIndexError("passage mal formé")
            if not all(
                isinstance(k, str) and isinstance(v, int) and not isinstance(v, bool) and v > 0
                for k, v in counts.items()
            ):
                raise RagIndexError("fréquences de termes mal formées")
            passages.append(Passage(str(fields[0]), str(fields[1]), str(fields[2])))
            terms.append({str(k): int(v) for k, v in counts.items()})
        return cls(passages, terms)


def save_index(index: DocumentIndex, path: Path) -> Path:
    """Écrit l'index en JSON déterministe (mêmes documents → mêmes octets)."""
    path.parent.mkdir(parents=True, exist_ok=True)
    text = json.dumps(index.to_dict(), ensure_ascii=False, sort_keys=True, separators=(",", ":"))
    path.write_text(text + "\n", encoding="utf-8")
    return path


def load_index(path: Path) -> DocumentIndex:
    try:
        data = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, UnicodeDecodeError, json.JSONDecodeError) as exc:
        raise RagIndexError(f"index illisible : {path.name}") from exc
    return DocumentIndex.from_dict(data)
