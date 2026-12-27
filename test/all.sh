#!/bin/zsh
# Every check, side by side: types, the parts, writing from many hands, and the page in Chromium and WebKit, here and as it lives in a Claude Artifact. About a minute.
cd ${0:A:h}/..; T=$(mktemp -d); go() { local n=$1; shift; "$@" > $T/$n 2>&1 || print $n >> $T/bad; }
go types bunx tsc --noEmit & go parts bun test test/unit & go writing bun test test/break/writing.test.ts --timeout 60000 & wait
for e in chromium webkit; do ENGINE=$e go page-$e bun test test/page --timeout 40000 --max-concurrency 4 & ENGINE=$e go claude-$e bun test test/claude --timeout 15000 --concurrent --max-concurrency 5 & ENGINE=$e go break-$e bun test test/break/{typing,hostile}.test.ts --timeout 60000 & ENGINE=$e go break2-$e bun test test/break/hands.test.ts --timeout 60000 & ENGINE=$e go break3-$e bun test test/break/second.test.ts --timeout 60000 & done; wait
for f in $T/*(N); do [[ ${f:t} == bad ]] || print "${(r:16:)${f:t}} $(grep -E '^ *[0-9]+ (pass|fail)' $f | xargs)"; done; grep -hE 'things, a frame' $T/*
[[ -f $T/bad ]] || exit 0; for n in $(<$T/bad); do print "\n== $n"; grep -E '^\(fail|error' $T/$n | cut -c1-220 | head -20; done; print "\nall of it: $T"; exit 1
