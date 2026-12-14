#!/usr/bin/env bash
# Disposable integration fixture: emulate a fixed slot and durable checkpoint
# storage locally. Never point this script at a deployed instance or live data.
set -euo pipefail
image=${1:-potato-realms-pilot}
slot=realms-swap-test
work=$(mktemp -d)
active=$work/slot
mkdir -m 777 "$active"
if docker container inspect "$slot" >/dev/null 2>&1; then
  echo 'An A/B test slot already exists; refusing to replace it.' >&2
  exit 1
fi
cleanup() {
  local result=$?
  if (( result != 0 )); then
    docker logs "$slot" 2>&1 | tail -40 | sed 's/%/%25/g; s/^/::error::/' || true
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
  local wanted=$1
  for ((i=0; i<120; i++)); do
    # Read the whole output so grep cannot trigger a SIGPIPE under pipefail.
    if docker logs "$slot" 2>&1 | grep -F "$wanted" >/dev/null; then return; fi
    [[ $(docker inspect -f '{{.State.Running}}' "$slot") == true ]] || break
    sleep 2
  done
  echo "Missing server log: $wanted" >&2
  return 1
}

command_to_server() {
  docker exec "$slot" bash -c 'printf "%s\n" "$1" > /proc/1/fd/0' _ "$1"
}

start() {
  docker run -di --name "$slot" --memory=512m --memory-swap=512m --cpus=1 \
    -e EULA=TRUE -e WHITELIST=PilotOne,PilotTwo -v "$active:/data" "$image" >/dev/null
  wait_for_log 'Done ('
}

checkpoint() {
  local world=$1 exit_code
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

start
command_to_server 'setblock 0 250 0 minecraft:diamond_block'
wait_for_log 'Block placed'
command_to_server 'testforblock 0 250 0 minecraft:diamond_block'
wait_for_log 'Successfully found the block at'
checkpoint A

start
command_to_server 'setblock 0 250 0 minecraft:emerald_block'
wait_for_log 'Block placed'
command_to_server 'testforblock 0 250 0 minecraft:emerald_block'
wait_for_log 'Successfully found the block at'
checkpoint B

tar -C "$active" -xf "$work/A.tar" --no-same-owner
chmod -R ugo+rwX "$active/world" "$active/world_nether" "$active/world_the_end"
start
command_to_server 'testforblock 0 250 0 minecraft:diamond_block'
wait_for_log 'Successfully found the block at'
checkpoint restored-A
printf 'PASS: same slot served world A (diamond), world B (emerald), then restored world A (diamond).\n'
