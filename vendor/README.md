codec.mjs bundles fflate 0.8.2 and @noble/hashes 1.8.0 with esbuild 0.25.12 for offline use in NSH QuickJS. See adjacent licenses. Reproduce with the following commands from inkboat.

```sh
npm install --prefix .tools/backupdeps --no-audit --no-fund --ignore-scripts fflate@0.8.2 @noble/hashes@1.8.0 esbuild@0.25.12
printf '%s\n' "export { unzipSync,zipSync } from 'fflate'" "export {sha256} from '@noble/hashes/sha2'" > .tools/backupdeps/codec.js
.tools/backupdeps/node_modules/.bin/esbuild .tools/backupdeps/codec.js --bundle --platform=browser --format=esm --outfile=vendor/codec.mjs
```

## Login QR code

`qr.mjs` bundles only Kazuhiko Arase's QRCode encoder from `qrcode-terminal` 0.12.0. Its MIT terms are in `qr-LICENSE`. The package's Apache 2.0 license and original copyright and trademark notices are in `qrcode-terminal-LICENSE`. No terminal, network or image service is used at runtime.

To reproduce with esbuild 0.25.12 from the repository root, point `pkg` at a local copy of `qrcode-terminal` 0.12.0. The Homebrew npm installation used here includes that version.

```sh
project="$PWD"
pkg="/opt/homebrew/lib/node_modules/npm/node_modules/qrcode-terminal"
(
  cd "$pkg/vendor/QRCode" && "$project/.tools/backupdeps/node_modules/.bin/esbuild" index.js --bundle --platform=browser --format=esm --banner:js='/*! QRCode for JavaScript | Copyright (c) 2009 Kazuhiko Arase | MIT | Adapted by qrcode-terminal 0.12.0, bundled as ES module for Inkboat. See qr-LICENSE and qrcode-terminal-LICENSE. */' --outfile="$project/vendor/qr.mjs"
)
cp "$pkg/LICENSE" vendor/qrcode-terminal-LICENSE
```

## GB18030 text import

`bookEncodingData.ts` contains the two-byte lookup rows and the Unicode BMP range starts produced by Node's built-in GB18030 decoder. The generator used Node 26.5.1 with ICU 78.3. The Unicode and ICU notices are in `icu-LICENSE`. NSH's desktop JavaScript runtime has no native GB18030 decoder. The fallback in `src/exchange/bookEncoding.ts` works entirely offline.

From the repository root, use a full ICU build of Node with the versions above to reproduce the table and compare it with the built-in decoder.

```sh
node scripts/book-encoding.mjs
node --experimental-strip-types --test tests/bookTransfer.spec.mjs
```

## Skill calculations

The macOS extension uses quickjs-jit 0.15.1 for independent JavaScript calculations. The Rust binding license is in `quickjs-jit-LICENSE` and the engine license in `quickjs-ng-LICENSE`. Both are copied into the application bundle by the packaging script.

## SQLite settings

`sqlite.mjs` bundles sql.js 1.13.0 (SQLite compiled to asm.js for NSH QuickJS) and @msgpack/msgpack 3.1.2. Both are MIT licensed. See sql.js-LICENSE and msgpack-LICENSE. No separate runtime, WASM loader or network request is needed.

```sh
npm install --prefix .tools/config-deps --no-audit --no-fund --ignore-scripts sql.js@1.13.0 @msgpack/msgpack@3.1.2 esbuild@0.25.12
cd .tools/config-deps
echo 'export {default as sqlite} from "sql.js/dist/sql-asm.js";export {encode,decode} from "@msgpack/msgpack";' >index.js
node_modules/.bin/esbuild index.js --bundle --platform=browser --format=esm --external:fs --external:path --external:crypto --define:process=undefined --minify --outfile=../../vendor/sqlite.mjs
cp node_modules/sql.js/LICENSE ../../vendor/sql.js-LICENSE
cp node_modules/@msgpack/msgpack/LICENSE ../../vendor/msgpack-LICENSE
```
