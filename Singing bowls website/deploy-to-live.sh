#!/usr/bin/env bash
#
# AUMSHOP frontend — canonical production deploy script.
# ALWAYS use this file to deploy the storefront to the live site.
#
# Pipeline:
#   1. Production build of the Angular app (ng build).
#   2. Upload dist/.../browser/ to the S3 origin bucket (--delete prunes stale bundles).
#   3. Invalidate the CloudFront cache so the change goes live immediately.
#
# Target infra (override via env vars only if the infrastructure changes):
#   S3_BUCKET, CLOUDFRONT_DISTRIBUTION_ID, AWS_REGION
#
# Requirements:
#   - awscli v2, configured with credentials allowed to write the bucket and
#     create CloudFront invalidations.
#   - Node/npm to run the build.
#
# Usage:
#   ./deploy-to-live.sh              # build + deploy to live
#   ./deploy-to-live.sh --skip-build # deploy the existing dist/ (no rebuild)
#   DRY_RUN=1 ./deploy-to-live.sh    # build + show what would change; upload nothing
#
set -euo pipefail

# --- Target infrastructure -------------------------------------------------
S3_BUCKET="${S3_BUCKET:-aumshop-frontend-paris}"
CLOUDFRONT_DISTRIBUTION_ID="${CLOUDFRONT_DISTRIBUTION_ID:-E23KCILECYWDO2}"
AWS_REGION="${AWS_REGION:-eu-west-3}"
LIVE_URL="https://www.aumvibrations.com"

# Resolve paths relative to this script so it works from any working directory.
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
DIST_DIR="$SCRIPT_DIR/dist/singing-bowls-website/browser"

SKIP_BUILD=0
if [[ "${1:-}" == "--skip-build" ]]; then
  SKIP_BUILD=1
fi

# --- Dev-only config that OTHER scripts mutate -----------------------------
# Local dev / sharing helpers rewrite the frontend's *development* env file,
# src/environments/environment.ts — specifically its `apiUrl`:
#   - scripts/set-frontend-api-url.sh   -> localhost | Render | a tunnel URL
#   - start-all.sh / start-all.ps1      -> localhost (dev mode)
#   - start-share.sh / start-share.ps1  -> an ephemeral Cloudflare tunnel URL
# The production build never reads that file — Angular's "production"
# configuration swaps it for environment.prod.ts via `fileReplacements` (see
# angular.json) — so those edits never ship. We still restore the file to its
# committed state before building so the deploy always runs from a clean,
# expected tree and a stray tunnel/localhost URL can never linger or confuse.
# Restoring the whole file (not just apiUrl) also covers any other field a
# helper script might touch in the future.
#
# NOTE: environment.prod.ts (the real prod values) is intentionally NOT reset —
# no script mutates it. version.ts / version.json are regenerated every build
# by the `prebuild` hook (scripts/generate-version.mjs), so they self-heal and
# must not be reverted here.
DEV_ENV_FILE="src/environments/environment.ts"

reset_dev_config() {
  if ! git -C "$SCRIPT_DIR" rev-parse --is-inside-work-tree >/dev/null 2>&1; then
    echo "    (not a git work tree — skipping dev-config reset for $DEV_ENV_FILE)"
    return 0
  fi

  if git -C "$SCRIPT_DIR" diff --quiet -- "$DEV_ENV_FILE"; then
    echo "    dev config already clean: $DEV_ENV_FILE"
    return 0
  fi

  echo "    restoring $DEV_ENV_FILE to its committed state (undoing dev/share edits)"
  git -C "$SCRIPT_DIR" checkout -- "$DEV_ENV_FILE"
}

echo "==> AUMSHOP frontend deploy"
echo "    bucket:       s3://$S3_BUCKET"
echo "    distribution: $CLOUDFRONT_DISTRIBUTION_ID"
echo "    region:       $AWS_REGION"

# --- Preflight: tooling + credentials --------------------------------------
if ! command -v aws >/dev/null 2>&1; then
  echo "ERROR: aws CLI not found on PATH." >&2
  exit 1
fi
if ! CALLER_ARN="$(aws sts get-caller-identity --query Arn --output text 2>/dev/null)"; then
  echo "ERROR: AWS credentials are not configured (aws sts get-caller-identity failed)." >&2
  exit 1
fi
echo "    identity:     $CALLER_ARN"

# --- Build -----------------------------------------------------------------
if [[ "$SKIP_BUILD" -eq 1 ]]; then
  echo "==> Skipping build (--skip-build)"
else
  echo "==> Resetting dev-only config before build..."
  reset_dev_config
  echo "==> Building production bundle..."
  # Force the production configuration explicitly so the environment.ts ->
  # environment.prod.ts fileReplacement always applies, even if angular.json's
  # defaultConfiguration ever changes.
  ( cd "$SCRIPT_DIR" && npm run build -- --configuration production )
fi

if [[ ! -f "$DIST_DIR/index.html" ]]; then
  echo "ERROR: build output not found at:" >&2
  echo "       $DIST_DIR" >&2
  echo "       Did the build succeed?" >&2
  exit 1
fi

# --- Sync to S3 ------------------------------------------------------------
if [[ "${DRY_RUN:-0}" == "1" ]]; then
  echo "==> DRY RUN: showing changes only. Nothing will be uploaded."
  aws s3 sync "$DIST_DIR/" "s3://$S3_BUCKET/" --delete --region "$AWS_REGION" --dryrun
  echo "==> Dry run complete. No changes were made."
  exit 0
fi

echo "==> Uploading build to S3 (two-tier cache headers)..."

# Pass 1 — fingerprinted, immutable assets (hashed JS/CSS/media). Safe to cache
# forever because a new build changes the filename. --delete prunes old bundles.
# Exclude the files that must always be revalidated (handled in pass 2).
aws s3 sync "$DIST_DIR/" "s3://$S3_BUCKET/" --delete --region "$AWS_REGION" \
  --cache-control "public, max-age=31536000, immutable" \
  --exclude "index.html" \
  --exclude "version.json" \
  --exclude "assets/i18n/*"

# Pass 2 — revalidate-every-load files. These keep stable URLs, so a stale copy
# in a returning visitor's browser is exactly what breaks the site after a
# deploy. no-cache forces the browser to revalidate on each load; combined with
# the CloudFront invalidation below, returning users pick up the new build.
aws s3 cp "$DIST_DIR/index.html" "s3://$S3_BUCKET/index.html" --region "$AWS_REGION" \
  --cache-control "no-cache, must-revalidate" \
  --content-type "text/html; charset=utf-8"

aws s3 cp "$DIST_DIR/version.json" "s3://$S3_BUCKET/version.json" --region "$AWS_REGION" \
  --cache-control "no-cache, must-revalidate" \
  --content-type "application/json"

if [[ -d "$DIST_DIR/assets/i18n" ]]; then
  aws s3 cp "$DIST_DIR/assets/i18n/" "s3://$S3_BUCKET/assets/i18n/" --recursive --region "$AWS_REGION" \
    --cache-control "no-cache, must-revalidate" \
    --content-type "application/json"
fi

# --- Invalidate CloudFront -------------------------------------------------
echo "==> Invalidating CloudFront cache (/*)..."
INVALIDATION_ID="$(aws cloudfront create-invalidation \
  --distribution-id "$CLOUDFRONT_DISTRIBUTION_ID" \
  --paths "/*" \
  --query 'Invalidation.Id' --output text)"

echo "==> Deploy complete."
echo "    CloudFront invalidation: $INVALIDATION_ID"
echo "    Live in ~1-5 min at $LIVE_URL"
