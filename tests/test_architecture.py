"""Règles d'architecture du CLAUDE.md et de system-components.md (« Règles de dépendance »).

Analyse statique (``ast``) : aucun module n'est importé. Les imports placés dans une fonction
(``boto3`` chargé à la demande) comptent comme les autres, et les dépendances internes sont
suivies **transitivement**, paquets parents compris (leur ``__init__`` s'exécute à l'import).

- ``tools/`` ne dépend ni de Bedrock (``boto3``/``botocore``, ``assistant/``) ni de ``api/`` ;
- ``features/``, partagé entre entraînement et service, ne dépend d'aucune couche supérieure
  (``models/``, ``mlops/``, ``api/``, ``tools/``, ``assistant/``) ;
- seul ``analytics/`` contient du SQL : ailleurs dans ``src/aeropulse``, ``infra/`` et
  ``pipelines/``, ni texte SQL, ni pilote SQL, ni exécution de requête (Athena, pandas) ;
- ``assistant/`` ne connaît que les outils : il n'importe ni ``analytics/`` ni un pilote SQL.
"""

from __future__ import annotations

import ast
import re
from collections import deque
from collections.abc import Iterable, Iterator
from functools import cache
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SRC = ROOT / "src"

BEDROCK_CLIENTS = frozenset({"boto3", "botocore", "aioboto3", "aiobotocore", "anthropic"})
SQL_DRIVERS = frozenset(
    {"duckdb", "sqlite3", "sqlalchemy", "pyathena", "psycopg", "psycopg2", "pymysql", "pyodbc"}
)
SQL_CALLS = frozenset(
    {"start_query_execution", "read_sql", "read_sql_query", "read_sql_table", "to_sql"}
)
# Mots-clés en majuscules (convention du dépôt) : évite les faux positifs dans la prose.
SQL_TEXT = re.compile(
    r"\bSELECT\s[\s\S]{0,300}?\bFROM\b|\bINSERT\s+INTO\b|\bDELETE\s+FROM\b|\bUPDATE\s+\w+\s+SET\b"
    r"|\b(?:CREATE|DROP|ALTER)\s+(?:OR\s+REPLACE\s+)?(?:TABLE|VIEW|SCHEMA|DATABASE)\b"
)
UPPER_LAYERS = (
    "aeropulse.models",
    "aeropulse.mlops",
    "aeropulse.api",
    "aeropulse.tools",
    "aeropulse.assistant",
)


def _module_name(path: Path) -> str:
    base = next((b for b in (SRC, ROOT) if path.is_relative_to(b)), path.parent)
    parts = path.relative_to(base).with_suffix("").parts
    return ".".join(parts[:-1] if parts[-1] == "__init__" else parts)


MODULES = {_module_name(p): p for p in sorted((SRC / "aeropulse").rglob("*.py"))}


def _tree(path: Path) -> ast.Module:
    return ast.parse(path.read_text(encoding="utf-8"), filename=str(path))


def _call_name(node: ast.Call) -> str | None:
    if isinstance(node.func, ast.Attribute):
        return node.func.attr
    if isinstance(node.func, ast.Name):
        return node.func.id
    return None


def imported_names(tree: ast.Module, module: str, *, is_package: bool) -> set[str]:
    """Noms importés (modules ou attributs), imports relatifs et ``import_module`` résolus."""
    names: set[str] = set()
    for node in ast.walk(tree):
        if isinstance(node, ast.Import):
            names.update(alias.name for alias in node.names)
        elif isinstance(node, ast.ImportFrom):
            if node.level:
                package = module.split(".") if is_package else module.split(".")[:-1]
                parts = package[: len(package) - node.level + 1]
                base = ".".join([*parts, node.module] if node.module else parts)
            else:
                base = node.module or ""
            names.add(base)
            names.update(f"{base}.{alias.name}" for alias in node.names)
        elif (
            isinstance(node, ast.Call)
            and _call_name(node) in {"import_module", "__import__"}
            and node.args
            and isinstance(node.args[0], ast.Constant)
            and isinstance(node.args[0].value, str)
        ):
            names.add(node.args[0].value)
    return names


@cache
def _imports(module: str) -> frozenset[str]:
    path = MODULES[module]
    return frozenset(imported_names(_tree(path), module, is_package=path.name == "__init__.py"))


def _internal(name: str) -> Iterator[str]:
    """Modules du paquet exécutés par l'import de ``name`` (paquets parents compris)."""
    parts = name.split(".")
    for i in range(1, len(parts) + 1):
        candidate = ".".join(parts[:i])
        if candidate in MODULES:
            yield candidate


def reachable(start: str) -> dict[str, list[str]]:
    """Chaque module atteint depuis ``start`` → chaîne d'imports qui y mène."""
    chains = {start: [start]}
    queue = deque([start])
    while queue:
        current = queue.popleft()
        for name in sorted(_imports(current)):
            for target in _internal(name):
                if target not in chains:
                    chains[target] = [*chains[current], target]
                    queue.append(target)
    return chains


def _within(module: str, prefixes: Iterable[str]) -> bool:
    return any(module == p or module.startswith(p + ".") for p in prefixes)


def _package(prefix: str) -> list[str]:
    return [m for m in MODULES if _within(m, [prefix])]


def dependency_violations(
    package: str, *, internal: Iterable[str] = (), external: frozenset[str] = frozenset()
) -> list[str]:
    forbidden = tuple(internal)
    found: set[str] = set()
    for origin in _package(package):
        for reached, chain in reachable(origin).items():
            via = " → ".join(chain)
            if _within(reached, forbidden):
                found.add(via)
            found.update(
                f"{via} importe {name}"
                for name in _imports(reached)
                if name.split(".")[0] in external
            )
    return sorted(found)


def sql_findings(path: Path) -> list[str]:
    """Texte SQL (hors docstrings), pilote SQL importé ou exécution de requête dans ``path``."""
    tree = _tree(path)
    docstrings = {
        id(node.body[0].value)
        for node in ast.walk(tree)
        if isinstance(node, ast.Module | ast.ClassDef | ast.FunctionDef | ast.AsyncFunctionDef)
        and node.body
        and isinstance(node.body[0], ast.Expr)
        and isinstance(node.body[0].value, ast.Constant)
        and isinstance(node.body[0].value.value, str)
    }
    skipped = docstrings | {
        id(v) for n in ast.walk(tree) if isinstance(n, ast.JoinedStr) for v in n.values
    }
    where = path.relative_to(ROOT).as_posix() if path.is_relative_to(ROOT) else path.name
    found: list[str] = []
    for node in ast.walk(tree):
        if isinstance(node, ast.JoinedStr):
            text = "".join(
                v.value if isinstance(v, ast.Constant) and isinstance(v.value, str) else "{}"
                for v in node.values
            )
            if SQL_TEXT.search(text):
                found.append(f"{where}:{node.lineno} texte SQL")
        elif isinstance(node, ast.Constant) and isinstance(node.value, str):
            if id(node) not in skipped and SQL_TEXT.search(node.value):
                found.append(f"{where}:{node.lineno} texte SQL")
        elif isinstance(node, ast.Call) and _call_name(node) in SQL_CALLS:
            found.append(f"{where}:{node.lineno} appel {_call_name(node)}")
    module = _module_name(path)
    drivers = imported_names(tree, module, is_package=path.name == "__init__.py")
    found += [f"{where} importe {n}" for n in sorted(drivers) if n.split(".")[0] in SQL_DRIVERS]
    return found


# --- L'analyse elle-même ---------------------------------------------------------------------


def test_relative_and_lazy_imports_are_resolved() -> None:
    source = (
        "from . import schemas\n"
        "from ..data import weather\n"
        "def f():\n"
        "    import boto3\n"
        "    importlib.import_module('aeropulse.api.predict_handler')\n"
    )
    names = imported_names(ast.parse(source), "aeropulse.tools.prediction", is_package=False)
    assert {"aeropulse.tools.schemas", "aeropulse.data.weather", "boto3"} <= names
    assert "aeropulse.api.predict_handler" in names


def test_dependencies_are_followed_transitively() -> None:
    chains = reachable("aeropulse.features.build")
    assert chains["aeropulse.data.weather"][-2] == "aeropulse.features.weather"
    assert "aeropulse.features" in chains  # paquet parent exécuté à l'import


def test_sql_detector_catches_text_drivers_and_calls(tmp_path: Path) -> None:
    sample = tmp_path / "sample.py"
    sample.write_text(
        '"""SELECT a FROM b : une docstring peut citer du SQL."""\n'
        "import duckdb\n"
        "table = 'flights'\n"
        "q = f'SELECT * FROM {table}'\n"
        "athena.start_query_execution(QueryString=q)\n"
        "message = 'Sélectionnez une compagnie depuis la liste'\n",
        encoding="utf-8",
    )
    found = sql_findings(sample)
    assert found == [
        "sample.py:4 texte SQL",
        "sample.py:5 appel start_query_execution",
        "sample.py importe duckdb",
    ]


# --- Règles du projet ------------------------------------------------------------------------


def test_tools_depend_neither_on_bedrock_nor_on_api() -> None:
    assert (
        dependency_violations(
            "aeropulse.tools",
            internal=("aeropulse.api", "aeropulse.assistant"),
            external=BEDROCK_CLIENTS,
        )
        == []
    )


def test_features_do_not_depend_on_upper_layers() -> None:
    assert dependency_violations("aeropulse.features", internal=UPPER_LAYERS) == []


def test_assistant_knows_tools_not_sql() -> None:
    direct = [
        f"{module} importe {name}"
        for module in _package("aeropulse.assistant")
        for name in sorted(_imports(module))
        if _within(name, ["aeropulse.analytics"]) or name.split(".")[0] in SQL_DRIVERS
    ]
    assert direct == []


def test_only_analytics_contains_sql() -> None:
    files = [p for m, p in MODULES.items() if not _within(m, ["aeropulse.analytics"])]
    files += sorted((ROOT / "infra").rglob("*.py")) + sorted((ROOT / "pipelines").rglob("*.py"))
    assert [hit for path in files for hit in sql_findings(path)] == []


def test_analytics_really_holds_the_sql() -> None:
    # Si le SQL quitte analytics/, la règle précédente doit être revue, pas contournée.
    hits = [
        hit
        for module, path in MODULES.items()
        if _within(module, ["aeropulse.analytics"])
        for hit in sql_findings(path)
    ]
    assert any("texte SQL" in h for h in hits)
    assert any("importe duckdb" in h for h in hits)
