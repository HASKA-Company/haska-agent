#!/usr/bin/env bash
set -euo pipefail

# HASKA Agent CLI Installer (Linux / macOS)
# Isolated installation inside $HASKA_HOME (default ~/.haska-agent).
# Does NOT modify ~/.claude, ~/.codex, ~/.openclaw, or other tools.

REPO="HASKA-Company/haska-agent"
VERSION="${HASKA_VERSION:-latest}"
HASKA_HOME="${HASKA_HOME:-$HOME/.haska-agent}"
INSTALL_DIR="$HASKA_HOME/cli"
BIN_DIR="${HASKA_BIN_DIR:-$HOME/.local/bin}"

echo "HASKA Agent CLI Installer"
echo "  Install directory: $INSTALL_DIR"
echo "  Binary symlink:    $BIN_DIR/haska"

if ! command -v node >/dev/null 2>&1; then
  echo "Error: Node.js >= 22 is required. Install Node.js from https://nodejs.org/ and re-run." >&2
  exit 1
fi

NODE_MAJOR=$(node -p "process.versions.node.split('.')[0]")
if [ "$NODE_MAJOR" -lt 22 ]; then
  echo "Error: Node.js >= 22 is required (detected $(node -v))." >&2
  exit 1
fi

mkdir -p "$INSTALL_DIR" "$BIN_DIR"
TMP_DIR=$(mktemp -d)
trap 'rm -rf "$TMP_DIR"' EXIT

if [ "$VERSION" = "latest" ]; then
  TARBALL_URL="https://github.com/$REPO/releases/latest/download/haska-agent-cli.tar.gz"
  SUMS_URL="https://github.com/$REPO/releases/latest/download/SHA256SUMS.txt"
else
  TARBALL_URL="https://github.com/$REPO/releases/download/$VERSION/haska-agent-cli.tar.gz"
  SUMS_URL="https://github.com/$REPO/releases/download/$VERSION/SHA256SUMS.txt"
fi

echo "Downloading release bundle from $TARBALL_URL ..."
curl -fsSL "$TARBALL_URL" -o "$TMP_DIR/haska-agent-cli.tar.gz"
curl -fsSL "$SUMS_URL" -o "$TMP_DIR/SHA256SUMS.txt"

echo "Verifying SHA256 checksum ..."
EXPECTED_HASH=$(grep 'haska-agent-cli.tar.gz' "$TMP_DIR/SHA256SUMS.txt" | awk '{print $1}')
if [ -z "$EXPECTED_HASH" ]; then
  echo "Error: Checksum for haska-agent-cli.tar.gz not found in SHA256SUMS.txt" >&2
  exit 1
fi

if command -v sha256sum >/dev/null 2>&1; then
  ACTUAL_HASH=$(sha256sum "$TMP_DIR/haska-agent-cli.tar.gz" | awk '{print $1}')
else
  ACTUAL_HASH=$(shasum -a 256 "$TMP_DIR/haska-agent-cli.tar.gz" | awk '{print $1}')
fi

if [ "$EXPECTED_HASH" != "$ACTUAL_HASH" ]; then
  echo "Error: SHA256 checksum mismatch! Expected $EXPECTED_HASH, got $ACTUAL_HASH" >&2
  exit 1
fi
echo "Checksum verified: $ACTUAL_HASH"

rm -rf "$INSTALL_DIR"
mkdir -p "$INSTALL_DIR"
tar -xzf "$TMP_DIR/haska-agent-cli.tar.gz" -C "$INSTALL_DIR"
ln -sf "$INSTALL_DIR/packages/cli/dist/index.js" "$BIN_DIR/haska"
chmod +x "$INSTALL_DIR/packages/cli/dist/index.js" "$BIN_DIR/haska"

echo ""
echo "HASKA Agent installed successfully!"
echo "Verify with: $BIN_DIR/haska doctor"
case ":$PATH:" in
  *":$BIN_DIR:"*) ;;
  *)
    echo ""
    echo "Note: $BIN_DIR is not currently in your PATH."
    echo "Add it manually if desired: export PATH=\"$BIN_DIR:\$PATH\""
    ;;
esac
