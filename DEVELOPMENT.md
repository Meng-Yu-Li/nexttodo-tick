# 记一记 · 开发维护说明

这个文件给维护者看，不打进插件包。用户安装与设置见 [README.md](README.md)。

## 基本情况

- 类型：功能插件
- 当前版本：1.3.0
- 接口版本：api 1.3
- GitHub 仓库：https://github.com/Meng-Yu-Li/nexttodo-tick
- 最新发布包：`..\_发布包\记一记-1.3.0.zip`
- 插件简介：洗头、充电、浇花这类常做的事，点一下记下今天，就能看到距上次多久。

## 目录说明

- `plugin.json`：插件清单与扩展点。
- `index.html`：主页面（脚本、样式内联）。
- `icon.svg`、`screenshots/`：图标与市场截图。
- `README.md` / `README.en.md`：中英文用户说明。

## 构建与发布

仓库没有 `package.json`，使用官方 CLI：

```sh
npx @nexttodo/plugin@1.7.0 build
npx @nexttodo/plugin@1.7.0 check dist/plugin.zip --strict
```

更新 `plugin.json` 的 `version` 后提交，打 `vX.Y.Z` 标签推送，由 GitHub Actions 构建 Release。

## 注意事项

- 记录保存在插件自己的 `nt.storage` 中，升级时不要改变已有键的含义。
- 连续点按会触发写入限流（每设备每分钟最多 60 次），注意合并写入。