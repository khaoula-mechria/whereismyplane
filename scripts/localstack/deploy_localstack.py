"""Déploiement de test sur LocalStack : émulation locale d'AWS, aucune ressource AWS réelle.

LocalStack **3.8.1**, édition gratuite, sans jeton : la version récente exige un compte, que le
projet n'utilise pas. Elle émule ce dont l'API a besoin :

- S3 : bucket de données, Parquet préparé, bundle du modèle et son pointeur ;
- Lambda en **archive zip** ;
- API Gateway REST, avec clé d'API, débit et quota ;
- IAM et CloudWatch Logs.

Ces Lambdas exécutent le **même code** que l'image du CDK (handlers ``aeropulse.api.*``, mêmes
variables d'environnement, même bundle vérifié par SHA-256). Deux différences :

- Python **3.12**, dernier runtime connu de LocalStack 3.8.1 (l'image AWS est en 3.13) ;
- un zip au lieu d'une image : les Lambdas en image sont réservées à l'édition payante.

Non émulé par cette édition, donc laissé de côté et signalé : SageMaker (pipeline, registre,
promotion), Glue, Athena, CloudFront, AWS Budgets et les alarmes. Les mesures LocalStack ne
prouvent ni les coûts, ni les quotas réels, ni la latence d'AWS.

Commandes (``uv run python scripts/localstack/deploy_localstack.py <commande>``) :

- ``package`` : dépendances Linux (cp312) + ``aeropulse`` -> ``build/localstack/lambda.zip`` ;
- ``start`` : démarre le conteneur LocalStack (``127.0.0.1:4566``) ;
- ``deploy`` : bucket, données, bundle, Lambdas, API à clé et plan d'usage ;
- ``smoke`` : appels du test de fumée AWS (sans CloudFront) ;
- ``console`` : sert la console de test sur ``127.0.0.1:8090`` et relaie ``/v1/*`` vers l'API
  émulée, comme CloudFront sur AWS (même origine) ; affiche la clé d'API de test ;
- ``stop`` : supprime le conteneur et les conteneurs Lambda (tout l'état émulé disparaît) ;
- ``all`` : package, start, deploy, smoke.

Préalables : Docker démarré, ``uv run python scripts/build_lambda_context.py``, données locales
(``data/processed/flights``, ``data/ml/release``, ``data/serving``). Identifiants factices
(``test``) passés explicitement aux clients : aucun appel n'atteint AWS.
"""

from __future__ import annotations

import argparse
import contextlib
import importlib.util
import json
import os
import subprocess
import sys
import time
import urllib.error
import urllib.request
import webbrowser
import zipfile
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from types import ModuleType
from typing import Any

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT))

from infra.constants import (  # noqa: E402
    API_STAGE,
    BUNDLE_POINTER_KEY,
    BURST_LIMIT,
    DAILY_QUOTA,
    PROCESSED_PREFIX,
    RATE_LIMIT,
    REGION,
)

IMAGE = "localstack/localstack:3.8.1"
CONTAINER = "aeropulse-localstack"
ENDPOINT = "http://127.0.0.1:4566"
RUNTIME = "python3.12"
DATA_BUCKET = "aeropulse-local-data"
CODE_BUCKET = "aeropulse-local-code"
CODE_KEY = "lambda.zip"
API_NAME = "aeropulse-local-api"
KEY_NAME = "aeropulse-local-key"
PLAN_NAME = "aeropulse-local-plan"
ROLE_NAME = "aeropulse-local-lambda"
FUNCTIONS = {
    "predict": ("aeropulse-local-predict", "aeropulse.api.predict_handler.handler", 1536),
    "stats": ("aeropulse-local-stats", "aeropulse.api.stats_handler.handler", 1024),
}
ROUTES = [  # (chemin sous /v1, méthode, fonction) : mêmes routes que BackendStack
    ("health", "GET", "predict"),
    ("predict", "POST", "predict"),
    ("meta", "GET", "stats"),
    ("stats/{dimension}", "GET", "stats"),
]
BUILD = ROOT / "build" / "localstack"
PACKAGE_DIR = BUILD / "package"
CODE_DIR = ROOT / "build" / "runtime" / "aeropulse"
ZIP_PATH = BUILD / CODE_KEY
STATE_PATH = BUILD / "state.json"
CONSOLE_DIR = ROOT / "frontend" / "test-console"
CONSOLE_PORT = 8090
# Le paquet Linux dépasse les limites par défaut de LocalStack (250 Mo décompressé).
LOCALSTACK_ENV = {
    "SERVICES": "s3,lambda,apigateway,iam,sts,logs",
    "MAIN_CONTAINER_NAME": CONTAINER,
    "LAMBDA_LIMITS_CODE_SIZE_ZIPPED": str(600 * 1024 * 1024),
    "LAMBDA_LIMITS_CODE_SIZE_UNZIPPED": str(1024 * 1024 * 1024),
    "LAMBDA_LIMITS_CREATE_FUNCTION_REQUEST_SIZE": str(700 * 1024 * 1024),
    "LAMBDA_LIMITS_TOTAL_CODE_SIZE": str(8 * 1024 * 1024 * 1024),
    "LAMBDA_RUNTIME_ENVIRONMENT_TIMEOUT": "300",
    "LAMBDA_KEEPALIVE_MS": str(30 * 60 * 1000),
}


def _ops() -> ModuleType:
    """Réutilise les fonctions de ``scripts/aws/aeropulse_aws.py`` (bundle, test de fumée)."""
    path = ROOT / "scripts" / "aws" / "aeropulse_aws.py"
    spec = importlib.util.spec_from_file_location("aeropulse_aws", path)
    assert spec is not None and spec.loader is not None
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def client(service: str) -> Any:
    import boto3

    return boto3.client(
        service,
        endpoint_url=ENDPOINT,
        region_name=REGION,
        aws_access_key_id="test",
        aws_secret_access_key="test",
    )


def _docker(*args: str, check: bool = True) -> str:
    res = subprocess.run(["docker", *args], capture_output=True, text=True, check=False)
    if check and res.returncode != 0:
        raise SystemExit(f"docker {' '.join(args[:2])} : {res.stderr.strip()}")
    return res.stdout.strip()


# ---------------------------------------------------------------------------- package


def cmd_package(_: argparse.Namespace) -> int:
    if not CODE_DIR.is_dir():
        raise SystemExit("contexte absent : uv run python scripts/build_lambda_context.py")
    if not PACKAGE_DIR.is_dir():
        print("Dépendances Linux (cp312, manylinux) -> build/localstack/package ...")
        subprocess.run(
            [
                "uv", "pip", "install", "--target", str(PACKAGE_DIR),
                "--python-version", "3.12", "--python-platform", "x86_64-manylinux_2_28",
                "--only-binary", ":all:", "--no-deps",  # versions de uv.lock, sans nvidia-*
                "-r", str(ROOT / "build" / "runtime" / "requirements.txt"),
            ],
            check=True,
        )  # fmt: skip
    BUILD.mkdir(parents=True, exist_ok=True)
    count = 0
    with zipfile.ZipFile(ZIP_PATH, "w", zipfile.ZIP_DEFLATED, compresslevel=1) as zf:
        for base, prefix in ((PACKAGE_DIR, ""), (CODE_DIR, "aeropulse/")):
            for path in sorted(base.rglob("*")):
                if path.is_file() and "__pycache__" not in path.parts:
                    zf.write(path, prefix + path.relative_to(base).as_posix())
                    count += 1
    print(
        f"{ZIP_PATH.relative_to(ROOT)} : {count} fichiers, {ZIP_PATH.stat().st_size / 1e6:.0f} Mo"
    )
    return 0


# ---------------------------------------------------------------------------- start / stop


def _health() -> dict[str, Any] | None:
    try:
        with urllib.request.urlopen(f"{ENDPOINT}/_localstack/health", timeout=3) as res:
            data: dict[str, Any] = json.loads(res.read())
            return data
    except OSError:
        return None


def cmd_start(_: argparse.Namespace) -> int:
    running = _docker("ps", "-q", "--filter", f"name=^{CONTAINER}$")
    if not running:
        _docker("rm", "-f", CONTAINER, check=False)
        env = [arg for k, v in LOCALSTACK_ENV.items() for arg in ("-e", f"{k}={v}")]
        _docker(
            "run", "-d", "--name", CONTAINER, "-p", "127.0.0.1:4566:4566",
            "-v", "/var/run/docker.sock:/var/run/docker.sock", *env, IMAGE,
        )  # fmt: skip
    wanted = {"s3", "lambda", "apigateway", "iam"}
    for _attempt in range(60):
        health = _health()
        services = (health or {}).get("services", {})
        if all(services.get(s) in {"available", "running"} for s in wanted):
            print(f"LocalStack {health.get('version') if health else '?'} prêt sur {ENDPOINT}")
            return 0
        time.sleep(2)
    raise SystemExit("LocalStack ne répond pas : docker logs " + CONTAINER)


def cmd_stop(_: argparse.Namespace) -> int:
    _docker("rm", "-f", CONTAINER, check=False)
    lambdas = _docker("ps", "-aq", "--filter", f"name={CONTAINER}-lambda", check=False).split()
    if lambdas:
        _docker("rm", "-f", *lambdas, check=False)
    STATE_PATH.unlink(missing_ok=True)
    print(f"LocalStack arrêté ; {len(lambdas)} conteneur(s) Lambda supprimé(s).")
    return 0


# ---------------------------------------------------------------------------- deploy


def _bucket(s3: Any, name: str) -> None:
    with contextlib.suppress(s3.exceptions.BucketAlreadyOwnedByYou):
        s3.create_bucket(Bucket=name)


def _role(iam: Any) -> str:
    trust = {
        "Version": "2012-10-17",
        "Statement": [
            {
                "Effect": "Allow",
                "Principal": {"Service": "lambda.amazonaws.com"},
                "Action": "sts:AssumeRole",
            }
        ],
    }
    try:
        return str(iam.get_role(RoleName=ROLE_NAME)["Role"]["Arn"])
    except iam.exceptions.NoSuchEntityException:
        role = iam.create_role(RoleName=ROLE_NAME, AssumeRolePolicyDocument=json.dumps(trust))
        return str(role["Role"]["Arn"])


def _function(lam: Any, key: str, role_arn: str) -> str:
    name, handler, memory = FUNCTIONS[key]
    common = {"HOME": "/tmp", "AEROPULSE_WORK_DIR": "/tmp/aeropulse"}
    env = (
        {
            **common,
            "AEROPULSE_BUNDLE_BUCKET": DATA_BUCKET,
            "AEROPULSE_BUNDLE_POINTER": BUNDLE_POINTER_KEY,
            "AEROPULSE_BUNDLE_REFRESH_SECONDS": "300",
        }
        if key == "predict"
        else {
            **common,
            "AEROPULSE_DATA_BUCKET": DATA_BUCKET,
            "AEROPULSE_PROCESSED_PREFIX": PROCESSED_PREFIX,
        }
    )
    try:
        lam.get_function(FunctionName=name)
        lam.update_function_code(FunctionName=name, S3Bucket=CODE_BUCKET, S3Key=CODE_KEY)
        lam.get_waiter("function_updated_v2").wait(FunctionName=name)
        lam.update_function_configuration(
            FunctionName=name, Environment={"Variables": env}, MemorySize=memory, Timeout=120
        )
        lam.get_waiter("function_updated_v2").wait(FunctionName=name)
    except lam.exceptions.ResourceNotFoundException:
        lam.create_function(
            FunctionName=name,
            Runtime=RUNTIME,
            Role=role_arn,
            Handler=handler,
            Code={"S3Bucket": CODE_BUCKET, "S3Key": CODE_KEY},
            MemorySize=memory,
            Timeout=120,
            Architectures=["x86_64"],
            Environment={"Variables": env},
        )
    lam.get_waiter("function_active_v2").wait(
        FunctionName=name, WaiterConfig={"Delay": 3, "MaxAttempts": 200}
    )
    return str(lam.get_function(FunctionName=name)["Configuration"]["FunctionArn"])


def _api(apigw: Any, lam: Any, arns: dict[str, str]) -> dict[str, str]:
    for api in apigw.get_rest_apis()["items"]:  # recréée à chaque déploiement (idempotence)
        if api["name"] == API_NAME:
            apigw.delete_rest_api(restApiId=api["id"])
    for plan in apigw.get_usage_plans()["items"]:
        if plan["name"] == PLAN_NAME:
            for k in apigw.get_usage_plan_keys(usagePlanId=plan["id"])["items"]:
                apigw.delete_usage_plan_key(usagePlanId=plan["id"], keyId=k["id"])
            apigw.delete_usage_plan(usagePlanId=plan["id"])
    for k in apigw.get_api_keys()["items"]:
        if k["name"] == KEY_NAME:
            apigw.delete_api_key(apiKey=k["id"])

    api_id = apigw.create_rest_api(name=API_NAME, endpointConfiguration={"types": ["REGIONAL"]})[
        "id"
    ]
    root = next(r["id"] for r in apigw.get_resources(restApiId=api_id)["items"] if r["path"] == "/")
    created: dict[str, str] = {"": root}

    def resource(path: str) -> str:
        parent = ""
        for part in path.split("/"):
            current = f"{parent}/{part}".lstrip("/")
            if current not in created:
                created[current] = apigw.create_resource(
                    restApiId=api_id, parentId=created[parent], pathPart=part
                )["id"]
            parent = current
        return created[parent]

    for path, method, fn in ROUTES:
        res_id = resource(f"v1/{path}")
        apigw.put_method(
            restApiId=api_id,
            resourceId=res_id,
            httpMethod=method,
            authorizationType="NONE",
            apiKeyRequired=True,  # comme BackendStack (default_method_options)
        )
        apigw.put_integration(
            restApiId=api_id,
            resourceId=res_id,
            httpMethod=method,
            type="AWS_PROXY",
            integrationHttpMethod="POST",
            uri=f"arn:aws:apigateway:{REGION}:lambda:path/2015-03-31/functions/{arns[fn]}/invocations",
        )
    for fn, arn in arns.items():
        with contextlib.suppress(lam.exceptions.ResourceConflictException):
            lam.add_permission(
                FunctionName=arn,
                StatementId=f"apigw-{fn}",
                Action="lambda:InvokeFunction",
                Principal="apigateway.amazonaws.com",
            )
    apigw.create_deployment(restApiId=api_id, stageName=API_STAGE)
    key_id = apigw.create_api_key(name=KEY_NAME, enabled=True)["id"]
    plan_id = apigw.create_usage_plan(
        name=PLAN_NAME,
        apiStages=[{"apiId": api_id, "stage": API_STAGE}],
        throttle={"rateLimit": float(RATE_LIMIT), "burstLimit": BURST_LIMIT},
        quota={"limit": DAILY_QUOTA, "period": "DAY"},
    )["id"]
    apigw.create_usage_plan_key(usagePlanId=plan_id, keyId=key_id, keyType="API_KEY")
    return {"api_id": api_id, "key_id": key_id, "plan_id": plan_id}


def cmd_deploy(_: argparse.Namespace) -> int:
    if not ZIP_PATH.is_file():
        raise SystemExit("archive absente : lancer la commande package")
    if _health() is None:
        raise SystemExit("LocalStack absent : lancer la commande start")
    ops = _ops()
    s3, lam, apigw = client("s3"), client("lambda"), client("apigateway")
    started = time.perf_counter()

    for bucket in (DATA_BUCKET, CODE_BUCKET):
        _bucket(s3, bucket)
    pairs = ops.partition_keys(ROOT / "data" / "processed" / "flights", PROCESSED_PREFIX)
    for path, key in pairs:
        s3.upload_file(str(path), DATA_BUCKET, key)
    print(f"données préparées : {len(pairs)} fichiers -> s3://{DATA_BUCKET}/{PROCESSED_PREFIX}")
    pointer = ops.publish_bundle(
        s3,
        DATA_BUCKET,
        ROOT / "data" / "ml" / "release",
        ROOT / "data" / "serving",
        "bootstrap-localstack",
    )
    digest = pointer["sha256"][:12]
    print(f"bundle : {pointer['model_version']} sha256={digest}… -> {pointer['bundle_key']}")
    s3.upload_file(str(ZIP_PATH), CODE_BUCKET, CODE_KEY)

    role_arn = _role(client("iam"))
    arns = {}
    for key in FUNCTIONS:
        t0 = time.perf_counter()
        arns[key] = _function(lam, key, role_arn)
        print(f"Lambda {FUNCTIONS[key][0]} active ({time.perf_counter() - t0:.0f} s)")
    state = _api(apigw, lam, arns)
    state["base_url"] = f"{ENDPOINT}/restapis/{state['api_id']}/{API_STAGE}/_user_request_"
    STATE_PATH.write_text(json.dumps(state, indent=2), encoding="utf-8")
    print(
        f"API REST {state['api_id']} (stage {API_STAGE}) : clé + plan d'usage "
        f"({RATE_LIMIT} req/s, rafale {BURST_LIMIT}, {DAILY_QUOTA}/jour)"
    )
    print(f"déployé en {time.perf_counter() - started:.0f} s ; base : {state['base_url']}")
    return 0


# ---------------------------------------------------------------------------- smoke


def cmd_smoke(_: argparse.Namespace) -> int:
    if not STATE_PATH.is_file():
        raise SystemExit("rien de déployé : lancer la commande deploy")
    ops = _ops()
    state = json.loads(STATE_PATH.read_text(encoding="utf-8"))
    base = state["base_url"]
    key = client("apigateway").get_api_key(apiKey=state["key_id"], includeValue=True)["value"]
    replay, manual = ops.sample_requests(ROOT / "data" / "serving")
    checks: list[tuple[str, str, str, str, dict[str, Any] | None, int]] = [
        ("GET /v1/health", "GET", "/v1/health", key, None, 200),
        ("GET /v1/meta", "GET", "/v1/meta", key, None, 200),
        ("GET /v1/stats/airport", "GET", "/v1/stats/airport", key, None, 200),
        ("POST /v1/predict (rejeu)", "POST", "/v1/predict", key, replay, 200),
        ("POST /v1/predict (manuel)", "POST", "/v1/predict", key, manual, 200),
        ("POST /v1/predict invalide", "POST", "/v1/predict", key, {}, 400),
        ("GET /v1/health sans clé", "GET", "/v1/health", "", None, 403),
    ]
    failures = 0
    for name, method, path, k, body, expected in checks:
        start = time.perf_counter()
        status, payload = ops.http(method, base + path, k, body)
        ms = (time.perf_counter() - start) * 1000
        ok = status == expected
        failures += not ok
        detail = ""
        if isinstance(payload, dict) and "delay_probability" in payload:
            detail = f" p={payload['delay_probability']} modèle={payload['model_versions']}"
        elif isinstance(payload, dict) and "model_versions" in payload:
            detail = f" modèle={payload['model_versions']}"
        elif isinstance(payload, dict) and "rows" in payload:
            detail = f" {len(payload['rows'])} lignes"
        elif not ok:
            detail = f" {str(payload)[:160]}"
        print(f"{'OK ' if ok else 'KO '} {name:<28} {status} ({ms:.0f} ms){detail}")
    print("Non testé ici : CloudFront (non émulé par LocalStack gratuit).")
    return 1 if failures else 0


# ---------------------------------------------------------------------------- console


def cmd_console(args: argparse.Namespace) -> int:
    if not STATE_PATH.is_file():
        raise SystemExit("rien de déployé : lancer la commande deploy")
    state = json.loads(STATE_PATH.read_text(encoding="utf-8"))
    base = str(state["base_url"])
    key = client("apigateway").get_api_key(apiKey=state["key_id"], includeValue=True)["value"]

    class Handler(SimpleHTTPRequestHandler):
        """Fichiers de la console + relais de ``/v1/*`` seulement (rôle de CloudFront)."""

        def __init__(self, *a: Any, **kw: Any) -> None:
            super().__init__(*a, directory=str(CONSOLE_DIR), **kw)

        def _relay(self) -> None:
            length = int(self.headers.get("Content-Length") or 0)
            body = self.rfile.read(length) if length else None
            req = urllib.request.Request(base + self.path, data=body, method=self.command)
            for name in ("x-api-key", "Content-Type"):
                if self.headers.get(name):
                    req.add_header(name, self.headers[name])
            try:
                with urllib.request.urlopen(req, timeout=120) as res:
                    status, data, ctype = res.status, res.read(), res.headers.get("Content-Type")
            except urllib.error.HTTPError as err:
                status, data, ctype = err.code, err.read(), err.headers.get("Content-Type")
            self.send_response(status)
            self.send_header("Content-Type", ctype or "application/json")
            self.send_header("Content-Length", str(len(data)))
            self.end_headers()
            self.wfile.write(data)

        def do_GET(self) -> None:
            if self.path.startswith("/v1/"):
                self._relay()
            else:
                super().do_GET()

        def do_POST(self) -> None:
            if self.path.startswith("/v1/"):
                self._relay()
            else:
                self.send_error(405)

    url = f"http://127.0.0.1:{CONSOLE_PORT}/"
    server = ThreadingHTTPServer(("127.0.0.1", CONSOLE_PORT), Handler)
    print(f"console de test : {url}  (relais /v1/* -> {base})")
    print(f"clé d'API de test (LocalStack, factice) : {key}")
    if not args.no_browser:
        webbrowser.open(url)
    with contextlib.suppress(KeyboardInterrupt):
        server.serve_forever()
    return 0


def cmd_all(args: argparse.Namespace) -> int:
    for step in (cmd_package, cmd_start, cmd_deploy, cmd_smoke):
        code = step(args)
        if code:
            return code
    return 0


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__.split("\n")[0] if __doc__ else None)
    sub = parser.add_subparsers(dest="command", required=True)
    for name, func in {
        "package": cmd_package,
        "start": cmd_start,
        "deploy": cmd_deploy,
        "smoke": cmd_smoke,
        "console": cmd_console,
        "stop": cmd_stop,
        "all": cmd_all,
    }.items():
        cmd = sub.add_parser(name)
        cmd.set_defaults(func=func)
        if name == "console":
            cmd.add_argument(
                "--no-browser", action="store_true", help="ne pas ouvrir le navigateur"
            )
    args = parser.parse_args(argv)
    os.environ.setdefault("PYTHONUTF8", "1")
    result: int = args.func(args)
    return result


if __name__ == "__main__":
    sys.exit(main())
