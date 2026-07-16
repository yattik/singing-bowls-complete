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
  echo "==> Building production bundle..."
  ( cd "$SCRIPT_DIR" && npm run build )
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
