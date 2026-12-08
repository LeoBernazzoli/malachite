#!/usr/bin/env bash
# usage: scripts/sandbox.sh -- scripts/pack-check.sh <malachite-<version>.tar.gz> : installs the tarball as a user
# would, alone (unpacked in a fresh folder, no repo or node_modules of this checkout above it), makes a hub with its
# own CLI, starts its server in that hub and checks it answers: the page, the workspace and the trash (the kit's).
set -euo pipefail
scripts/sandbox.sh --check
tgz=$(realpath "$1")
here=$(mktemp -d)
pid=
trap '[ -z "$pid" ] || kill "$pid" 2>/dev/null; rm -rf "$here"' EXIT
tar -xzf "$tgz" -C "$here"
app=$(echo "$here"/malachite-*)
cd "$here"  # nothing of the checkout's on the way up
"$app/bin/malachite" hub new smoke --in "$here/hub" >/dev/null
port=$(node -e 's=require("net").createServer().listen(0,"127.0.0.1",()=>{console.log(s.address().port);s.close()})')
"$app/bin/malachite" "$here/hub" --port "$port" >"$here/server.log" 2>&1 &
pid=$!
get() { curl -fsS --max-time 5 "http://127.0.0.1:$port$1"; }
for _ in $(seq 60); do get /api/workspace >/dev/null 2>&1 && break; kill -0 "$pid" 2>/dev/null || break; sleep 0.5; done
fail() { echo "pack-check.sh: $1" >&2; cat "$here/server.log" >&2; exit 1; }
get / | grep -qi '<html' || fail "the packed server doesn't serve its page"
get /api/workspace | grep -q '"smoke"' || fail "the packed server isn't in its hub"
get /api/trash >/dev/null || fail "the packed server's trash doesn't answer"
echo "pack-check.sh: $(basename "$tgz") starts alone and answers"
