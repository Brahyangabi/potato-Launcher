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
printf '[{"name":"%s","uuid":"%s"},{"name":"%s","uuid":"%s"}]\n' \
  "$first" "$(offline_uuid "$first")" "$second" "$(offline_uuid "$second")" > /data/whitelist.json
# No operators, RCON, query, or public player list management for this pilot.
printf '[]\n' > /data/ops.json
printf 'eula=true\n' > /data/eula.txt
mkdir -p /data/plugins /data/cache
cp /opt/paper-bootstrap/cache/patched_1.12.2.jar /data/cache/
cp /opt/pilot-plugins/*.jar /data/plugins/
cat > /data/server.properties <<EOF
server-port=$SERVER_PORT
server-ip=0.0.0.0
online-mode=false
white-list=true
max-players=2
view-distance=3
spawn-protection=0
allow-flight=false
enable-command-block=false
enable-query=false
enable-rcon=false
motd=Potato Realms - disposable test
EOF
# CI uses a predictable spawn so the block checks don't depend on a random seed.
if [[ ${PILOT_FLAT_WORLD:-} == TRUE ]]; then
  printf 'level-type=FLAT\ngenerate-structures=false\n' >> /data/server.properties
fi
# A 512 MiB container needs headroom for Netty, class metadata, and the JVM.
exec java -Xms96M -Xmx240M -XX:+UseSerialGC -XX:ActiveProcessorCount=1 \
  -Xss512k -XX:MaxMetaspaceSize=96M -XX:MaxDirectMemorySize=48M \
  -XX:ReservedCodeCacheSize=16M -DPaper.IgnoreJavaVersion=true \
  -jar /opt/paper-1.12.2-1620.jar nogui "$@"
