// cyqmq.pluginstore — 内嵌音源插件汇总页
//
// 这个插件在 YesPlayMusic 的「音乐来源」里占一个位置。选中它进入的首页，
// 就是一份实时更新的「yesplaymusic-plugin 话题插件」汇总页。
//
// 数据来源（三份，按优先级）：
//   1. 策展清单 —— GitHub Pages 上的 plugins.json（手动维护，用来补录「未打话题标签」的插件）；
//   2. 实时发现 —— GitHub Search API 的 topic:yesplaymusic-plugin；
//   3. 保底 —— 插件内嵌列表，上面两个都不可用（限流/断网）且没有缓存时使用。
// 策展清单与缓存都在 host.storage 里，进入汇总页时按 TTL 刷新。
//
// 条目不是歌曲：stream 会抛 unavailable，所以双击播放不了；主要交互是右键菜单。

const GITHUB = "https://api.github.com";
const TOPIC = "yesplaymusic-plugin";
const DEFAULT_SERVER = "https://cyqmq.github.io/yesplaymusic-plugins";
const CACHE_KEY = "plugins";
const CACHE_TTL = 5 * 60 * 1000; // 5 分钟，兼顾「实时」和 GitHub 匿名接口的限流
const PAGE_SIZE = 50;

// ---------------------------------------------------------------------------
// 保底来源（GitHub API 与 GitHub Pages 都不可用时使用）
// [仓库全名, 显示名, 简介]
// ---------------------------------------------------------------------------
const FALLBACK = [
  ["qier222/ypm-plugin-subsonic", "Subsonic / Navidrome", "官方插件，连接 Subsonic / Navidrome 等兼容的自建音乐服务器。"],
  ["qier222/ypm-plugin-jellyfin", "Jellyfin", "官方插件，连接自建的 Jellyfin 媒体服务器。"],
  ["qier222/ypm-plugin-emby", "Emby", "官方插件，连接自建的 Emby 媒体服务器。"],
  ["qier222/ypm-plugin-plex", "Plex", "官方插件，连接自建的 Plex 媒体服务器。"],
  ["cyqmq/ypm-plugin-bodian", "波点音乐", "波点音乐 (Bodian Music) 音源插件。"],
  ["cyqmq/ypm-steam-status", "Steam 状态", "把正在听的歌实时同步到 Steam 好友状态（内置桥接程序 + 扫码登录）。"],
  ["cyqmq/ypm-plugin-pluginstore", "插件汇总", "内嵌音源插件汇总页：展示 yesplaymusic-plugin 话题插件。"],
  ["aliuxq/ypm-plugin-netease", "网易云音乐", "扫码登录网易云，浏览歌单、每日推荐与排行榜。"],
  ["lymzzyh/ypm-plugin-netease", "网易云音乐", "网易云音乐源：扫码登录，支持我的云盘、四档音质与多语言界面。"]
];

// 中文显示名与简介（覆盖 GitHub 原始英文描述，展示更统一）
const KNOWN = {
  "qier222/ypm-plugin-subsonic": { name: "Subsonic / Navidrome", desc: "官方插件，连接 Subsonic / Navidrome 等兼容的自建音乐服务器。" },
  "qier222/ypm-plugin-jellyfin": { name: "Jellyfin", desc: "官方插件，连接自建的 Jellyfin 媒体服务器，播放私人音乐库。" },
  "qier222/ypm-plugin-emby": { name: "Emby", desc: "官方插件，连接自建的 Emby 媒体服务器，播放私人音乐库。" },
  "qier222/ypm-plugin-plex": { name: "Plex", desc: "官方插件，连接自建的 Plex 媒体服务器，播放私人音乐库。" },
  "cyqmq/ypm-plugin-bodian": { name: "波点音乐", desc: "波点音乐 (Bodian Music) 音源插件：曲库、歌单与播放。" },
  "cyqmq/ypm-steam-status": { name: "Steam 状态", desc: "把正在听的歌实时同步到 Steam 好友状态（内置桥接程序 + 扫码登录）。" },
  "cyqmq/ypm-plugin-pluginstore": { name: "插件汇总", desc: "内嵌音源插件汇总页：展示 yesplaymusic-plugin 话题插件，右键复制安装链接 / 打开仓库 / 查看详情。" },
  "aliuxq/ypm-plugin-netease": { name: "网易云音乐", desc: "扫码登录网易云，浏览歌单、每日推荐、私人 FM 与排行榜。" },
  "lymzzyh/ypm-plugin-netease": { name: "网易云音乐", desc: "网易云音乐源：扫码登录，支持我的云盘、四档音质与多语言界面。" },
  "lymzzyh/ypm-plugin-qqmusic": { name: "QQ 音乐", desc: "QQ 音乐音源插件：登录后使用 QQ 音乐曲库、歌单与播放。" }
};

// ---------------------------------------------------------------------------
// 数据层
// ---------------------------------------------------------------------------
function serverBase() {
  const raw = (host.setting("server") || "").trim().replace(/\/+$/, "");
  return raw || DEFAULT_SERVER;
}

function normalizeRepo(repo) {
  const full = repo.full_name;
  const k = KNOWN[full] || {};
  return {
    id: full,
    name: k.name || repo.name || full,
    desc: k.desc || repo.description || "",
    stars: repo.stargazers_count ?? 0,
    author: (repo.owner && repo.owner.login) || full.split("/")[0],
    avatar: (repo.owner && repo.owner.avatar_url) || "",
    license: (repo.license && repo.license.spdx_id) || "",
    updated: repo.updated_at || "",
    url: repo.html_url || `https://github.com/${full}`,
    official: ((repo.owner && repo.owner.login) || full.split("/")[0]) === "qier222"
  };
}

// 策展条目（来自 GitHub Pages 的 plugins.json）
function normalizeCurated(c) {
  const repo = c.repo;
  const k = KNOWN[repo] || {};
  const author = c.author || repo.split("/")[0];
  return {
    id: repo,
    name: k.name || c.name || repo.split("/")[1] || repo,
    desc: k.desc || c.desc || "",
    stars: c.stars ?? 0,
    author,
    avatar: c.avatar || "",
    license: c.license || "",
    updated: c.updated || "",
    url: c.url || `https://github.com/${repo}`,
    official: c.official ?? author === "qier222"
  };
}

function fallbackList() {
  return FALLBACK.map((row) => ({
    id: row[0],
    name: row[1],
    desc: row[2],
    stars: 0,
    author: row[0].split("/")[0],
    avatar: "",
    license: "",
    updated: "",
    url: `https://github.com/${row[0]}`,
    official: row[0].split("/")[0] === "qier222"
  }));
}

async function fetchCurated() {
  const server = serverBase();
  const r = await fetch(`${server}/plugins.json`, {
    signal: AbortSignal.timeout(15000),
    headers: { Accept: "application/json" }
  });
  if (!r.ok) throw new Error(`策展清单 ${r.status}`);
  const data = await r.json();
  const list = data.curated || [];
  if (!Array.isArray(list)) throw new Error("策展清单格式不对");
  return list.map(normalizeCurated);
}

async function fetchTopic() {
  const url = `${GITHUB}/search/repositories?q=topic:${TOPIC}&sort=stars&order=desc&per_page=100`;
  const r = await fetch(url, {
    signal: AbortSignal.timeout(15000),
    headers: { Accept: "application/vnd.github+json", "User-Agent": "yesplaymusic-plugin" }
  });
  if (!r.ok) throw new Error(`GitHub API ${r.status}`);
  const data = await r.json();
  return (data.items || []).map(normalizeRepo);
}

// 策展清单优先（名字/简介/官方标记），实时数据补充星标、许可、更新时间
function mergeList(curated, topic) {
  const map = new Map();
  for (const c of curated) map.set(c.id, c);
  for (const t of topic) {
    const cur = map.get(t.id);
    if (cur) {
      if (!cur.avatar) cur.avatar = t.avatar;
      cur.stars = t.stars;
      cur.license = cur.license || t.license;
      cur.updated = t.updated || cur.updated;
    } else {
      map.set(t.id, t);
    }
  }
  return [...map.values()];
}

async function getPlugins() {
  const cached = host.storage.get(CACHE_KEY);
  if (cached && Date.now() - (cached.fetchedAt || 0) < CACHE_TTL) return cached.list;
  let list;
  try {
    const [curated, topic] = await Promise.allSettled([fetchCurated(), fetchTopic()]);
    const merged = mergeList(curated.status === "fulfilled" ? curated.value : [], topic.status === "fulfilled" ? topic.value : []);
    if (!merged.length) throw new Error("策展清单与 GitHub API 都为空");
    list = merged;
  } catch (e) {
    if (cached && cached.list) return cached.list;
    return fallbackList();
  }
  try {
    host.storage.set(CACHE_KEY, { fetchedAt: Date.now(), server: serverBase(), list });
  } catch {
    // 缓存失败不影响本次展示
  }
  return list;
}

// ---------------------------------------------------------------------------
// 展示层：把仓库映射成 Track 行，让右键菜单（trackMenu）可用
// ---------------------------------------------------------------------------
function toTrack(p) {
  return {
    id: p.id,
    name: p.name,
    artists: p.avatar
      ? [{ id: p.author, name: p.author, imageUrl: p.avatar }]
      : [{ id: p.author, name: p.author }],
    album: p.avatar
      ? { id: `album-${p.id}`, name: p.id.split("/")[1] || p.name, imageUrl: p.avatar }
      : { id: `album-${p.id}`, name: p.id.split("/")[1] || p.name },
    url: p.url
  };
}

function formatDate(iso) {
  if (!iso) return "未知";
  const t = new Date(iso);
  if (Number.isNaN(t.getTime())) return "未知";
  const mm = String(t.getMonth() + 1).padStart(2, "0");
  const dd = String(t.getDate()).padStart(2, "0");
  return `${t.getFullYear()}-${mm}-${dd}`;
}

function detailMessage(p) {
  const lines = [
    p.desc || "（无描述）",
    "",
    `安装链接：github.com/${p.id}`,
    `星标：${p.stars}`,
    `许可：${p.license || "未知"}`,
    `最近更新：${formatDate(p.updated)}`,
    `作者：${p.author}`,
    "",
    "安装方法：YesPlayMusic → 设置 → 插件 → 安装插件，粘贴上面的安装链接。"
  ];
  return lines.join("\n");
}

// ---------------------------------------------------------------------------
// 导出的操作
// ---------------------------------------------------------------------------
export async function home() {
  const list = await getPlugins();
  const official = list.filter((p) => p.official);
  const community = list.filter((p) => !p.official);
  const sections = [];
  if (official.length) sections.push({ title: "官方插件", style: "songs", tracks: official.map(toTrack) });
  if (community.length) sections.push({ title: `社区插件（${TOPIC} + 策展）`, style: "songs", tracks: community.map(toTrack) });
  return { sections };
}

export async function search({ query, kind, offset = 0 }) {
  const list = await getPlugins();
  const q = (query || "").trim().toLowerCase();
  const filtered = list.filter(
    (p) =>
      !q ||
      p.name.toLowerCase().includes(q) ||
      p.desc.toLowerCase().includes(q) ||
      p.id.toLowerCase().includes(q) ||
      p.author.toLowerCase().includes(q)
  );
  const from = Number(offset) || 0;
  const out = {};
  if (!kind || kind === "tracks") {
    out.tracks = filtered.slice(from, from + PAGE_SIZE).map(toTrack);
    out.more = from + PAGE_SIZE < filtered.length;
  }
  return out;
}

export async function suggest({ query }) {
  const list = await getPlugins();
  const q = (query || "").trim().toLowerCase();
  if (!q) return [];
  const names = new Set();
  for (const p of list) {
    if (p.name.toLowerCase().includes(q)) names.add(p.name);
    if (names.size >= 8) break;
  }
  return [...names];
}

export async function stream() {
  const e = new Error("这是插件条目，不能播放；请右键使用菜单");
  e.code = "unavailable";
  throw e;
}

export async function trackMenu() {
  return {
    items: [
      { id: "copy", title: "复制安装链接" },
      { id: "open", title: "打开 GitHub 仓库" },
      { id: "detail", title: "查看详情" }
    ],
    hide: ["play", "next", "queue", "like", "addToPlaylist", "album", "artist", "similar", "dislike", "remove"]
  };
}

export async function menuAction({ id, track }) {
  const p = {
    id: track.id,
    name: track.name,
    desc: "",
    author: (track.artists && track.artists[0] && track.artists[0].name) || "",
    url: track.url || `https://github.com/${track.id}`,
    stars: 0,
    license: "",
    updated: ""
  };
  // 从缓存/实时数据里补全星标、许可、更新时间（track 里不带这些）
  const list = await getPlugins();
  const full = list.find((x) => x.id === p.id);
  if (full) {
    p.desc = full.desc;
    p.stars = full.stars;
    p.license = full.license;
    p.updated = full.updated;
  }

  if (id === "copy") {
    return { copy: `github.com/${p.id}`, toast: `已复制：github.com/${p.id}` };
  }
  if (id === "open") {
    host.openURL(p.url);
    return { toast: `已打开 ${p.id}` };
  }
  if (id === "detail") {
    const ok = await host.ui.dialog({
      title: p.name,
      message: detailMessage(p),
      confirmText: "知道了"
    });
    if (!ok) return {};
    return { copy: `github.com/${p.id}`, toast: "已复制安装链接" };
  }
  return {};
}
