codec.mjs bundles fflate 0.8.2 and @noble/hashes 1.8.0 with esbuild 0.25.12 for offline use in NSH QuickJS. See adjacent licenses. Reproduce with the following commands from inkboat.

```sh
npm install --prefix .tools/backupdeps --no-audit --no-fund --ignore-scripts fflate@0.8.2 @noble/hashes@1.8.0 esbuild@0.25.12
printf '%s\n' "export { unzipSync,zipSync } from 'fflate'" "export {sha256} from '@noble/hashes/sha2'" > .tools/backupdeps/codec.js
.tools/backupdeps/node_modules/.bin/esbuild .tools/backupdeps/codec.js --bundle --platform=browser --format=esm --outfile=vendor/codec.mjs
```
