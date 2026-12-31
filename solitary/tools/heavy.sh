#!/bin/bash
# Run a heavy job (Blender, bakes, custom browser scripts) in one of 2 shared slots, and only once enough memory is free.
# NEED=MB of memory required before starting (default 4000).
L=/tmp/claude-0/s/263135059510/scratchpad/locks; mkdir -p $L; NEED=${NEED:-4000}
while :; do
  A=$(awk '/MemAvailable/{print int($2/1024)}' /proc/meminfo)
  if [ "$A" -gt "$NEED" ]; then for i in 1 2; do exec 9>$L/slot$i; if flock -n 9; then nice -n 5 "$@" 9>&9; exit $?; fi; done; fi
  sleep $((1 + RANDOM % 2))
done
