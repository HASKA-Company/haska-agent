#!/usr/bin/env bash
set -euo pipefail

# Cleanly removes HASKA Agent CLI and optionally its local data directory ($HASKA_HOME).
# Never modifies any other tool configuration.

HASKA_HOME="${HASKA_HOME:-$HOME/.haska-agent}"
BIN_DIR="${HASKA_BIN_DIR:-$HOME/.local/bin}"
PURGE_DATA="${1:-}"

if [ -L "$BIN_DIR/haska" ] || [ -f "$BIN_DIR/haska" ]; then
  rm -f "$BIN_DIR/haska"
  echo "Removed binary: $BIN_DIR/haska"
fi

if [ -d "$HASKA_HOME/cli" ]; then
  rm -rf "$HASKA_HOME/cli"
  echo "Removed CLI runtime: $HASKA_HOME/cli"
fi

if [ "$PURGE_DATA" = "--purge-data" ]; then
  if [ -d "$HASKA_HOME" ]; then
    rm -rf "$HASKA_HOME"
    echo "Removed all HASKA Agent local state & vault: $HASKA_HOME"
  fi
else
  echo "Kept local configuration and sessions in $HASKA_HOME (pass --purge-data to remove everything)."
fi

echo "HASKA Agent uninstall complete."
