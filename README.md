# cyqmq.pluginstore — YesPlayMusic 内嵌音源插件汇总页

一个 YesPlayMusic 插件，内部内嵌一份**音源插件汇总页**：展示所有打了
[`yesplaymusic-plugin`](https://github.com/topics/yesplaymusic-plugin) 话题的插件。

- 插件 id：`cyqmq.pluginstore`
- 需要 YesPlayMusic **3.0.0** 及以上

## 这是什么

- 本插件会出现在 YesPlayMusic 的**音乐来源**列表里。选中它，首页就是**插件汇总页**。
- 汇总页把每个 `yesplaymusic-plugin` 仓库展示为一张条目卡（名称=插件名、专辑=仓库、歌手=作者）。
- **右键条目**出现自定义菜单：
  - **复制安装链接**：复制 `github.com/作者/仓库`，到设置 → 插件 → 安装插件粘贴即可安装；
  - **打开 GitHub 仓库**：用系统浏览器打开仓库页；
  - **查看详情**：弹窗显示简介、安装链接、星标、许可、最近更新、作者。
- 条目是插件而非歌曲，双击播放会提示「不能播放」（`stream` 抛 `unavailable`）。

## 安装

**方式 1：GitHub 链接安装**

YesPlayMusic → 设置 → 插件 →「安装插件」，粘贴：

```
github.com/cyqmq/ypm-plugin-pluginstore
```

**方式 2：本地文件夹安装**

下载 Release zip（或克隆本仓库），用「从本地文件夹安装…」选包含 `plugin.json` 的目录。

装好后在设置 → 插件 →「音乐来源」里选中「插件汇总」，即可进入汇总页。

## 数据来源

1. **主来源**：GitHub Search API（`topic:yesplaymusic-plugin`），进入汇总页时实时拉取，并缓存在
   插件数据目录（5 分钟有效期，兼顾 GitHub 匿名接口的限流）。
2. **保底来源**：插件内嵌一份已知插件列表（官方插件 + 本作者插件等）。当 GitHub API 不可用
   （限流、断网）且无缓存时使用，保证页面始终有内容。

> 权限（见 `plugin.json`）：只访问 `api.github.com`、`github.com` 与 `*.githubusercontent.com`，
> 用于拉取话题列表与加载仓库图标/作者头像。除此之外不访问任何其他站点。

## 更新

修改 `plugin.json` 的 `version` 后，发一个版本号一致的 GitHub Release（tag `v1.1.0` 或 `1.1.0`），
应用会在插件卡片上显示「更新」。

## 协议

[MIT](LICENSE)。本插件只是聚合展示第三方插件信息，不包含、不分发任何音乐内容。
