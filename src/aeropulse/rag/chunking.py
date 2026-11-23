"""Découpage des documents Markdown en passages (FR-23, ADR-0019).

Un passage part d'une section (titre ``#`` à ``######``) d'un document, découpée en morceaux d'au
plus ``MAX_PASSAGE_CHARS`` caractères sur les limites de paragraphes, puis de lignes. Une section
courte (moins de ``MIN_PASSAGE_CHARS``) absorbe les sections suivantes du même document tant que
le total reste sous le plafond, leurs titres étant gardés dans le texte : les ADR, faites de
petites sections, donnent ainsi des passages qui se suffisent à eux-mêmes. Chaque passage garde
le chemin du document et le fil de titres de sa première section (« Document › Section ») pour
être cité. Les lignes commençant par ``#`` dans un bloc de code ne sont pas des titres.
"""

from __future__ import annotations

import re
from dataclasses import dataclass

MAX_PASSAGE_CHARS = 1200
MIN_PASSAGE_CHARS = 400
TITLE_SEPARATOR = " › "

_HEADING = re.compile(r"^(#{1,6})[ \t]+(.+?)[ \t]*#*[ \t]*$")
_FENCE = re.compile(r"^[ \t]{0,3}(```|~~~)")


@dataclass(frozen=True)
class Passage:
    path: str
    title: str
    text: str


def _cut_line(line: str, max_chars: int) -> list[str]:
    """Coupe une ligne trop longue sur les espaces (ou brutalement s'il n'y en a pas)."""
    pieces: list[str] = []
    rest = line
    while len(rest) > max_chars:
        cut = rest.rfind(" ", 0, max_chars + 1)
        if cut <= 0:
            cut = max_chars
        pieces.append(rest[:cut].rstrip())
        rest = rest[cut:].lstrip()
    if rest:
        pieces.append(rest)
    return pieces


def _blocks(body: str, max_chars: int) -> list[str]:
    """Paragraphes du corps ; un paragraphe trop long est réduit à ses lignes (tableaux)."""
    out: list[str] = []
    for paragraph in re.split(r"\n[ \t]*\n", body):
        paragraph = paragraph.strip("\n")
        if not paragraph.strip():
            continue
        if len(paragraph) <= max_chars:
            out.append(paragraph)
            continue
        for line in paragraph.split("\n"):
            out.extend(_cut_line(line, max_chars) if line.strip() else [])
    return out


def split_text(body: str, max_chars: int = MAX_PASSAGE_CHARS) -> list[str]:
    """Regroupe les paragraphes d'une section en morceaux d'au plus ``max_chars`` caractères."""
    chunks: list[str] = []
    current: list[str] = []
    size = 0
    for block in _blocks(body, max_chars):
        joiner = 2 if current else 0
        if current and size + joiner + len(block) > max_chars:
            chunks.append("\n\n".join(current))
            current, size, joiner = [], 0, 0
        current.append(block)
        size += joiner + len(block)
    if current:
        chunks.append("\n\n".join(current))
    return chunks


def _stem_title(path: str) -> str:
    name = path.rsplit("/", 1)[-1]
    return name[:-3] if name.lower().endswith(".md") else name


@dataclass(frozen=True)
class _Section:
    trail: tuple[str, ...]  # fil des titres sous le titre du document
    heading: str  # ligne de titre telle qu'écrite (vide pour l'introduction)
    body: str


def _sections(text: str) -> tuple[str, list[_Section]]:
    lines = text.replace("\r\n", "\n").replace("\r", "\n").split("\n")
    doc_title = ""
    sections: list[_Section] = []
    stack: list[tuple[int, str]] = []
    heading_line = ""
    body: list[str] = []
    in_fence = False

    def flush() -> None:
        trail = tuple(t for _, t in stack)
        sections.append(_Section(trail, heading_line, "\n".join(x.rstrip() for x in body)))
        body.clear()

    for line in lines:
        if _FENCE.match(line):
            in_fence = not in_fence
            body.append(line)
            continue
        heading = None if in_fence else _HEADING.match(line)
        if heading is None:
            body.append(line)
            continue
        flush()
        level, title = len(heading.group(1)), heading.group(2).strip()
        if level == 1 and not doc_title:
            doc_title, heading_line = title, ""
            stack.clear()
            continue
        while stack and stack[-1][0] >= level:
            stack.pop()
        stack.append((level, title))
        heading_line = f"{'#' * level} {title}"
    flush()
    return doc_title, sections


def split_markdown(
    path: str,
    text: str,
    max_chars: int = MAX_PASSAGE_CHARS,
    min_chars: int = MIN_PASSAGE_CHARS,
) -> list[Passage]:
    """Passages d'un document Markdown ; ``path`` est le chemin relatif (séparateur ``/``)."""
    doc_title, sections = _sections(text)
    doc_title = doc_title or _stem_title(path)
    passages: list[Passage] = []
    pending: Passage | None = None
    for section in sections:
        title = TITLE_SEPARATOR.join([doc_title, *section.trail])
        for i, chunk in enumerate(split_text(section.body, max_chars)):
            merged = f"{section.heading}\n{chunk}" if section.heading else chunk
            if (
                i == 0
                and pending is not None
                and len(pending.text) < min_chars
                and len(pending.text) + 2 + len(merged) <= max_chars
            ):
                pending = Passage(path, pending.title, f"{pending.text}\n\n{merged}")
                continue
            if pending is not None:
                passages.append(pending)
            pending = Passage(path, title, chunk)
    if pending is not None:
        passages.append(pending)
    return passages
