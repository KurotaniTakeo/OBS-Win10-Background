# 发布流程

版本号以 `package.json` 为唯一来源；`package-lock.json`、更新日志和 Git Tag 必须与它保持一致。

## 发布前检查

```bash
npm run check:version
```

该命令检查：

- `package.json` 与 `package-lock.json` 版本一致；
- `docs/CHANGELOG.md` 包含当前版本的二级标题；
- `public/config.html` 中的 `app-version` 没有写死版本号。

## 发布步骤

1. 在 `dev` 分支更新版本号并同步锁文件：

   ```bash
   npm version X.Y.Z --no-git-tag-version
   ```

2. 更新 `docs/CHANGELOG.md`，添加 `## vX.Y.Z` 小节，并提交到 `dev`。

3. 合并到 `main`：

   ```bash
   git checkout main
   git pull --ff-only
   git merge --no-ff dev
   ```

4. 在 `main` 的合并提交上创建并推送 Tag：

   ```bash
   git tag -a vX.Y.Z -m "vX.Y.Z"
   git push origin main vX.Y.Z
   ```

5. 等待 GitHub Actions 的 `Release` 工作流完成。工作流会：

   - 校验 Tag 必须位于 `main` 历史中；
   - 运行版本一致性检查；
   - 构建 Windows 便携包 `OBS-Win10-Background-vX.Y.Z-win-x64.zip`，其中包含 `docs/THIRD_PARTY_NOTICES.md` 与 `licenses/Node.js-LICENSE.txt`；
   - 生成 `SHA256SUMS.txt` 并创建 GitHub Release。

6. 发布完成后把 `main` 同步回 `dev`，避免开发分支继续显示旧版本：

   ```bash
   git checkout dev
   git merge main
   git push origin dev
   ```

## 常规 CI

`.github/workflows/ci.yml` 会在推送到 `main` / `dev` 以及 PR 时运行：

- `npm ci`
- `npm run check:version`
- 对仓库内全部 `.js` 文件执行 `node --check`
