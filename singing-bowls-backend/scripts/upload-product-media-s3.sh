#!/usr/bin/env bash
#
# Upload product media folders to the live media bucket.
#
# Product media is served from MEDIA_BASE_URL, and `resolveMediaUrl` strips the
# "assets/Bowls data/" prefix from stored URLs — so an object MUST land at
#   s3://$S3_BUCKET/$S3_PREFIX/<folder>/<file>
# for a stored URL of "assets/Bowls data/<folder>/<file>" to resolve.
#
# Target infra matches Singing bowls website/deploy-to-live.sh (same account/region);
# the media bucket is separate from the frontend bucket.
#
# SAFETY:
#   - Uploads ONLY the folders you name (or a batch list); never a whole-tree sync.
#   - NEVER passes --delete, so nothing already in the bucket can be removed.
#   - Skips objects that already match (--size-only), so re-runs are cheap and safe.
#   - Public read comes from the bucket policy (ACLs are disabled on this bucket),
#     so no --acl flag is used or needed.
#
# Usage:
#   ./upload-product-media-s3.sh --batch-file list.txt   # folders, one per line
#   ./upload-product-media-s3.sh "Bol GR100 Si 253 734 160" [more folders...]
#   DRY_RUN=1 ./upload-product-media-s3.sh --batch-file list.txt
set -euo pipefail

S3_BUCKET="${S3_BUCKET:-aumshop-media-paris}"
S3_PREFIX="${S3_PREFIX:-products}"
AWS_REGION="${AWS_REGION:-eu-west-3}"

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
MEDIA_ROOT="${MEDIA_ROOT:-$SCRIPT_DIR/../../Singing bowls website/src/assets/Bowls data}"

# Long cache: these filenames are stable per product and the content does not change.
CACHE_CONTROL="${CACHE_CONTROL:-public, max-age=31536000, immutable}"

if ! command -v aws >/dev/null 2>&1; then
  echo "ERROR: aws CLI not found on PATH." >&2
  exit 1
fi
if ! CALLER_ARN="$(aws sts get-caller-identity --query Arn --output text 2>/dev/null)"; then
  echo "ERROR: AWS credentials are not configured." >&2
  exit 1
fi

# --- Collect the folder list ----------------------------------------------
FOLDERS=()
if [[ "${1:-}" == "--batch-file" ]]; then
  BATCH_FILE="${2:?--batch-file needs a path}"
  [[ -f "$BATCH_FILE" ]] || { echo "ERROR: no such batch file: $BATCH_FILE" >&2; exit 1; }
  while IFS= read -r line; do
    [[ -n "$line" ]] && FOLDERS+=("$line")
  done < "$BATCH_FILE"
else
  FOLDERS=("$@")
fi

if [[ ${#FOLDERS[@]} -eq 0 ]]; then
  echo "ERROR: no folders given. Pass folder names or --batch-file <path>." >&2
  exit 1
fi

echo "==> AUMSHOP product media upload"
echo "    bucket:   s3://$S3_BUCKET/$S3_PREFIX/"
echo "    region:   $AWS_REGION"
echo "    identity: $CALLER_ARN"
echo "    source:   $MEDIA_ROOT"
echo "    folders:  ${#FOLDERS[@]}"
if [[ "${DRY_RUN:-0}" == "1" ]]; then
  echo "    mode:     DRY RUN (nothing uploaded)"
else
  echo "    mode:     LIVE UPLOAD"
fi
echo

# --- Preflight: every folder must exist -----------------------------------
MISSING=0
for f in "${FOLDERS[@]}"; do
  if [[ ! -d "$MEDIA_ROOT/$f" ]]; then
    echo "    MISSING locally: $f" >&2
    MISSING=$((MISSING + 1))
  fi
done
if [[ "$MISSING" -gt 0 ]]; then
  echo "ERROR: $MISSING folder(s) not found under $MEDIA_ROOT — aborting." >&2
  exit 1
fi

# macOS ships bash 3.2, where expanding an empty array under `set -u` is an error,
# so branch on the flag instead of splatting a possibly-empty array.
n=0
for f in "${FOLDERS[@]}"; do
  n=$((n + 1))
  printf '[%2d/%d] %s\n' "$n" "${#FOLDERS[@]}" "$f"
  # NOTE: no --delete. Scoped to this single folder prefix.
  if [[ "${DRY_RUN:-0}" == "1" ]]; then
    aws s3 sync "$MEDIA_ROOT/$f/" "s3://$S3_BUCKET/$S3_PREFIX/$f/" \
      --region "$AWS_REGION" --size-only \
      --cache-control "$CACHE_CONTROL" --only-show-errors --dryrun
  else
    aws s3 sync "$MEDIA_ROOT/$f/" "s3://$S3_BUCKET/$S3_PREFIX/$f/" \
      --region "$AWS_REGION" --size-only \
      --cache-control "$CACHE_CONTROL" --only-show-errors
  fi
done

echo
if [[ "${DRY_RUN:-0}" == "1" ]]; then
  echo "==> Dry run complete. Nothing was uploaded."
else
  echo "==> Upload complete for ${#FOLDERS[@]} folder(s)."
fi
