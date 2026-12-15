#!/usr/bin/env bash
# Disposable integration fixture: emulate a fixed slot and durable checkpoint
# storage locally. Never point this script at a deployed instance or live data.
set -euo pipefail
image=${1:-potato-realms-pilot}
slot=realms-swap-test
work=$(mktemp -d)
active=$work/slot
phase=setup
mkdir -m 777 "$active"
if docker container inspect "$slot" >/dev/null 2>&1; then
  echo 'An A/B test slot already exists; refusing to replace it.' >&2
  exit 1
fi
cleanup() {
  local result=$?
  if (( result != 0 )); then
    echo "::error::Slot test failed during $phase"
    docker logs "$slot" 2>&1 | tail -22 | python3 -c 'import sys; print("::error::"+sys.stdin.read().replace("%","%25").replace("\n","%0A").replace("\r","%0D"))' || true
    docker inspect -f 'OOMKilled={{.State.OOMKilled}} ExitCode={{.State.ExitCode}}' "$slot" 2>/dev/null || true
  fi
  docker rm -fv "$slot" >/dev/null 2>&1 || true
  # Remove fixture files as the UID that wrote them; no host sudo needed.
  docker run --rm --entrypoint bash -v "$active:/fixture" "$image" \
    -c 'find /fixture -mindepth 1 -maxdepth 1 -exec rm -rf -- {} +' || true
  rm -rf "$work" || true
}
trap cleanup EXIT

wait_for_log() {
  local wanted=$1 attempts=${2:-120}
  for ((i=0; i<attempts; i++)); do
    # Read the whole output so grep cannot trigger a SIGPIPE under pipefail.
    if docker logs "$slot" 2>&1 | grep -F "$wanted" >/dev/null; then return; fi
    [[ $(docker inspect -f '{{.State.Running}}' "$slot") == true ]] || break
    sleep 2
  done
  echo "Missing server log: $wanted" >&2
  return 1
}

command_to_server() {
  timeout 10 docker exec "$slot" bash -c 'printf "%s\n" "$1" > /tmp/slot-console' _ "$1"
}

start() {
  local access=true names=PilotOne,PilotTwo
  if [[ $1 == B ]]; then access=false; names=; fi
  phase="start $1"
  echo "$phase"
  docker run -d --name "$slot" --memory=512m --memory-swap=512m --cpus=1 \
    -e EULA=TRUE -e "WHITELIST=$names" -e PILOT_FLAT_WORLD=TRUE -e REALMS_PVP=false \
    -e REALMS_SLOT_MODE=managed -e "REALMS_WHITELIST_ENABLED=$access" \
    -v "$active:/data" --entrypoint bash "$image" \
    -c 'mkfifo /tmp/slot-console; exec 3<>/tmp/slot-console; exec /opt/realms-start.sh -nojline <&3' >/dev/null
  wait_for_log 'Done ('
  grep -Fx "white-list=$access" "$active/server.properties"
  if [[ $access == false ]]; then grep -Fx '[]' "$active/whitelist.json"; fi
}

spawn_position() {
  command_to_server 'save-all flush'
  wait_for_log 'Saved the world' 15
  python3 - "$active/world/level.dat" <<'PYTHON'
import gzip
import struct
import sys

# Paper's freshly generated fixture writes SpawnX and SpawnZ as named TAG_Ints.
data = gzip.decompress(open(sys.argv[1], 'rb').read())
def coord(name):
    tag = b'\x03\x00\x06' + name
    if data.count(tag) != 1:
        raise ValueError('Missing or ambiguous spawn coordinate')
    return struct.unpack_from('>i', data, data.index(tag) + len(tag))[0]
print(coord(b'SpawnX'), 250, coord(b'SpawnZ'))
PYTHON
}

checkpoint() {
  local world=$1 exit_code
  phase="save $world"
  echo "$phase"
  command_to_server stop
  exit_code=$(timeout 75 docker wait "$slot")
  [[ $exit_code == 0 ]]
  docker logs "$slot" 2>&1 | grep -F 'Saving worlds' >/dev/null
  tar -C "$active" -cf "$work/$world.next.tar" world world_nether world_the_end
  mv "$work/$world.next.tar" "$work/$world.tar"
  docker rm "$slot" >/dev/null
  docker run --rm --entrypoint bash -v "$active:/fixture" "$image" \
    -c 'find /fixture -mindepth 1 -maxdepth 1 -exec rm -rf -- {} +'
}

start A
phase='check Realm settings on Paper'
grep -Fx 'pvp=false' "$active/server.properties"
command_to_server 'minecraft:gamerule keepInventory true'
wait_for_log 'Game rule keepInventory has been updated to true' 15
phase='check diamond in A'
position_a=$(spawn_position)
command_to_server "setblock $position_a minecraft:diamond_block"
wait_for_log 'Block placed' 15
command_to_server "testforblock $position_a minecraft:diamond_block"
wait_for_log 'Successfully found the block at' 15
checkpoint A

start B
phase='check emerald in B'
position_b=$(spawn_position)
command_to_server "setblock $position_b minecraft:emerald_block"
wait_for_log 'Block placed' 15
command_to_server "testforblock $position_b minecraft:emerald_block"
wait_for_log 'Successfully found the block at' 15
checkpoint B

tar -C "$active" -xf "$work/A.tar" --no-same-owner
chmod -R ugo+rwX "$active/world" "$active/world_nether" "$active/world_the_end"
start restored-A
phase='check diamond in restored A'
command_to_server "testforblock $position_a minecraft:diamond_block"
wait_for_log 'Successfully found the block at' 15
checkpoint restored-A
printf 'PASS: same slot served world A (diamond), world B (emerald), then restored world A (diamond).\n'
