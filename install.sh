#!/usr/bin/env bash
# Installs orch: the binary in ~/.orch/bin/orch, its hooks and MCP server in Claude Code,
# the launchd job that keeps orchd running, and the Herdr mod when Herdr is there.
#
#   curl -fsSL https://raw.githubusercontent.com/pavlo-petrychenko/orch/main/install.sh | bash
#
# Run with --help for the flags.
set -euo pipefail

REPO_SLUG="pavlo-petrychenko/orch"
REPO_URL="${ORCH_REPO_URL:-https://github.com/$REPO_SLUG.git}"
DOWNLOAD_BASE="${ORCH_DOWNLOAD_BASE:-https://github.com/$REPO_SLUG/releases}"
ORCH_DIR="${ORCH_DIR:-$HOME/.local/share/orch}"
LAUNCHD_LABEL="dev.orch.orchd"

DRY_RUN=0
YES=0
REF=""
UNINSTALL=0
FROM_SOURCE=0
NO_LAUNCHD=0
NO_UI=0
PERSON_NAME=""
TG_TOKEN="${ORCH_TELEGRAM_TOKEN:-}"
TG_CHAT_ID=""
ORIGINAL_ARGS=("$@")

usage() {
  cat <<'EOF'
Usage: install.sh [options]

Installs orch into ~/.orch/bin/orch, adds its hooks and MCP server to Claude Code,
writes and starts the launchd job for orchd, and installs the Herdr mod when
~/.config/herdr-app exists. Running it again updates in place.

Options:
  --ref <tag|branch>        Version to install. Default: the newest release.
  --from-source             Build the binary with bun from the checkout instead of
                            downloading a release binary.
  --name <name>             What orch's texts call you (config person.name).
  --telegram-token <token>  Telegram bot token; written to ~/.orch/telegram.token.
                            Or set ORCH_TELEGRAM_TOKEN, which keeps it out of the process list.
  --telegram-chat-id <id>   The Telegram chat orch writes to.
  --no-launchd              Do not write, load or restart the launchd job.
  --no-ui                   Do not install the Herdr mod.
  --yes                     Ask nothing; use the flags and defaults.
  --dry-run                 Print every change; write nothing.
  --uninstall               Take orch out of Claude Code, Herdr and launchd. Keeps
                            the data in ~/.orch.
  --help                    Show this help.

Environment: ORCH_DIR (checkout, default ~/.local/share/orch), ORCH_REPO_URL,
ORCH_DOWNLOAD_BASE (release download base URL).
EOF
}

# ---- output -------------------------------------------------------------------------

if [ -t 1 ]; then
  C_OK=$'\033[32m' C_WARN=$'\033[33m' C_ERR=$'\033[31m' C_DIM=$'\033[2m' C_OFF=$'\033[0m'
else
  C_OK="" C_WARN="" C_ERR="" C_DIM="" C_OFF=""
fi

ok() { printf '%s✓%s %s\n' "$C_OK" "$C_OFF" "$1"; }
warn() { printf '%s!%s %s\n' "$C_WARN" "$C_OFF" "$1"; }
die() { printf '%s✗%s %s\n' "$C_ERR" "$C_OFF" "$1" >&2; exit 1; }
# fd 3 is the real stdout, so a dry run still shows what a silenced command would do.
exec 3>&1
would() { printf '%s·%s would %s\n' "$C_DIM" "$C_OFF" "$1" >&3; }

# Runs a command, or in a dry run only says it would.
run() {
  if [ "$DRY_RUN" = 1 ]; then would "run: $*"; return 0; fi
  "$@"
}

# ---- arguments ----------------------------------------------------------------------

need_value() { [ $# -ge 2 ] && [ -n "$2" ] || die "$1 needs a value"; }

while [ $# -gt 0 ]; do
  case "$1" in
    --ref) need_value "$@"; REF="$2"; shift 2 ;;
    --from-source) FROM_SOURCE=1; shift ;;
    --name) need_value "$@"; PERSON_NAME="$2"; shift 2 ;;
    --telegram-token) need_value "$@"; TG_TOKEN="$2"; shift 2 ;;
    --telegram-chat-id) need_value "$@"; TG_CHAT_ID="$2"; shift 2 ;;
    --no-launchd) NO_LAUNCHD=1; shift ;;
    --no-ui) NO_UI=1; shift ;;
    --yes|-y) YES=1; shift ;;
    --dry-run) DRY_RUN=1; shift ;;
    --uninstall) UNINSTALL=1; shift ;;
    --help|-h) usage; exit 0 ;;
    *) die "unknown option: $1 (see --help)" ;;
  esac
done

# ---- run from a pipe: clone, then run the checkout's own install.sh -------------------

script_dir() {
  local source="${BASH_SOURCE[0]:-}"
  [ -n "$source" ] && [ -f "$source" ] || return 1
  (cd "$(dirname "$source")" && pwd)
}

newest_tag() {
  git ls-remote --tags --refs --sort=-v:refname "$REPO_URL" 'v*' 2>/dev/null |
    head -n 1 | sed 's#.*refs/tags/##'
}

SRC_DIR="$(script_dir || true)"
if [ -z "$SRC_DIR" ] || [ ! -f "$SRC_DIR/src/cli/main.ts" ]; then
  command -v git >/dev/null || die "git is required"
  [ -n "$REF" ] || REF="$(newest_tag)"
  [ -n "$REF" ] || REF="main"
  if [ "$DRY_RUN" = 1 ]; then
    would "clone or update $REPO_URL at $REF in $ORCH_DIR, then run its install.sh"
    exit 0
  fi
  if [ -d "$ORCH_DIR/.git" ]; then
    git -C "$ORCH_DIR" fetch --quiet --tags --force origin
  else
    mkdir -p "$(dirname "$ORCH_DIR")"
    git clone --quiet "$REPO_URL" "$ORCH_DIR"
  fi
  if git -C "$ORCH_DIR" rev-parse --quiet --verify "refs/remotes/origin/$REF" >/dev/null; then
    git -C "$ORCH_DIR" checkout --quiet -B "$REF" "origin/$REF"
  else
    git -C "$ORCH_DIR" checkout --quiet --detach "$REF"
  fi
  ok "checkout $ORCH_DIR at $REF"
  # The checkout's install.sh gets the same flags; --ref comes last, so it wins.
  exec bash "$ORCH_DIR/install.sh" ${ORIGINAL_ARGS[@]+"${ORIGINAL_ARGS[@]}"} --ref "$REF"
fi

# ---- from here on we run inside a checkout ----------------------------------------------

ORCH_HOME="${ORCH_HOME:-$HOME/.orch}"
export ORCH_HOME
BIN_DIR="$HOME/.orch/bin"
BIN="$BIN_DIR/orch"
HERDR_HOME="$HOME/.config/herdr-app"
PLIST="$HOME/Library/LaunchAgents/$LAUNCHD_LABEL.plist"
TOKEN_FILE="$ORCH_HOME/telegram.token"
STAMP="$(date +%Y%m%d%H%M%S)"
TMP="$(mktemp -d)"
TEMP_DAEMON_PID=""
cleanup() {
  if [ -n "$TEMP_DAEMON_PID" ]; then kill "$TEMP_DAEMON_PID" 2>/dev/null || true; fi
  rm -rf "$TMP"
}
trap cleanup EXIT

# launchd is used only on macOS, for the account's real home: a throwaway HOME (tests)
# must never load a job into the person's session.
real_home="$(eval echo "~$(id -un)")"
if [ "$NO_LAUNCHD" = 0 ]; then
  if [ "$(uname -s)" != "Darwin" ]; then
    NO_LAUNCHD=1; warn "not macOS: no launchd job; start orchd yourself with: orch daemon run"
  elif [ "$HOME" != "$real_home" ]; then
    NO_LAUNCHD=1; warn "HOME is not your account's home: launchd steps skipped"
  fi
fi

launchd_loaded() {
  [ "$NO_LAUNCHD" = 0 ] && launchctl print "gui/$(id -u)/$LAUNCHD_LABEL" >/dev/null 2>&1
}

launchd_stop() {
  if launchd_loaded; then
    run launchctl bootout "gui/$(id -u)/$LAUNCHD_LABEL" || true
    [ "$DRY_RUN" = 1 ] || ok "launchd job stopped"
  fi
}

backup() {
  local file="$1"
  [ -f "$file" ] || return 0
  run cp -p "$file" "$file.bak-orch-$STAMP"
}

# ---- uninstall ------------------------------------------------------------------------

if [ "$UNINSTALL" = 1 ]; then
  [ -x "$BIN" ] || die "orch is not installed in $BIN"
  launchd_stop
  if [ -f "$ORCH_HOME/install.json" ]; then
    backup "$HOME/.claude/settings.json"
    backup "$HOME/.claude.json"
    run "$BIN" install --remove >/dev/null
    ok "orch taken out of ~/.claude/settings.json, ~/.claude.json and launchd"
  fi
  if [ -f "$ORCH_HOME/ui-install.json" ]; then
    run "$BIN" ui install --remove >/dev/null
    ok "Herdr mod taken out"
  fi
  if [ -f "$PLIST" ] && [ "$NO_LAUNCHD" = 0 ]; then run rm -f "$PLIST"; fi
  run rm -f "$BIN" "$ORCH_DIR/.installed"
  ok "binary removed; your data stays in $ORCH_HOME"
  exit 0
fi

# ---- the binary -------------------------------------------------------------------------

cpu_suffix() {
  [ "$(uname -s)" = "Darwin" ] || die "release binaries are macOS only; use --from-source"
  case "$(uname -m)" in
    arm64|aarch64) echo "darwin-arm64" ;;
    x86_64) echo "darwin-x64" ;;
    *) die "no release binary for CPU $(uname -m); use --from-source" ;;
  esac
}

# The release to download: --ref when it is a v* tag, else the checkout's exact tag,
# else the newest release.
release_url() {
  local tag="$REF"
  if [[ ! "$tag" =~ ^v[0-9] ]]; then
    tag="$(git -C "$SRC_DIR" describe --tags --exact-match --match 'v*' 2>/dev/null || true)"
  fi
  if [ -n "$tag" ]; then echo "$DOWNLOAD_BASE/download/$tag"; else echo "$DOWNLOAD_BASE/latest/download"; fi
}

fetch_binary() {
  local asset url
  asset="orch-$(cpu_suffix)"
  url="$(release_url)"
  if [ "$DRY_RUN" = 1 ]; then would "download $url/$asset and check it against SHA256SUMS"; return; fi
  command -v curl >/dev/null || die "curl is required"
  curl -fsSL "$url/$asset" -o "$TMP/$asset" || die "download failed: $url/$asset"
  curl -fsSL "$url/SHA256SUMS" -o "$TMP/SHA256SUMS" || die "download failed: $url/SHA256SUMS"
  local want got
  want="$(awk -v f="$asset" '$2 == f || $2 == "*"f { print $1 }' "$TMP/SHA256SUMS")"
  [ -n "$want" ] || die "SHA256SUMS has no line for $asset"
  got="$(shasum -a 256 "$TMP/$asset" | awk '{ print $1 }')"
  [ "$want" = "$got" ] || die "checksum mismatch for $asset"
  mv "$TMP/$asset" "$TMP/orch"
  ok "downloaded $asset ($url), checksum ok"
}

build_binary() {
  if [ "$DRY_RUN" = 1 ]; then would "build with bun in $SRC_DIR (bun install, bun run build)"; return; fi
  command -v bun >/dev/null || die "bun is required for --from-source (https://bun.sh)"
  (cd "$SRC_DIR" && bun install --frozen-lockfile && bun run build) >"$TMP/build.log" 2>&1 ||
    die "build failed in $SRC_DIR"
  cp "$SRC_DIR/dist/orch" "$TMP/orch"
  ok "built from source in $SRC_DIR"
}

if [ "$FROM_SOURCE" = 1 ]; then build_binary; else fetch_binary; fi

launchd_stop
if [ "$DRY_RUN" = 1 ]; then
  would "install the binary to $BIN"
else
  mkdir -p "$BIN_DIR"
  chmod 755 "$TMP/orch"
  mv -f "$TMP/orch" "$BIN"
  ok "installed $BIN ($("$BIN" version))"
fi

# ---- Claude Code: hooks, MCP server; launchd -------------------------------------------

backup "$HOME/.claude/settings.json"
backup "$HOME/.claude.json"
if [ -f "$ORCH_HOME/install.json" ]; then
  run "$BIN" install --remove >/dev/null
fi
run mkdir -p "$HOME/.claude"
run "$BIN" install --binary "$BIN" >/dev/null
[ "$DRY_RUN" = 1 ] || ok "hooks in ~/.claude/settings.json, MCP server in ~/.claude.json"

if [ "$NO_LAUNCHD" = 0 ]; then
  run "$BIN" install --launchd --binary "$BIN" >/dev/null
  run launchctl bootstrap "gui/$(id -u)" "$PLIST"
  [ "$DRY_RUN" = 1 ] || ok "launchd job $LAUNCHD_LABEL started"
fi

# ---- Herdr ------------------------------------------------------------------------------

if [ "$NO_UI" = 1 ]; then
  :
elif [ -d "$HERDR_HOME" ]; then
  if [ -f "$ORCH_HOME/ui-install.json" ]; then run "$BIN" ui install --remove >/dev/null; fi
  run "$BIN" ui install --herdr-home "$HERDR_HOME" --binary "$BIN" >/dev/null
  [ "$DRY_RUN" = 1 ] || ok "Herdr mod and layout in $HERDR_HOME"
else
  warn "no Herdr home at $HERDR_HOME: Herdr mod skipped (run install.sh again after installing Herdr)"
fi

# ---- questions and config ------------------------------------------------------------------

ask() {
  local prompt="$1" answer=""
  if [ "$YES" = 1 ] || [ ! -r /dev/tty ]; then echo ""; return; fi
  printf '%s' "$prompt" >/dev/tty
  IFS= read -r answer </dev/tty || true
  echo "$answer"
}

if [ "$YES" = 0 ] && [ ! -r /dev/tty ]; then warn "no terminal to ask on: using flags and defaults"; fi
[ -n "$PERSON_NAME" ] || PERSON_NAME="$(ask "Your name, as orch's texts should call you (Enter: \"the user\"): ")"
if [ -z "$TG_TOKEN" ] && [ -z "$TG_CHAT_ID" ]; then
  TG_TOKEN="$(ask "Telegram bot token for pings (Enter: no Telegram): ")"
  [ -z "$TG_TOKEN" ] || TG_CHAT_ID="$(ask "Telegram chat id: ")"
fi
if [ -n "$TG_TOKEN" ] && [ -z "$TG_CHAT_ID" ]; then die "a Telegram token needs --telegram-chat-id"; fi

wait_daemon() {
  local tries=0
  until "$BIN" ping >/dev/null 2>&1; do
    tries=$((tries + 1))
    [ "$tries" -lt 40 ] || return 1
    sleep 0.25
  done
}

if [ -n "$PERSON_NAME" ] || [ -n "$TG_TOKEN" ] || [ -n "$TG_CHAT_ID" ]; then
  if [ "$DRY_RUN" = 1 ]; then
    [ -z "$PERSON_NAME" ] || would "run: $BIN config set person.name \"$PERSON_NAME\""
    [ -z "$TG_TOKEN" ] || would "write the bot token to $TOKEN_FILE (mode 600)"
    [ -z "$TG_CHAT_ID" ] || would "run: $BIN config set telegram.chat_id $TG_CHAT_ID"
  else
    # config set runs in the daemon: use the running one, or start one for these calls.
    if ! "$BIN" ping >/dev/null 2>&1; then
      if [ "$NO_LAUNCHD" = 1 ]; then
        "$BIN" daemon run >"$TMP/daemon.log" 2>&1 &
        TEMP_DAEMON_PID=$!
      fi
      wait_daemon || die "orchd did not answer; see $ORCH_HOME/orch.log"
    fi
    if [ -n "$PERSON_NAME" ]; then
      "$BIN" config set person.name "$PERSON_NAME" >/dev/null
      ok "person.name = $PERSON_NAME"
    fi
    if [ -n "$TG_TOKEN" ]; then
      mkdir -p "$ORCH_HOME"
      (umask 077 && printf '%s' "$TG_TOKEN" >"$TOKEN_FILE")
      "$BIN" config set telegram.token_file "$TOKEN_FILE" >/dev/null
      ok "Telegram token in $TOKEN_FILE"
    fi
    if [ -n "$TG_CHAT_ID" ]; then
      "$BIN" config set telegram.chat_id "$TG_CHAT_ID" >/dev/null
      ok "telegram.chat_id = $TG_CHAT_ID"
    fi
  fi
fi

# ---- record and summary -------------------------------------------------------------------

VERSION="$(git -C "$SRC_DIR" describe --tags --always 2>/dev/null || echo unknown)"
COMMIT="$(git -C "$SRC_DIR" rev-parse HEAD 2>/dev/null || echo unknown)"
RECORDED_REF="${REF:-$VERSION}"
if [ "$DRY_RUN" = 1 ]; then
  would "write $ORCH_DIR/.installed"
else
  mkdir -p "$ORCH_DIR"
  printf '{"ref": "%s", "commit": "%s"}\n' "$RECORDED_REF" "$COMMIT" >"$ORCH_DIR/.installed"
fi

echo
if [ "$DRY_RUN" = 1 ]; then
  echo "dry run: nothing was written"
else
  echo "orch $VERSION installed in $BIN"
  [ "$NO_LAUNCHD" = 0 ] || echo "start the daemon with: $BIN daemon run"
  case ":$PATH:" in *":$BIN_DIR:"*) ;; *) echo "add it to PATH: export PATH=\"$BIN_DIR:\$PATH\"" ;; esac
fi
