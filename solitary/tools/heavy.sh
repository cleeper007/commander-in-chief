#!/bin/bash
# run a heavy job in one of 2 shared slots
L=/tmp/claude-0/s/263135059510/scratchpad/locks; mkdir -p $L
while :; do for i in 1 2; do exec 9>$L/slot$i; if flock -n 9; then nice -n 5 "$@"; exit $?; fi; done; sleep 1; done
