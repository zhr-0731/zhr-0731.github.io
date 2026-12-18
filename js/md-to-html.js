#!/usr/bin/env node
/**
 * post-md/postN.md  →  post/postN.html
 *
 * 用法:
 *   node scripts/md-to-html.js post-md/post99.md [post-md/post100.md ...]
 *
 * 支持:
 *  - 标准 Markdown
 *  - 幕布(Mubu)导出格式（- ## 章节 / - ### 小节 / - 内容）
 *  - 行内 $...$ 与块级 $$...$$ 的 LaTeX 公式（KaTeX 服务端渲染）
 *  - 表格内的公式（自动把公式中的 | 转成 \vert，避免列被切分）
 *  - 顶层 # 标题 → 文章标题（并从正文移除）
 *  - 顶层 ![]() 图片 → 封面图（并从正文移除）
 *  - frontmatter（全部可选）：title / date / category / tags / excerpt / cover
 *
 * 依赖:
 *   gray-matter  markdown-it  katex
 *
 * 生成的 HTML 引用:
 *   ../css/katex.min.css        （由 download-deps.yml 下载）
 *   ../css/post/universal.css   （项目自带）
 *   ../js/post/music.js         （项目自带）
 *   ../js/search.js             （项目自带）
 *
 * KaTeX 字体路径由 css/katex.min.css 内部 url(../fonts/...) 自行解析，
 * 本脚本不需要关心。
 */

'use strict';

const fs   = require('fs');
const path = require('path');
const matter     = require('gray-matter');
const MarkdownIt = require('markdown-it');
const katex      = require('katex');

/* ================================================================
 * 常量
 * ================================================================ */

const ROOT     = process.cwd();
const POST_DIR = path.join(ROOT, 'post');

const DEFAULT_COVER =
  'https://images.unsplash.com/photo-1598960087461-556c5a1f864a?crop=entropy&cs=tinysrgb&fit=max&fm=jpg&q=80&w=1200';

/* ================================================================
 * Markdown 渲染器
 * ================================================================ */

const md = new MarkdownIt({
  html: true,
  linkify: true,
  typographer: true,
  highlight(str, lang) {
    return `<pre class="hljs"><code class="language-${lang || 'text'}">${escapeHtml(str)}</code></pre>`;
  },
});

/* ================================================================
 * 工具函数
 * ================================================================ */

function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, c => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  }[c]));
}

function toChineseDate(iso) {
  const d = new Date(iso);
  if (isNaN(d)) return iso;
  return `${d.getFullYear()}年${d.getMonth() + 1}月${d.getDate()}日`;
}

function firstParagraphExcerpt(html) {
  const m = html.match(/<p>([\s\S]*?)<\/p>/);
  if (!m) return '';
  return m[1].replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim().slice(0, 120);
}

/* ================================================================
 * 1) 幕布格式预处理
 * ================================================================ */

function preprocess(text) {
  const lines = text.split('\n');
  const out = [];

  for (let line of lines) {
    // 幕布导出会把 > < & 转义，还原
    line = line
      .replace(/&gt;/g, '>')
      .replace(/&lt;/g, '<')
      .replace(/&amp;/g, '&');

    // 表格行（可能带缩进）：去掉缩进 + 保护公式中的 |
    if (/^\s*\|/.test(line)) {
      line = line.replace(/\$([^$\n]+?)\$/g, (_, tex) => {
        return '$' + tex.replace(/\|/g, '\\vert ') + '$';
      });
      // 去掉行首缩进，避免被 markdown-it 当作代码块
      line = line.replace(/^\s+/, '');
    }

    // 幕布标题：- ## xxx / - ### xxx / - #### xxx
    const hm = line.match(/^\s*-\s+(#{2,4})\s+(.+)$/);
    if (hm) {
      out.push('');
      out.push(`${hm[1]} ${hm[2]}`);
      out.push('');
      continue;
    }

    // 幕布内容项：- xxx（去掉多余缩进）
    const cm = line.match(/^\s*-\s+(.+)$/);
    if (cm) {
      out.push(`- ${cm[1]}`);
      continue;
    }

    out.push(line);
  }

  return out.join('\n');
}

/* ================================================================
 * 2) 数学公式提取 / 恢复
 *    （先占位，交给 markdown-it，再恢复成 KaTeX HTML）
 * ================================================================ */

function extractMath(text) {
  const blocks = [];

  // 块级 $$...$$
  text = text.replace(/\$\$([\s\S]+?)\$\$/g, (_, tex) => {
    const i = blocks.length;
    blocks.push({ tex: tex.trim(), display: true });
    return `@@MATH@@${i}@@`;
  });

  // 行内 $...$（不跨行、不匹配 $$）
  text = text.replace(/(?<!\$)\$([^$\n]+?)\$(?!\$)/g, (_, tex) => {
    const i = blocks.length;
    blocks.push({ tex: tex.trim(), display: false });
    return `@@MATH@@${i}@@`;
  });

  return { text, blocks };
}

function restoreMath(html, blocks) {
  return html.replace(/@@MATH@@(\d+)@@/g, (_, i) => {
    const { tex, display } = blocks[+i];
    try {
      return katex.renderToString(tex, {
        displayMode: display,
        throwOnError: false,
        strict: 'ignore',
      });
    } catch (e) {
      console.warn(`KaTeX 渲染失败: ${tex}\n  → ${e.message}`);
      return `<code>${escapeHtml(tex)}</code>`;
    }
  });
}

/* ================================================================
 * 3) 从正文抽取封面图（第一个独占一行的 ![]()）
 * ================================================================ */

function extractCover(body) {
  const m = body.match(/^[ \t]*!\[[^\]]*\]\([^)]+\)[ \t]*$/m);
  if (m) {
    const url = m[0].match(/\(([^)]+)\)/)[1];
    return { cover: url, body: body.replace(m[0], '') };
  }
  return { cover: null, body };
}

/* ================================================================
 * 4) HTML 模板
 * ================================================================ */

function renderTemplate({ title, dateCN, dateISO, tags, excerpt, cover, content }) {
  const tagHtml = tags
    .map(t => `<a class="article-tag" href="#">${escapeHtml(t)}</a>`)
    .join('\n                    ');

  return `<!DOCTYPE html>
<html lang="zh-CN">
<head>
    <!-- 网页图标 -->
    <link rel="icon" href="https://s41.ax1x.com/2025/12/07/pZnSiid.png" type="image/png">
    <link rel="shortcut icon" href="https://s41.ax1x.com/2025/12/07/pZnSiid.png" type="image/png">
    <link rel="apple-touch-icon" href="https://s41.ax1x.com/2025/12/07/pZnSiid.png">

    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>${escapeHtml(title)} - zhr的博客</title>
    <meta name="description" content="${escapeHtml(excerpt)}">

    <link rel="stylesheet" href="../css/katex.min.css">
    <link rel="stylesheet" href="../css/post/universal.css">
</head>
<body>
    <!-- 头部导航 -->
    <header>
        <div class="container">
            <div class="header-inner">
                <div class="logo">
                    <img src="https://avatars.githubusercontent.com/u/11725315?v=4" alt="zhr">
                    <span class="logo-text">zhr的博客</span>
                </div>

                <nav>
                    <ul>
                        <!-- 导航栏中的音乐播放器 -->
                        <li class="nav-music-player">
                            <div class="music-controls-compact">
                                <button class="play-pause-btn-compact playing" id="playPauseBtnCompact">
                                    <span class="play-icon">▶</span>
                                    <span class="pause-icon">❚❚</span>
                                </button>

                                <div class="music-album-compact">
                                    <img src="https://s41.ax1x.com/2026/01/10/pZ0cJLq.jpg" alt="专辑封面" class="album-image-compact">
                                </div>

                                <div class="music-title-compact" id="musicTitleCompact">金鹰955</div>
                            </div>
                        </li>

                        <li><a href="https://zhr-0731.github.io/index.html">文章|Article</a></li>
                        <li><a href="https://zhr-0731.github.io/about.html">关于|About</a></li>
                        <li><a href="https://zhr-0731.github.io/rss.html">订阅|RSS</a></li>
                    </ul>
                </nav>

                <div class="header-search">
                    <input type="text" id="searchQuery" placeholder="搜索文章..." autocomplete="off">
                    <button id="searchSubmitBtn">🔍</button>
                </div>
            </div>
        </div>
    </header>

    <!-- 文章内容 -->
    <main class="container">
        <article class="article">
            <header class="article-header">
                <div class="article-meta">
                    作者：<a href="https://github.com/zhr-0731" target="_blank">zhr</a>
                    分类：
                    ${tagHtml}
                    —
                    <time datetime="${dateISO}">${dateCN}</time>
                </div>

                <h1 class="article-title">${escapeHtml(title)}</h1>

                <p class="article-excerpt">${escapeHtml(excerpt)}</p>

                <figure class="article-image">
                    <img src="${cover}" alt="${escapeHtml(title)}">
                </figure>
            </header>

            <!-- 文章正文 -->
            <div class="article-content">
${content}
            </div>
        </article>

        <!-- 导航按钮 -->
        <div class="navigation">
            <a class="navigation-item navigation-previous" href="https://zhr-0731.github.io/index.html">
                <span class="navigation-label">返回首页</span>
                <h4 class="navigation-title">浏览更多文章</h4>
            </a>
        </div>

        <!-- 评论区域 -->
        <section class="comments-section">
            <h3 class="comments-title">评论与讨论</h3>
            <div class="giscus-container">
                <!-- Giscus 评论系统 -->
                <script src="https://giscus.app/client.js"
        data-repo="zhr-0731/zhr-0731.github.io"
        data-repo-id="R_kgDOQhEetg"
        data-category="Announcements"
        data-category-id="DIC_kwDOQhEets4CzTCY"
        data-mapping="pathname"
        data-strict="0"
        data-reactions-enabled="1"
        data-emit-metadata="0"
        data-input-position="bottom"
        data-theme="preferred_color_scheme"
        data-lang="zh-CN"
        crossorigin="anonymous"
        async>
</script>
            </div>
        </section>
    </main>

    <!-- 页脚 -->
    <footer>
        <div class="container">
            <div class="footer-inner">
                <nav class="footer-nav">
                    <ul>
                        <li><a href="https://github.com/zhr-0731" target="_blank">GitHub</a></li>
                    </ul>
                </nav>

                <div class="powered-by">
                    基于 GitHub Pages
                </div>
            </div>
        </div>

        <!-- 许可证信息 -->
        <div class="footer-license container" xmlns:cc="http://creativecommons.org/ns#" xmlns:dct="http://purl.org/dc/terms/">
            <p class="license-line">
                <a property="dct:title" rel="cc:attributionURL" href="https://zhr-0731.github.io" target="_blank" rel="noopener noreferrer">zhr的博客</a>
                © 2026 by
                <a rel="cc:attributionURL dct:creator" property="cc:attributionName" href="https://zhr-0731.github.io" target="_blank" rel="noopener noreferrer">zhr-0731</a>
                is licensed under
                <a rel="license" class="license-link"
                   href="https://creativecommons.org/licenses/by-nc/4.0/"
                   target="_blank" rel="noopener noreferrer"
                   title="Creative Commons Attribution-NonCommercial 4.0 International">CC BY-NC 4.0</a><a class="license-icons"
                   href="https://creativecommons.org/licenses/by-nc/4.0/"
                   target="_blank" rel="noopener noreferrer"
                   aria-label="Creative Commons BY-NC 4.0"><img src="https://mirrors.creativecommons.org/presskit/icons/cc.svg" alt="CC"><img src="https://mirrors.creativecommons.org/presskit/icons/by.svg" alt="BY"><img src="https://mirrors.creativecommons.org/presskit/icons/nc.svg" alt="NC"></a>
            </p>
            <p class="license-note">作者依法保留保护作品完整权，被许可人不得以歪曲、篡改或其他方式改变作者原意。</p>
            <p class="license-note">本许可不适用于本博客中引用的第三方图片、视频等素材。</p>
        </div>
    </footer>

    <!-- 音频元素 -->
    <audio id="backgroundMusic" loop autoplay>
        <source src="https://rscdn.ajmide.com/r_1700/nglive_1700.m3u8" type="application/vnd.apple.mpegurl">
        您的浏览器不支持音频播放
    </audio>

    <script src="../js/post/music.js"></script>
    <script src="../js/search.js"></script>
</body>
</html>
`;
}

/* ================================================================
 * 5) 单个文件转换
 * ================================================================ */

function convertOne(relPath) {
  // 路径归一化：统一用 / 分隔
  relPath = relPath.replace(/\\/g, '/').trim();
  if (!relPath) return false;

  const src  = path.join(ROOT, relPath);
  const base = path.basename(relPath, '.md');

  // 只处理 post + 数字
  if (!/^post\d+$/.test(base)) {
    console.log(`· 跳过（非 postN.md）: ${relPath}`);
    return false;
  }
  if (!fs.existsSync(src)) {
    console.warn(`· 不存在: ${relPath}`);
    return false;
  }

  const raw = fs.readFileSync(src, 'utf8');
  const { data: fm, content: rawBody } = matter(raw);

  let body = rawBody;

  // ---- title ----
  let title = fm.title;
  if (!title) {
    const h1 = body.match(/^#\s+(.+)$/m);
    if (h1) {
      title = h1[1].trim();
      body = body.replace(/^#\s+.+$/m, '');
    }
  }
  if (!title) title = base;

  // ---- cover ----
  let cover = fm.cover;
  if (!cover) {
    const r = extractCover(body);
    if (r.cover) {
      cover = r.cover;
      body = r.body;
    }
  }
  if (!cover) cover = DEFAULT_COVER;

  // ---- 幕布预处理 + 公式提取 ----
  const pre = preprocess(body);
  const { text: mdNoMath, blocks } = extractMath(pre);

  // ---- 渲染 ----
  const contentHTML = restoreMath(md.render(mdNoMath), blocks);

  // ---- 元数据 ----
  let dateISO;
  if (fm.date instanceof Date) {
    dateISO = fm.date.toISOString().slice(0, 10);
  } else if (typeof fm.date === 'string' && fm.date) {
    dateISO = fm.date;
  } else {
    dateISO = new Date().toISOString().slice(0, 10);
  }
  const dateCN = toChineseDate(dateISO);

  const tags = Array.isArray(fm.tags) && fm.tags.length
    ? fm.tags
    : (fm.category ? [fm.category] : ['技术']);

  const excerpt = fm.excerpt || firstParagraphExcerpt(contentHTML) || title;

  // ---- 写出 ----
  const html = renderTemplate({
    title,
    dateCN,
    dateISO,
    tags,
    excerpt,
    cover,
    content: contentHTML,
  });

  fs.mkdirSync(POST_DIR, { recursive: true });
  const outPath = path.join(POST_DIR, base + '.html');
  fs.writeFileSync(outPath, html, 'utf8');

  // ---- 删除源 md ----
  fs.unlinkSync(src);

  console.log(`✓ ${relPath} → post/${base}.html`);
  return true;
}

/* ================================================================
 * 6) 入口
 * ================================================================ */

function main() {
  const files = process.argv.slice(2);

  if (!files.length) {
    console.log('没有需要转换的文件。');
    process.exit(0);
  }

  let ok = 0, fail = 0;
  for (const f of files) {
    try {
      if (convertOne(f)) ok++;
    } catch (e) {
      fail++;
      console.error(`✗ 转换失败: ${f}`);
      console.error(e && e.stack ? e.stack : e);
    }
  }

  console.log(`完成：成功 ${ok} 个${fail ? `，失败 ${fail} 个` : ''}。`);

  if (fail > 0) process.exit(1);
}

main();