"""Outil search_documentation : recherche dans la documentation du projet (FR-23, ADR-0019).

Interroge l'index lexical local (``aeropulse.rag``) ; aucune Knowledge Base, aucun appel réseau,
aucun accès au système de fichiers au moment de la requête. Le modèle de langage ne fournit
qu'une requête courte (caractères en liste blanche) et un nombre de passages plafonné à 5 : il ne
peut ni choisir un fichier ni lire autre chose que les passages indexés.

La sortie porte ``source: "documentation"`` pour que la réponse distingue ces extraits des
résultats analytiques. Elle ne renvoie ni la requête ni ``top_k`` : le garde-fou des chiffres
(``assistant.grounding``) autorise les nombres présents dans les résultats d'outils, et un nombre
glissé dans la requête par le modèle ne doit pas devenir « citable ».
"""

from __future__ import annotations

import re
from typing import Any

from aeropulse.rag import DocumentIndex, tokenize
from aeropulse.tools.schemas import ToolError, ToolSpec

SOURCE = "documentation"
MAX_QUERY_CHARS = 200
MAX_TOP_K = 5
DEFAULT_TOP_K = 3
# Lettres (accentuées comprises), chiffres, espaces (insécables compris :  ,  ) et
# ponctuation courante d'une question (dont ’ « ») ; ni retour à la ligne, ni balise, ni
# accolade, ni caractère de contrôle.
_QUERY = re.compile(r"[\w   '’?!.,:;()/%+&«»\"-]+")

SEARCH = ToolSpec(
    name="search_documentation",
    description="Recherche dans la documentation du projet AeroPulse (définitions, méthodologie, "
    "décisions, limites, architecture). Renvoie des extraits avec le chemin du document : ce "
    "ne sont pas des résultats calculés sur les données de vols.",
    properties={
        "query": {
            "type": "string",
            "maxLength": MAX_QUERY_CHARS,
            "description": "Mots-clés descriptifs en français (recherche lexicale), ex. "
            "« horizon de prédiction T-2h » plutôt qu'un sigle seul",
        },
        "top_k": {
            "type": "integer",
            "minimum": 1,
            "maximum": MAX_TOP_K,
            "description": f"Nombre d'extraits (1 à {MAX_TOP_K}, {DEFAULT_TOP_K} par défaut)",
        },
    },
    required=("query",),
)


def _query(args: dict[str, Any]) -> str:
    query = str(args["query"]).strip()
    if not query:
        raise ToolError(f"{SEARCH.name} : query vide")
    if not _QUERY.fullmatch(query):
        raise ToolError(f"{SEARCH.name} : query contient des caractères non autorisés")
    if not tokenize(query):
        raise ToolError(f"{SEARCH.name} : query sans mot-clé exploitable, reformuler")
    return query


def _top_k(args: dict[str, Any]) -> int:
    top_k = int(args.get("top_k", DEFAULT_TOP_K))
    if top_k < 1:
        raise ToolError(f"{SEARCH.name} : top_k doit valoir au moins 1")
    return min(top_k, MAX_TOP_K)  # plafonné


def search_documentation(index: DocumentIndex, args: dict[str, Any]) -> dict[str, Any]:
    hits = index.search(_query(args), _top_k(args))
    return {
        "source": SOURCE,
        "passages": [hit.as_dict() for hit in hits],
        "note": "extraits de la documentation du projet, pas des résultats analytiques ; "
        "citer le chemin (path) du document"
        + ("" if hits else " ; aucun extrait trouvé : le dire, ne rien inventer"),
    }
