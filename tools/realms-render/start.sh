#!/usr/bin/env bash
set -euo pipefail

if [[ ${EULA:-} != TRUE ]]; then
  echo 'Set EULA=TRUE only after accepting https://aka.ms/MinecraftEULA.' >&2
  exit 1
fi

# Require two explicit pilot names. This is not account authentication.
if [[ ! ${WHITELIST:-} =~ ^([A-Za-z0-9_]{1,16}),([A-Za-z0-9_]{1,16})$ ]]; then
  echo 'Set WHITELIST to two Minecraft usernames separated by a comma (no spaces).' >&2
  exit 1
fi
first=${BASH_REMATCH[1]}
second=${BASH_REMATCH[2]}
if [[ ${first,,} == "${second,,}" ]]; then
  echo 'Use two distinct Minecraft usernames.' >&2
  exit 1
fi

export SERVER_PORT=${PORT:-10000}
if [[ ! $SERVER_PORT =~ ^[0-9]{1,5}$ ]] || (( 10#$SERVER_PORT < 1 || 10#$SERVER_PORT > 65535 )); then
  echo 'Invalid PORT.' >&2
  exit 1
fi
export ENABLE_WHITELIST=true ONLINE_MODE=false ENABLE_RCON=false ENABLE_QUERY=false
exec /image/scripts/start "$@"
