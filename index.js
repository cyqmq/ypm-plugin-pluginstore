// cyqmq.pluginstore — 内嵌音源插件汇总页
//
// 这个插件在 YesPlayMusic 的「音乐来源」里占一个位置。选中它进入的首页，
// 就是一份实时更新的「yesplaymusic-plugin 话题插件」汇总页。
//
// 数据来源（按优先级）：
//   ① 策展清单 —— GitHub Pages 上的 plugins.json（由 yesplaymusic-plugins 的 build.js 生成，
//      已合并策展 + 话题，并解析好每个仓库的 logo）；名字/简介/官方标记以它为准；
//   ② 同源兜底 —— 同一份 plugins.json 的 raw.githubusercontent.com 地址（①的域名不可达时用）；
//   ③ 实时发现 —— GitHub Search API 的 topic:yesplaymusic-plugin（①②都不可用时兜底，
//      此时本地再探测一次 logo，避免整页只有作者头像）；
//   ④ 缓存 —— 上次成功拉取的列表（①②③都失败时使用，哪怕已过期）。
// 不内置任何固定列表；缓存存于 host.storage，进入汇总页时按 TTL 刷新。
// 注意：缓存 key 带结构版本号（CACHE_VER）。插件「更新」只替换文件、不清 storage，
// 若不版本化，旧缓存（如无 logo 的列表）会在 TTL 内命中，导致更新后页面不刷新。
//
// 条目不是歌曲：stream 会抛 unavailable，所以双击播放不了；主要交互是右键菜单。

const GITHUB = "https://api.github.com";
const TOPIC = "yesplaymusic-plugin";
// 匿名评论/评分后端（Cloudflare Worker），与汇总网页共用同一 API
const COMMENTS_API = "https://yesplaymusic.myeeee.de5.net";
// 数据后端（GitHub Pages）上的策展清单地址，固化在插件里，无需用户配置
const SERVER = "https://cyqmq.github.io/yesplaymusic-plugins";
// 数据后端不可达时的同源兜底：yesplaymusic-plugins 仓库提交的同一份 plugins.json
const SERVER_RAW = "https://raw.githubusercontent.com/cyqmq/yesplaymusic-plugins/HEAD/plugins.json";
const CACHE_KEY = "plugins";
// 缓存结构版本：改动存储结构/字段（如新增 logo 解析）时 +1。
// 插件「更新」只替换文件、不清 host.storage，旧缓存会命中导致页面不刷新；
// 版本号变更是让旧缓存失效、更新后自动重新拉取的唯一可靠手段。
const CACHE_VER = 3;
const cacheKey = `${CACHE_KEY}_${CACHE_VER}`;
const CACHE_TTL = 5 * 60 * 1000; // 5 分钟，兼顾「实时」和 GitHub 匿名接口的限流
const PAGE_SIZE = 50;
const TIMEOUT = 15000;
// 播放器本体，不是插件，需排除
const EXCLUDE = new Set(["qier222/YesPlayMusic"]);
// 首页分类顺序（未列出的归「其他」）
const CATEGORY_ORDER = ["音源", "媒体库", "功能", "汇总", "其他"];

// 中文显示名与简介（覆盖 GitHub 原始英文描述，展示更统一）
const KNOWN = {
  "qier222/ypm-plugin-subsonic": { name: "Subsonic / Navidrome", desc: "官方插件，连接 Subsonic / Navidrome 等兼容的自建音乐服务器。", category: "媒体库" },
  "qier222/ypm-plugin-jellyfin": { name: "Jellyfin", desc: "官方插件，连接自建的 Jellyfin 媒体服务器，播放私人音乐库。", category: "媒体库" },
  "qier222/ypm-plugin-emby": { name: "Emby", desc: "官方插件，连接自建的 Emby 媒体服务器，播放私人音乐库。", category: "媒体库" },
  "qier222/ypm-plugin-plex": { name: "Plex", desc: "官方插件，连接自建的 Plex 媒体服务器，播放私人音乐库。", category: "媒体库" },
  "qier222/ypm-plugin-lastfm": { name: "Last.fm", desc: "官方插件，用自己的 API key 把听歌记录上报到 Last.fm。", category: "功能" },
  "cyqmq/ypm-plugin-bodian": { name: "波点音乐", desc: "波点音乐 (Bodian Music) 音源插件：曲库、歌单与播放。", category: "音源" },
  "cyqmq/ypm-steam-status": { name: "Steam 状态", desc: "把正在听的歌实时同步到 Steam 好友状态（内置桥接程序 + 扫码登录）。", category: "功能" },
  "cyqmq/ypm-plugin-pluginstore": { name: "插件汇总", desc: "内嵌音源插件汇总页：展示 yesplaymusic-plugin 话题插件，右键复制安装链接 / 打开仓库 / 查看详情。", category: "汇总" },
  "aliuxq/ypm-plugin-netease": { name: "网易云音乐", desc: "扫码登录网易云，浏览歌单、每日推荐、私人 FM 与排行榜。", category: "音源" },
  "lymzzyh/ypm-plugin-netease": { name: "网易云音乐", desc: "网易云音乐源：扫码登录，支持我的云盘、四档音质与多语言界面。", category: "音源" },
  "lymzzyh/ypm-plugin-qqmusic": { name: "QQ 音乐", desc: "QQ 音乐音源插件：登录后使用 QQ 音乐曲库、歌单与播放。", category: "音源" }
};

// ---------------------------------------------------------------------------
// ① 主来源：GitHub Pages 生成的 plugins.json
// ---------------------------------------------------------------------------
// 策展条目（后端已解析好 logo），名字/简介以 KNOWN 与策展为准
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
    logo: c.logo || c.icon || "",
    avatar: c.avatar || "",
    license: c.license || "",
    updated: c.updated || "",
    url: c.url || `https://github.com/${repo}`,
    official: c.official ?? author === "qier222",
    category: k.category || c.category || "其他"
  };
}

async function fetchCurated() {
  // Pages 是主地址；部分网络环境下 Pages 域名不可达，退回仓库里的同一份数据
  const urls = [`${SERVER}/plugins.json`, SERVER_RAW];
  let lastErr = null;
  for (const url of urls) {
    try {
      const r = await fetch(url, {
        signal: AbortSignal.timeout(TIMEOUT),
        headers: { Accept: "application/json" }
      });
      if (!r.ok) throw new Error(`数据后端 ${url} 返回 ${r.status}`);
      const data = await r.json();
      // 新格式（build.js 生成）用 plugins；旧格式（手写策展）用 curated
      const raw = Array.isArray(data.plugins) ? data.plugins : (data.curated || []);
      if (!Array.isArray(raw)) throw new Error("数据后端格式不对");
      return raw.filter((c) => c && c.repo && !EXCLUDE.has(c.repo)).map(normalizeCurated);
    } catch (e) {
      lastErr = e;
    }
  }
  throw lastErr || new Error("数据后端不可用");
}

// ---------------------------------------------------------------------------
// ② 兜底来源：GitHub Search API 的话题仓库
// ---------------------------------------------------------------------------
function normalizeRepo(repo) {
  const full = repo.full_name;
  const k = KNOWN[full] || {};
  return {
    id: full,
    name: k.name || repo.name || full,
    desc: k.desc || repo.description || "",
    stars: repo.stargazers_count ?? 0,
    author: (repo.owner && repo.owner.login) || full.split("/")[0],
    logo: "",
    avatar: (repo.owner && repo.owner.avatar_url) || "",
    license: (repo.license && repo.license.spdx_id) || "",
    updated: repo.updated_at || "",
    url: repo.html_url || `https://github.com/${full}`,
    official: ((repo.owner && repo.owner.login) || full.split("/")[0]) === "qier222",
    category: k.category || "其他"
  };
}

async function fetchTopic() {
  const url = `${GITHUB}/search/repositories?q=topic:${TOPIC}&sort=stars&order=desc&per_page=100`;
  const r = await fetch(url, {
    signal: AbortSignal.timeout(TIMEOUT),
    headers: { Accept: "application/vnd.github+json", "User-Agent": "yesplaymusic-plugin" }
  });
  if (!r.ok) throw new Error(`GitHub API ${r.status}`);
  const data = await r.json();
  return (data.items || []).filter((t) => !EXCLUDE.has(t.full_name)).map(normalizeRepo);
}

// 策展清单优先（名字/简介/官方标记/logo），实时数据补充星标、许可、更新时间
function mergeList(curated, topic) {
  const map = new Map();
  for (const c of curated) map.set(c.id, c);
  for (const t of topic) {
    const cur = map.get(t.id);
    if (cur) {
      if (!cur.logo && !cur.avatar) cur.avatar = t.avatar;
      cur.stars = t.stars;
      cur.license = cur.license || t.license;
      cur.updated = t.updated || cur.updated;
    } else {
      map.set(t.id, t);
    }
  }
  return [...map.values()];
}

// ---------------------------------------------------------------------------
// logo 兜底：后端/API 都没给出 logo 时（典型是 Pages 与仓库数据都不可达，
// 只剩 GitHub Search API），本地探测一次 icon，避免整页全是作者头像。
// 不会覆盖后端已经解析好的 logo。
// ---------------------------------------------------------------------------
const ICON_FILES = ["icon.png", "icon.jpg"];
const probeCache = new Map();

async function probeIcon(repo) {
  if (probeCache.has(repo)) return probeCache.get(repo);
  let logo = "";
  for (const file of ICON_FILES) {
    const url = `https://raw.githubusercontent.com/${repo}/HEAD/${file}`;
    try {
      const r = await fetch(url, { signal: AbortSignal.timeout(TIMEOUT) });
      if (r.ok) {
        logo = url;
        break;
      }
    } catch {
      // 该候选不存在：试下一个
    }
  }
  probeCache.set(repo, logo);
  return logo;
}

async function fillMissingLogos(list) {
  const missing = list.filter((p) => !p.logo && p.id);
  // 控制耗时与请求量：只给前 40 个补
  await Promise.all(
    missing.slice(0, 40).map(async (p) => {
      p.logo = await probeIcon(p.id);
    })
  );
}

async function getPlugins() {
  const cached = host.storage.get(cacheKey);
  if (cached && Date.now() - (cached.fetchedAt || 0) < CACHE_TTL) return cached.list;

  // ① 先取 GitHub Pages 数据后端，② 再取 GitHub Search API，合并（策展优先）
  let curated = [];
  let topic = [];
  let anyOk = false;
  try {
    curated = await fetchCurated();
    anyOk = true;
  } catch {
    // 数据后端不可用：忽略，走②
  }
  try {
    topic = await fetchTopic();
    anyOk = true;
  } catch {
    // GitHub API 不可用：忽略，走③
  }

  if (anyOk) {
    const list = mergeList(curated, topic);
    if (list.length) {
      await fillMissingLogos(list);
      try {
        host.storage.set(cacheKey, { fetchedAt: Date.now(), list });
      } catch {
        // 缓存失败不影响本次展示
      }
      return list;
    }
  }

  // ③ 网络源都失败或结果为空：回落到上次成功拉取的缓存，哪怕已过期
  if (cached && cached.list) return cached.list;
  return [];
}

// ---------------------------------------------------------------------------
// 展示层：把仓库映射成 Track 行，让右键菜单（trackMenu）可用
// ---------------------------------------------------------------------------
function toTrack(p) {
  const image = p.logo || p.avatar;
  return {
    id: p.id,
    name: p.name,
    imageUrl: image || undefined,
    artists: image
      ? [{ id: p.author, name: p.author, imageUrl: image }]
      : [{ id: p.author, name: p.author }],
    album: image
      ? { id: `album-${p.id}`, name: p.id.split("/")[1] || p.name, imageUrl: image }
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
    `分类：${p.category || "其他"}`,
    `星标：${p.stars}`,
    `喜欢：${p.likes || 0} 👍 · 评论：${p.commentCount || 0} 条`,
    `许可：${p.license || "未知"}`,
    `最近更新：${formatDate(p.updated)}`,
    `作者：${p.author}`,
    "",
    "安装方法：YesPlayMusic → 设置 → 插件 → 安装插件，粘贴上面的安装链接。"
  ];
  return lines.join("\n");
}

// ---------------------------------------------------------------------------
// 原生评论区：导出 comments / postComment / likeComment 后，
// 应用会在 Now Playing 顶部出现「评论」标签（NpTab.comments），
// 评论走平台原生 UI（热门/最新、乐观点赞、输入层）。
// 这里把 YesPlayMusic 的 Comment 结构与后端的评论结构互转。
// ---------------------------------------------------------------------------
function toComment(c) {
  return {
    id: c.id,
    text: c.text,
    user: { id: "anon", name: c.author || "匿名用户" },
    time: c.createdAt,
    likes: c.likes || 0,
    liked: !!c.liked
  };
}

async function fetchComments(pluginId) {
  const r = await fetch(
    `${COMMENTS_API}/api/comments?plugin_id=${encodeURIComponent(pluginId)}`,
    { signal: AbortSignal.timeout(TIMEOUT) }
  );
  if (!r.ok) throw new Error(`评论后端 ${r.status}`);
  const d = await r.json();
  return Array.isArray(d.comments) ? d.comments : [];
}

// 社交统计：一次性拉 /api/data，按插件聚合「喜欢数」（该插件所有评论的点赞之和）
// 与评论条数。用于歌单副标题、歌单详情与右键详情；带缓存，失败不影响展示。
let socialStats = null;
let socialStatsAt = 0;
async function fetchSocialStats() {
  const now = Date.now();
  if (socialStats && now - socialStatsAt < CACHE_TTL) return socialStats;
  try {
    const r = await fetch(`${COMMENTS_API}/api/data`, { signal: AbortSignal.timeout(TIMEOUT) });
    if (!r.ok) throw new Error(`社交数据 ${r.status}`);
    const d = await r.json();
    const byPlugin = d.plugins || {};
    const map = new Map();
    for (const pid of Object.keys(byPlugin)) {
      const arr = Array.isArray(byPlugin[pid]) ? byPlugin[pid] : [];
      map.set(pid, {
        likes: arr.reduce((s, c) => s + (c.likes || 0), 0),
        comments: arr.length
      });
    }
    socialStats = map;
    socialStatsAt = now;
    return map;
  } catch {
    return socialStats || new Map();
  }
}

const COMMENT_PAGE = 20;

// sort: 'hot' | 'new'；offset = 已加载条数；more 决定是否还有下一页
export async function comments({ id, sort, offset = 0 }) {
  try {
    const all = await fetchComments(id);
    all.sort((a, b) => {
      if (sort === "hot") return (b.likes || 0) - (a.likes || 0) || b.createdAt - a.createdAt;
      return b.createdAt - a.createdAt;
    });
    const from = Number(offset) || 0;
    const slice = all.slice(from, from + COMMENT_PAGE);
    return { comments: slice.map(toComment), total: all.length, more: from + COMMENT_PAGE < all.length };
  } catch {
    return { comments: [], total: 0, more: false };
  }
}

export async function postComment({ id, text }) {
  try {
    const r = await fetch(`${COMMENTS_API}/api/comments`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ pluginId: id, text: String(text || "").trim(), author: "" }),
      signal: AbortSignal.timeout(TIMEOUT)
    });
    const j = await r.json();
    if (!r.ok || !j.comment) return null;
    return toComment(j.comment);
  } catch {
    return null;
  }
}

// on=true 赞，false 取消（应用内部做乐观更新，这里失败会让它回滚）
export async function likeComment({ commentId, on }) {
  try {
    const r = await fetch(`${COMMENTS_API}/api/comment-like`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ commentId, on: !!on }),
      signal: AbortSignal.timeout(TIMEOUT)
    });
    const j = await r.json();
    return { ok: r.ok, likes: j.likes ?? 0, liked: !!j.liked };
  } catch {
    return { ok: false, likes: 0, liked: false };
  }
}

// ---------------------------------------------------------------------------
// 导出的操作
// ---------------------------------------------------------------------------
// 插件 → 歌单卡片（歌单形式）
function toPluginPlaylist(p, likes = 0) {
  const cat = p.category && p.category !== "其他" ? `【${p.category}】 ` : "";
  return {
    id: p.id,
    name: p.name,
    subtitle: `${cat}${p.author} · ★${p.stars} · 👍${likes}`,
    imageUrl: p.logo || p.avatar,
    description: p.desc || "",
    trackCount: 1
  };
}

// 作者 → 艺人卡片（艺人形式），点开查看该作者的全部插件
function toArtistCard(author) {
  return {
    id: author,
    name: author,
    // GitHub 作者头像：github.com/<user>.png 会 302 到 avatars.githubusercontent.com，
    // 两个主机都在插件网络白名单里，沙箱可正常加载。
    imageUrl: `https://github.com/${encodeURIComponent(author)}.png`
  };
}

export async function home() {
  const list = await getPlugins();
  const stats = await fetchSocialStats();
  const byStars = list.slice().sort((a, b) => b.stars - a.stars);
  const sections = [];

  // ① 插件 —— 按分类分组（歌单形式）
  const cats = CATEGORY_ORDER.filter((c) => byStars.some((p) => p.category === c));
  const rest = byStars.filter((p) => !cats.includes(p.category));
  if (rest.length) cats.push("其他");
  for (const cat of cats) {
    const items = cat === "其他" ? rest : byStars.filter((p) => p.category === cat);
    if (!items.length) continue;
    sections.push({
      title: cat,
      subtitle: `${items.length} 个插件 · 点击歌单查看插件详情`,
      style: "shelf",
      playlists: items.map((p) => toPluginPlaylist(p, (stats.get(p.id) || {}).likes || 0))
    });
  }

  // ② 作者 —— 艺人形式（显示作者有什么插件）
  const byAuthor = new Map();
  for (const p of byStars) {
    if (!byAuthor.has(p.author)) byAuthor.set(p.author, []);
    byAuthor.get(p.author).push(p);
  }
  const artists = [...byAuthor.entries()]
    .map(([author, plugins]) => toArtistCard(author, plugins))
    .sort((a, b) => (byAuthor.get(b.id)?.length || 0) - (byAuthor.get(a.id)?.length || 0));
  if (artists.length) {
    sections.push({
      title: "作者",
      subtitle: "艺人形式 · 点击作者查看他/她的全部插件",
      style: "shelf",
      artists
    });
  }
  return { sections };
}

// 打开插件歌单 = 插件详情：歌单内放该插件的资料行（作者/星标/许可/更新时间/仓库/喜欢）
export async function playlist({ id }) {
  const pid = typeof id === "string" ? id : (id && id.id) || "";
  const list = await getPlugins();
  const p = list.find((x) => x.id === pid);
  if (!p) return { id: pid, name: "未知插件", tracks: [] };
  const stats = await fetchSocialStats();
  const likes = (stats.get(pid) || {}).likes || 0;
  return {
    id: p.id,
    name: p.name,
    description: p.desc || "",
    owner: p.author,
    imageUrl: p.logo || p.avatar,
    subtitle: `${p.author} · ★${p.stars} · 👍${likes}`,
    trackCount: 7,
    tracks: [
      infoTrack(p, "category", "分类", p.category || "其他"),
      infoTrack(p, "author", "作者", p.author),
      infoTrack(p, "stars", "星标", `${p.stars}`),
      infoTrack(p, "likes", "喜欢数", `${likes} 👍（该插件评论的点赞总数）`),
      infoTrack(p, "license", "许可", p.license || "未知"),
      infoTrack(p, "updated", "最近更新", formatDate(p.updated)),
      infoTrack(p, "repo", "GitHub 仓库", p.id, p.url)
    ]
  };
}

// 打开作者（艺人）= 该作者的全部插件
export async function artist({ id }) {
  const aid = typeof id === "string" ? id : (id && id.id) || "";
  const list = await getPlugins();
  const stats = await fetchSocialStats();
  const own = list.filter((p) => p.author === aid).sort((a, b) => b.stars - a.stars);
  const card = toArtistCard(aid, own);
  return {
    ...card,
    tracks: own.map(toTrack),
    albums: own.length
      ? [toPluginPlaylist(own[0], (stats.get(own[0].id) || {}).likes || 0)]
      : [],
    related: []
  };
}

// 歌单内的「歌曲」= 插件的资料行（不可播放，右键可用）
function infoTrack(p, key, label, value, url) {
  return {
    id: `${p.id}|${key}`,
    name: label,
    artists: [{ id: p.id, name: String(value || "—") }],
    album: { id: `${p.id}|${key}`, name: String(value || "—") },
    url,
    unavailable: true
  };
}

export const searchKinds = ["tracks", "playlists", "artists"];

export async function search({ query, kind, offset = 0 }) {
  const list = await getPlugins();
  const stats = await fetchSocialStats();
  const q = (query || "").trim().toLowerCase();
  const filtered = list.filter(
    (p) =>
      !q ||
      p.name.toLowerCase().includes(q) ||
      p.desc.toLowerCase().includes(q) ||
      p.id.toLowerCase().includes(q) ||
      p.author.toLowerCase().includes(q) ||
      (p.category || "").toLowerCase().includes(q)
  );
  const from = Number(offset) || 0;
  const out = {};
  if (!kind || kind === "tracks") {
    out.tracks = filtered.slice(from, from + PAGE_SIZE).map(toTrack);
    out.more = from + PAGE_SIZE < filtered.length;
  } else if (kind === "playlists") {
    const playlists = filtered
      .slice()
      .sort((a, b) => b.stars - a.stars)
      .map((p) => toPluginPlaylist(p, (stats.get(p.id) || {}).likes || 0));
    out.playlists = playlists.slice(from, from + PAGE_SIZE);
    out.more = from + PAGE_SIZE < playlists.length;
  } else if (kind === "artists") {
    const byAuthor = new Map();
    for (const p of filtered) {
      if (!byAuthor.has(p.author)) byAuthor.set(p.author, []);
      byAuthor.get(p.author).push(p);
    }
    const artists = [...byAuthor.entries()]
      .map(([author, ps]) => toArtistCard(author, ps))
      .sort((a, b) => (byAuthor.get(b.id)?.length || 0) - (byAuthor.get(a.id)?.length || 0));
    out.artists = artists.slice(from, from + PAGE_SIZE);
    out.more = from + PAGE_SIZE < artists.length;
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
      { id: "detail", title: "查看详情" },
      { id: "comments", title: "💬 查看评论" }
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
    updated: "",
    category: "其他"
  };
  // 从缓存/实时数据里补全星标、许可、更新时间（track 里不带这些）
  const list = await getPlugins();
  const full = list.find((x) => x.id === p.id);
  if (full) {
    p.desc = full.desc;
    p.stars = full.stars;
    p.license = full.license;
    p.updated = full.updated;
    p.category = full.category || "其他";
  }
  // 补全喜欢数 / 评论数（来自评论后端的 /api/data）
  const stats = await fetchSocialStats();
  const stat = stats.get(p.id) || {};
  p.likes = stat.likes || 0;
  p.commentCount = stat.comments || 0;

  if (id === "comments") {
    try {
      const all = await fetchComments(p.id);
      const top = all.slice(0, 15);
      const msg = top.length
        ? `共 ${all.length} 条评论\n\n` +
          top
            .map((c, i) => `${i + 1}. ${c.author || "匿名用户"}（${c.likes || 0} 👍）\n${c.text}`)
            .join("\n\n")
        : "还没有评论。可以在汇总网页上给这个插件留言。";
      await host.ui.dialog({ title: `${p.name} 的评论`, message: msg, confirmText: "知道了" });
      return {};
    } catch (e) {
      return { toast: `获取评论失败：${e.message || "网络错误"}` };
    }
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
