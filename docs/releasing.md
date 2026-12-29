# 砚舟发布清单

先读[桌面打包与验收](packaging.md)。以下命令在砚舟仓库根目录执行。

## 提交与标签

1. 确认目标为 `eyotang/inkboat`，检查远端 main、最新正式版、已有标签和草稿。按功能整理未推送的提交，随功能提交测试和文档。不改写已推送历史，不复用旧标签。
2. 更新 [bundledVersion](../src/core/release.ts)，新增 `docs/releases/v<版本>.md`。说明实际改动、备份、安装步骤、签名与公证情况、各平台差异和未验证项。macOS 包为 `InkBoat.app`，中文显示「砚舟」，须保留可信来源、校验及 [xattr 说明](packaging.md#macos-首次安装)。定向提醒仅在需要时配置，见[应用内更新](packaging.md#应用内更新)。
3. 运行[相关测试](development-checks.md#测试)、类型检查及更新签名测试，核对工作区与发布文件。版本和同名发布说明一起提交。确认 main 快进且标签未占用后从该提交打带注释的标签。

```sh
tag=$(node --input-type=module -e 'import {bundledVersion} from "./src/core/release.ts"; console.log("v"+bundledVersion)')
test -s "docs/releases/$tag.md" && git tag -a "$tag" -m "砚舟 ${tag#v}" &&
  git push --atomic origin main "refs/tags/$tag"
```

## 构建与草稿

- [标签工作流](../.github/workflows/desktop.yml)调用[原生构建矩阵](../.github/workflows/native-build.yml)。核对运行的提交与标签一致。普通分支验证只上传 Actions 产物，不签发更新清单。正式流程仅在标签构建验证通过且有同名说明时创建草稿。
- 对照原生架构、安装和启动记录验收 macOS arm64 DMG 和 ZIP、Windows x64 安装 EXE 和便携 ZIP、Ubuntu amd64 DEB、Omarchy x64 tar.gz。Ubuntu 上的安装和启动测试不能替代 Omarchy 实机验收。
- 汇总六个包及对应摘要到同一目录，执行 `node scripts/package-native.mjs --target all --verify --output <目录>`。核对草稿说明、标签、14 个远端附件的文件名、显示标签、上传状态和 SHA-256。安装包下载名以 `InkBoat-` 开头，中文标签以「砚舟」开头。用内置公钥验证 `latest.json.sig` 对原始 `latest.json` 的 Ed25519 签名及清单中的四个更新包。不得将签名私钥放入日志、仓库或构建产物。
- 构建机排队超时先重试失败任务。必要时可在对应平台本机用同一标签、固定工具链和运行时补建，复用相同提交的其他已验证产物，重新汇总、签名并核验草稿。禁止跨平台改名替代。上传临时产物遇到配额限制时，按[标签重建条件](packaging.md#临时产物配额不足时重建标签)处理。已有草稿先检查缺失项，不覆盖正式版。

## 正式发布与更新同步

仅在用户授权且核验通过后执行。发布前确认目标仓库和标签，确认最新稳定版后再同步。客户端匿名读取，发布者只用本机已有 GitHub 授权写入清单，不新增跨仓库密钥。

```sh
gh release edit "$tag" --draft=false --latest
test "$(gh release view --json tagName --jq .tagName)" = "$tag" &&
  bash scripts/sync-update-feed.sh "$APP_UPDATE_CHECKOUT"
```

`APP_UPDATE_CHECKOUT` 指向 `eyotang/app-update` 的独立干净检出目录。[同步脚本](../scripts/sync-update-feed.sh)只提交 `inkboat/latest.json`，校验稳定版签名和附件，拒绝降级。核对[部署任务](https://github.com/eyotang/app-update/actions/workflows/deploy.yml)对应提交，逐字节比较公网清单和发行附件，验证旧版匿名检查。若部署失败，保留已发布版本，排查并重试部署，分别报告 Release 与镜像状态。不要把推送成功当成上线成功。

## 历史版本

[保留工作流](../.github/workflows/release-retention.yml)在正式发布后运行，也可手动触发。按版本号倒序保留 10 个正式版，删除更早的 Release 和附件，保留 Git 标签。草稿、预发布和非标准版本不参与。检查运行结果，若 Latest 与最高版本不符，或待删除版本仍被构建引用，先修正 Latest 或更新并验证 macOS 运行时来源及摘要，再重新运行工作流。
