#!/bin/bash
# One entry per process keeps native mocks, host storage and keyboard state isolated.
set -euo pipefail
cd "$(dirname "$0")/.."
if [[ -z ${NSH_BIN:-} ]]; then
  if [[ -x .tools/nsh/bin/nsh ]]; then NSH_BIN=.tools/nsh/bin/nsh; else NSH_BIN=nsh; fi
fi
export NSH_BIN
mkdir -p .tools
export suite_logs
suite_logs=$(mktemp -d .tools/nsh-tests-XXXXXXXX)
printf 'Logs %s\n' "$suite_logs"
printf '%s\0' tests/nsh/*.test.tsx | xargs -0 -n1 -P "${NSH_JOBS:-5}" sh -c '
 file=$1
 name=${file##*/}
 out=$suite_logs/${name%.test.tsx}.log
 if ! "$NSH_BIN" test "$file" >"$out" 2>&1; then
   echo "FAIL $file"
   grep -A1 "^✗" "$out" | cut -c1-180
   exit 1
 fi
' suite
node --input-type=module - "$suite_logs" <<'JS'
import {readFileSync, readdirSync} from "node:fs";
import {join} from "node:path";
const files=readdirSync("tests/nsh").filter(f=>f.endsWith(".test.tsx"));
let count=0;
for(const file of files){
  const output=readFileSync(join(process.argv[2],file.replace(".test.tsx",".log")),"utf8");
  const match=output.match(/^✓ (\d+) tests?: (\d+) passed, 0 failed/m);
  if(!match || match[1]!==match[2]) throw Error("Missing pass summary for "+file);
  count+=Number(match[1]);
  console.log(file,match[1]);
}
console.log("PASS",files.length,"files,",count,"tests");
JS
