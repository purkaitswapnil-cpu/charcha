#!/usr/bin/env bash
# Retired: the old upload archived private local files and enabled polling immediately.
set -eu
case "${1:-help}" in
  status|check|logs)
    : "${FLOW_SSH_HOST:?Set FLOW_SSH_HOST for the existing legacy server}"
    exec ssh -o StrictHostKeyChecking=yes -i "${FLOW_SSH_KEY:-$HOME/.ssh/avid_oracle}" "$FLOW_SSH_HOST" 'systemctl is-active charcha-flow charcha-chrome' ;;
  *) echo 'Use the staged Oracle.cmd installer. See ops/oracle/README.txt. Do not copy browser profiles.' >&2; exit 2 ;;
esac
