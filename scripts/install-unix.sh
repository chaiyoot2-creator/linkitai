#!/usr/bin/env bash
set -euo pipefail

REPO="chaiyoot2-creator/linkitai"
API_URL="https://api.github.com/repos/${REPO}/releases/latest"
INSTALL_DIR="${HOME}/.likit-ai/extension"
FORCE=0

for arg in "$@"; do
  case "$arg" in
    --force) FORCE=1 ;;
    --dir=*) INSTALL_DIR="${arg#--dir=}" ;;
  esac
done

command -v curl >/dev/null 2>&1 || { echo "Error: curl is required"; exit 1; }
command -v unzip >/dev/null 2>&1 || { echo "Error: unzip is required"; exit 1; }

echo "=== Likit AI Installer / Updater (GitHub: ${REPO}) ==="
JSON="$(curl -fsSL -H "Accept: application/vnd.github+json" "${API_URL}")"

if command -v python3 >/dev/null 2>&1; then
  TAG="$(printf '%s' "${JSON}" | python3 -c 'import sys,json; print(json.load(sys.stdin).get("tag_name",""))')"
  ZIP_URL="$(printf '%s' "${JSON}" | python3 -c 'import sys,json; d=json.load(sys.stdin); print(next((a["browser_download_url"] for a in d.get("assets",[]) if a.get("name","").endswith(".zip")),""))')"
else
  TAG="$(printf '%s' "${JSON}" | sed -n 's/.*"tag_name"[[:space:]]*:[[:space:]]*"\([^"]*\)".*/\1/p' | head -n1)"
  ZIP_URL="$(printf '%s' "${JSON}" | sed -n 's/.*"browser_download_url"[[:space:]]*:[[:space:]]*"\([^"]*\.zip\)".*/\1/p' | head -n1)"
fi

if [[ -z "${TAG}" || -z "${ZIP_URL}" ]]; then
  echo "Error: No ZIP asset found in latest GitHub release (${REPO})."
  exit 1
fi

VERSION_FILE="${INSTALL_DIR}/version.txt"
CURRENT_TAG=""
if [[ -f "${VERSION_FILE}" ]]; then
  CURRENT_TAG="$(tr -d '[:space:]' < "${VERSION_FILE}")"
fi

if [[ "${FORCE}" -eq 0 && "${CURRENT_TAG}" == "${TAG}" && -f "${INSTALL_DIR}/manifest.json" ]]; then
  echo "Already up to date (${TAG}) at ${INSTALL_DIR}"
else
  TMP_DIR="$(mktemp -d)"
  trap 'rm -rf "${TMP_DIR}"' EXIT
  echo "Downloading ${TAG}..."
  curl -fsSL "${ZIP_URL}" -o "${TMP_DIR}/likit-ai.zip"
  unzip -q "${TMP_DIR}/likit-ai.zip" -d "${TMP_DIR}/unpacked"
  if [[ ! -f "${TMP_DIR}/unpacked/manifest.json" ]]; then
    echo "Error: manifest.json missing from downloaded ZIP."
    exit 1
  fi
  mkdir -p "${INSTALL_DIR}"
  rm -rf "${INSTALL_DIR:?}"/*
  cp -R "${TMP_DIR}/unpacked/"* "${INSTALL_DIR}/"
  printf '%s' "${TAG}" > "${VERSION_FILE}"
  echo "Installed/Updated Likit AI ${TAG} -> ${INSTALL_DIR}"
fi

echo ""
echo "Chrome setup:"
echo "  1. Open chrome://extensions and enable Developer mode"
echo "  2. First install: Click 'Load unpacked' and select ${INSTALL_DIR}"
echo "  3. After update: Click Reload on Likit AI (settings and API keys are preserved)"
