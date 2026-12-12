# cyqmq.pluginstore — YesPlayMusic 内嵌音源插件汇总页

一个 YesPlayMusic 插件，内部内嵌一份**音源插件汇总页**：展示打了
[`yesplaymusic-plugin`](https://github.com/topics/yesplaymusic-plugin) 话题的插件，
并合并 GitHub Pages 上手动策展的清单（用于补录**未打话题标签**的插件）。

- 插件 id：`cyqmq.pluginstore`
- 需要 YesPlayMusic **3.0.0** 及以上

## 这是什么

- 本插件会出现在 YesPlayMusic 的**音乐来源**列表里。选中它，首页就是**插件汇总页**。
- 汇总页把每个插件仓库展示为一张条目卡（名称=插件名、专辑=仓库、歌手=作者）。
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

## 数据来源（按优先级）

1. **策展清单（主来源）**：GitHub Pages 的 [`plugins.json`](https://github.com/cyqmq/yesplaymusic-plugins/blob/main/plugins.json)
   —— 由后端仓库的 `build.js` 生成：合并 `curated.json`（手动策展，补录**没打话题标签**的插件）
   与 GitHub 话题 `topic:yesplaymusic-plugin`，并**解析好每个仓库的 logo**（icon.png → icon.jpg → icon.webp）。
   名字/简介/官方标记/logo 以此为准。
2. **同源兜底**：Pages 域名不可达时，改拉同一份 `plugins.json` 的
   `raw.githubusercontent.com` 地址。
3. **实时发现（兜底）**：GitHub Search API（`topic:yesplaymusic-plugin`），①②都不可用时使用。
   此时插件会**本地探测一次** `icon.png` / `icon.jpg` 补齐 logo（不会覆盖后端已解析好的 logo），
   避免整页只剩作者头像。
4. **缓存（兜底）**：上次成功拉取的列表（①②③都不可用时使用，哪怕已过期）。

合并后去重；缓存存于插件数据目录，5 分钟有效期。**缓存 key 带结构版本号（`plugins_2`）**——
插件「更新」只替换文件、不会清缓存，不加版本号的话，旧的无 logo 列表会在有效期内命中，
表现成「更新了却没变化，必须卸载重装才刷新」。改字段结构时把 `CACHE_VER` +1 即可让旧缓存失效。

### 后端地址

插件固定使用 `https://cyqmq.github.io/yesplaymusic-plugins` 拉取策展清单，**无需任何设置**；
如需换地址，改 `index.js` 顶部的 `SERVER` 常量即可。

> 权限（见 `plugin.json`）：只访问 `api.github.com`、`github.com`、`*.githubusercontent.com` 与
> `cyqmq.github.io`，用于拉取话题列表、策展清单与加载仓库图标/作者头像。

## 更新

修改 `plugin.json` 的 `version` 后，发一个版本号一致的 GitHub Release（tag `v1.1.0` 或 `1.1.0`），
应用会在插件卡片上显示「更新」。

## 协议

[MIT](LICENSE)。本插件只是聚合展示第三方插件信息，不包含、不分发任何音乐内容。
