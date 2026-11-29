#!/bin/bash
# Claude Code session start (cloud only): make docs/CODE-MAP.md and install packages quietly, so threads never spend a step on it.
[ "$CLAUDE_CODE_REMOTE" = "true" ] || exit 0
cd "$CLAUDE_PROJECT_DIR" || exit 0
[ -f package.json ] || cd aetherfell2 2>/dev/null || exit 0
node scripts/codemap.mjs >/dev/null 2>&1  # docs/CODE-MAP.md is git-ignored, made here
[ -d node_modules ] || npm ci --silent --no-audit --no-fund >/dev/null 2>&1 || echo "npm ci failed; run it by hand"
exit 0
