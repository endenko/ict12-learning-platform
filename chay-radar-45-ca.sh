#!/usr/bin/env bash
set -euo pipefail

runner_dir="$(cd -- "$(dirname -- "$0")" && pwd)"
runner="$runner_dir/chay-radar-45-ca.cmd"

if [[ ! -f "$runner" ]]; then
  printf '%s\n' 'Hay dat chay-radar-45-ca.cmd canh tep .sh nay.' >&2
  exit 1
fi

if command -v cygpath >/dev/null 2>&1; then
  win_runner="$(cygpath -w "$runner")"
elif command -v wslpath >/dev/null 2>&1; then
  win_runner="$(wslpath -w "$runner")"
else
  printf '%s\n' 'Tren Windows, mo truc tiep chay-radar-45-ca.cmd.' >&2
  exit 1
fi

MSYS2_ARG_CONV_EXCL='*' cmd.exe /d /s /c "\"\"$win_runner\"\""
