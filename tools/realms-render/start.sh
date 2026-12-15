#!/usr/bin/env bash
set -euo pipefail

if [[ ${EULA:-} != TRUE ]]; then
  echo 'Set EULA=TRUE only after accepting https://aka.ms/MinecraftEULA.' >&2
  exit 1
fi

# A managed Realm may explicitly open access; absent settings fail closed.
whitelist_enabled=${REALMS_WHITELIST_ENABLED:-true}
players=()
case $whitelist_enabled in
  true)
    # These are exact Minecraft names, not launcher login identities.
    if [[ ! ${WHITELIST:-} =~ ^[A-Za-z0-9_]{1,16}(,[A-Za-z0-9_]{1,16})*$ ]]; then
      echo 'Set WHITELIST to Minecraft usernames separated by commas (no spaces).' >&2
      exit 1
    fi
    IFS=, read -r -a players <<< "$WHITELIST"
    declare -A seen_players=()
    for player in "${players[@]}"; do
      if [[ ${seen_players[${player,,}]+set} ]]; then
        echo 'Use distinct Minecraft usernames in WHITELIST.' >&2
        exit 1
      fi
      seen_players[${player,,}]=1
    done
    ;;
  false)
    if [[ ${REALMS_SLOT_MODE:-off} != managed ]]; then
      echo 'Open access is available only in managed mode.' >&2
      exit 1
    fi
    ;;
  *) echo 'Invalid whitelist state.' >&2; exit 1 ;;
esac
max_players=${REALMS_MAX_PLAYERS:-20}
if [[ ! $max_players =~ ^[1-9][0-9]{0,4}$ ]] || (( max_players > 65535 )); then
  echo 'Set REALMS_MAX_PLAYERS to a positive integer (default 20).' >&2
  exit 1
fi

export SERVER_PORT=${PORT:-10000}
if [[ ! $SERVER_PORT =~ ^[0-9]{1,5}$ ]] || (( 10#$SERVER_PORT < 1 || 10#$SERVER_PORT > 65535 )); then
  echo 'Invalid PORT.' >&2
  exit 1
fi
# The image's username resolver looks up online profiles. Bukkit offline mode
# instead hashes the exact, case-sensitive name with its OfflinePlayer prefix.
offline_uuid() {
  local digest variant
  digest=$(printf 'OfflinePlayer:%s' "$1" | md5sum)
  variant=$(( (16#${digest:16:1} & 3) | 8 ))
  printf '%s-%s-3%s-%x%s-%s' "${digest:0:8}" "${digest:8:4}" \
    "${digest:13:3}" "$variant" "${digest:17:3}" "${digest:20:12}"
}
mkdir -p /data
{
  printf '['
  separator=''
  for player in "${players[@]}"; do
    printf '%s{"name":"%s","uuid":"%s"}' "$separator" "$player" "$(offline_uuid "$player")"
    separator=,
  done
  printf ']\n'
} > /data/whitelist.json
# No operators, RCON, query, or public player list management for this pilot.
printf '[]\n' > /data/ops.json
printf 'eula=true\n' > /data/eula.txt
mkdir -p /data/plugins /data/cache
cp /opt/paper-bootstrap/cache/patched_1.12.2.jar /data/cache/
cp /opt/pilot-plugins/*.jar /data/plugins/
# Legacy Paper uses integer values for these settings. Validate before writing.
case ${REALMS_DIFFICULTY:-easy} in
  peaceful) difficulty=0 ;; easy) difficulty=1 ;; normal) difficulty=2 ;; hard) difficulty=3 ;;
  *) echo 'Invalid REALMS_DIFFICULTY' >&2; exit 1 ;;
esac
case ${REALMS_GAME_MODE:-survival} in
  survival) game_mode=0 ;; creative) game_mode=1 ;; adventure) game_mode=2 ;; spectator) game_mode=3 ;;
  *) echo 'Invalid REALMS_GAME_MODE' >&2; exit 1 ;;
esac
case ${REALMS_WORLD_TYPE:-default} in
  default) world_type=DEFAULT ;; flat) world_type=FLAT ;; large-biomes) world_type=LARGEBIOMES ;; amplified) world_type=AMPLIFIED ;;
  *) echo 'Invalid REALMS_WORLD_TYPE' >&2; exit 1 ;;
esac
seed=${REALMS_SEED:-}
if [[ ! $seed =~ ^[a-zA-Z0-9_\ -]{0,64}$ ]]; then
  echo 'Invalid REALMS_SEED (use up to 64 letters, digits, spaces, underscores, or hyphens)' >&2
  exit 1
fi
bool_setting() {
  case $1 in true|false) printf '%s' "$1" ;; *) return 1 ;; esac
}
pvp=$(bool_setting "${REALMS_PVP:-true}")
nether=$(bool_setting "${REALMS_NETHER:-true}")
structures=$(bool_setting "${REALMS_STRUCTURES:-true}")
flight=$(bool_setting "${REALMS_FLIGHT:-false}")
cat > /data/server.properties <<EOF
server-port=$SERVER_PORT
server-ip=0.0.0.0
online-mode=false
white-list=$whitelist_enabled
max-players=$max_players
view-distance=3
difficulty=$difficulty
gamemode=$game_mode
level-type=$world_type
level-seed=$seed
spawn-protection=0
allow-flight=$flight
pvp=$pvp
allow-nether=$nether
generate-structures=$structures
enable-command-block=false
enable-query=false
enable-rcon=false
motd=Potato Realms - disposable test
EOF
# CI uses a predictable spawn so the block checks don't depend on a random seed.
if [[ ${PILOT_FLAT_WORLD:-} == TRUE ]]; then
  sed -i 's/^level-type=.*/level-type=FLAT/; s/^generate-structures=.*/generate-structures=false/' /data/server.properties
fi
# A 512 MiB container needs headroom for Netty, class metadata, and the JVM.
exec java -Xms96M -Xmx240M -XX:+UseSerialGC -XX:ActiveProcessorCount=1 \
  -Xss512k -XX:MaxMetaspaceSize=96M -XX:MaxDirectMemorySize=48M \
  -XX:ReservedCodeCacheSize=16M -DPaper.IgnoreJavaVersion=true \
  -jar /opt/paper-1.12.2-1620.jar nogui "$@"
