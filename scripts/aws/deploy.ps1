<#
.SYNOPSIS
  Déploie l'environnement de test AeroPulse (eu-north-1, ADR-0021) de bout en bout.

.DESCRIPTION
  1. Préalables : identifiants AWS valides, Docker démarré, Node.js présent.
  2. Contrôles locaux : ruff, mypy, pytest (dont tests de non-fuite), scan de secrets.
  3. Contexte de l'image d'exécution (scripts/build_lambda_context.py) et build du site 3D
     (frontend/app : npm ci, npm run build ; aucune donnée dans le build, D-24).
  4. cdk bootstrap (idempotent) puis cdk deploy --all (l'image est construite et poussée).
  5. Données : raw/ (pour le pipeline), processed/ (pour /v1/stats), site/ (pour /v1/site,
     export de scripts/export_site_data.py), bundle du modèle local.
  6. Test de fumée des routes déployées et du site.
  Option -RunPipeline : lance aussi une exécution du pipeline SageMaker (quelques centimes).
  Option -BedrockModelId : déploie aussi l'assistant POST /v1/chat avec ce modèle (ADR-0012,
  choisi le 2026-12-05 : eu.amazon.nova-pro-v1:0). Sans elle, la route /v1/chat est retirée.

  Coût : voir docs/04-quality/cost-estimate.md. Aucun endpoint SageMaker n'est créé.
  Ne jamais committer les adresses e-mail : elles sont passées en paramètre, pas écrites dans le dépôt.
  Chaque adresse reçoit les alertes de budget et un abonnement SNS à confirmer.

.EXAMPLE
  .\scripts\aws\deploy.ps1 -BudgetEmail "moi@exemple.org"

.EXAMPLE
  .\scripts\aws\deploy.ps1 -BudgetEmail moi@exemple.org, collegue@exemple.org
#>
param(
    [Parameter(Mandatory = $true)][string[]]$BudgetEmail,
    [switch]$SkipChecks,
    [switch]$RunPipeline,
    [string]$BedrockModelId = ""
)

$ErrorActionPreference = "Stop"
$Cdk = "aws-cdk@2.1147.0"
$Ops = "scripts/aws/aeropulse_aws.py"
Set-Location (Resolve-Path (Join-Path $PSScriptRoot "..\.."))
$Emails = $BudgetEmail -join ","  # infra/settings.py : adresses séparées par des virgules
$env:AEROPULSE_BUDGET_EMAIL = $Emails

function Invoke-Step {
    param([string]$Name, [scriptblock]$Block)
    Write-Host "`n==> $Name" -ForegroundColor Cyan
    & $Block
    if ($LASTEXITCODE -ne 0) { throw "Échec : $Name (code $LASTEXITCODE)" }
}

Invoke-Step "Identité AWS" { uv run python $Ops whoami }
$identity = (uv run python $Ops whoami) | ConvertFrom-Json
$account = $identity.account
$region = $identity.region  # infra/constants.py (REGION)

Invoke-Step "Docker démarré" { docker info --format "{{.ServerVersion}}" }

if (-not $SkipChecks) {
    Invoke-Step "Lint" { uv run ruff check }
    Invoke-Step "Typage" { uv run mypy }
    Invoke-Step "Tests (dont non-fuite)" { uv run pytest -q }
    Invoke-Step "Scan de secrets" { uv run python scripts/check_secrets.py }
}

Invoke-Step "Contexte de l'image" { uv run python scripts/build_lambda_context.py }
Invoke-Step "Site 3D : dépendances" { npm ci --prefix frontend/app }
Invoke-Step "Site 3D : build (types vérifiés)" { npm run build --prefix frontend/app }
Invoke-Step "CDK bootstrap aws://$account/$region" {
    npx --yes $Cdk bootstrap "aws://$account/$region" -c "budget_email=$Emails"
}
# --require-approval broadening : CDK demande confirmation pour tout élargissement IAM.
$CdkContext = @("-c", "budget_email=$Emails")
if ($BedrockModelId) { $CdkContext += @("-c", "bedrock_model_id=$BedrockModelId") }
Invoke-Step "CDK deploy (6 stacks)" {
    npx --yes $Cdk deploy --all --require-approval broadening @CdkContext `
        --outputs-file cdk.out/outputs.json
}

Invoke-Step "Données brutes -> raw/" { uv run python $Ops upload-raw }
Invoke-Step "Parquet préparé -> processed/flights/" { uv run python $Ops upload-processed }
Invoke-Step "Données du site 3D -> site/ (bucket privé)" { uv run python $Ops upload-site-data }
Invoke-Step "Bundle du modèle local -> releases/" { uv run python $Ops publish-local-bundle }
Invoke-Step "Test de fumée" { uv run python $Ops smoke-test }

if ($RunPipeline) {
    Invoke-Step "Pipeline SageMaker" { uv run python $Ops start-pipeline }
    Write-Host "Suivi : uv run python $Ops pipeline-status"
}

Write-Host "`nDéployé. Chaque adresse doit confirmer l'abonnement SNS reçu par e-mail (alertes)." -ForegroundColor Green
Write-Host "Clé d'API : uv run python $Ops api-key"
Write-Host "Lien de démo du site 3D (secret) : uv run python $Ops demo-link"
Write-Host "Ressources facturables : uv run python $Ops check-resources"
