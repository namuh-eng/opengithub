#!/bin/bash
# AWS infrastructure preflight for OpenGitHub.
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
TF_DIR="$ROOT_DIR/infra/terraform"
CMD="${1:-validate}"

terraform_bin() {
  if command -v terraform >/dev/null 2>&1; then
    echo terraform
  elif command -v tofu >/dev/null 2>&1; then
    echo tofu
  else
    return 1
  fi
}

static_checks() {
  test -f "$TF_DIR/versions.tf"
  test -f "$TF_DIR/main.tf"
  test -f "$TF_DIR/variables.tf"
  test -f "$TF_DIR/outputs.tf"
  grep -q 'engine_version *= *"16"' "$TF_DIR/main.tf"
  grep -q 'publicly_accessible *= *false' "$TF_DIR/main.tf"
  grep -q 'aws_ecs_service' "$TF_DIR/main.tf"
  grep -q 'aws_cloudfront_distribution' "$TF_DIR/main.tf"
  grep -q 'aws_ses_domain_identity' "$TF_DIR/main.tf"
  grep -q 'aws_ecr_repository' "$TF_DIR/main.tf"
  grep -q 'aws_ecs_task_definition" "migration' "$TF_DIR/main.tf"
  grep -q '"sqlx", "migrate", "run", "--source", "crates/api/migrations"' "$TF_DIR/main.tf"
  grep -q 'aws_secretsmanager_secret" "database_url' "$TF_DIR/main.tf"
  grep -q 'random_password.db.result' "$TF_DIR/main.tf"
  grep -q 'urlencode(random_password.db.result)' "$TF_DIR/main.tf"
  grep -q 'sslmode=require' "$TF_DIR/main.tf"
  grep -q 'OPENGITHUB_BLOB_STORAGE' "$TF_DIR/main.tf"
  grep -q 'SESSION_COOKIE_SECURE' "$TF_DIR/main.tf"
  grep -q 'ACTIONS_SECRETS_KEY' "$TF_DIR/main.tf"
  grep -q 'containerPort = local.api_port' "$TF_DIR/main.tf"
  grep -q 'containerPort = local.web_port' "$TF_DIR/main.tf"
  grep -q 'path    = "/ready"' "$TF_DIR/main.tf"
  grep -q 'path    = "/healthz"' "$TF_DIR/main.tf"
  grep -q '"/ready"' "$TF_DIR/main.tf"
  if grep -q 'healthCheck *= *{' "$TF_DIR/main.tf"; then
    echo "ECS task definitions should rely on ALB target health checks; container health checks can conflict with minimal runtime images." >&2
    return 1
  fi
  if grep -Fq '***@' "$TF_DIR/main.tf"; then
    echo "DATABASE_URL secret must contain the generated password, not a redacted placeholder." >&2
    return 1
  fi
  if grep -q 'containerPort = 8080\|containerPort = 3000' "$TF_DIR/main.tf"; then
    echo "ECS task definitions must use documented local.api_port/local.web_port." >&2
    return 1
  fi
  if grep -q 'path    = "/"' "$TF_DIR/main.tf"; then
    echo "ALB target groups must use explicit /ready and /healthz health checks." >&2
    return 1
  fi
}

case "$CMD" in
  validate)
    static_checks
    if TF_BIN="$(terraform_bin)"; then
      cd "$TF_DIR"
      "$TF_BIN" fmt -check -recursive
      "$TF_BIN" init -backend=false -input=false
      "$TF_BIN" validate
    else
      echo "Terraform/OpenTofu not installed; completed static IaC checks only." >&2
      echo "Install Terraform >=1.6 or OpenTofu and rerun: ./scripts/preflight.sh validate" >&2
    fi
    ;;
  plan|apply)
    TF_BIN="$(terraform_bin)" || { echo "Terraform/OpenTofu is required for $CMD." >&2; exit 1; }
    cd "$TF_DIR"
    "$TF_BIN" init
    "$TF_BIN" "$CMD" "${@:2}"
    ;;
  *)
    echo "Usage: $0 [validate|plan|apply] [terraform args...]" >&2
    exit 2
    ;;
esac
