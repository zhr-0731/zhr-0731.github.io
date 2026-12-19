#!/usr/bin/env node
/**
 * post-md/postN.md  →  post/postN.html
 *
 * 用法:
 *   node scripts/md-to-html.js post-md/post99.md [post-md/post100.md ...]
 *
 * 支持:
 *  - 标准 Markdown / 幕布(Mubu)导出格式
 *  - 行内 $...$ 与块级 $$...$$（KaTeX）
 *  - 表格内公式 | 自动转 \vert
 *  - 顶层 # 标题 / 顶层 ![]() 封面图自动提取
 *  - frontmatter：title / date / author / authorUrl / category / tags / excerpt / cover
 *  - 自动识别上一篇（postN → post(N-1) 向前回溯，回退 post.html）
 *  - 生成 postN.html 后，同步更新上一篇的“下一篇”导航指向 postN.html
 *  - 分类/标签包含“哀悼、悼念、缅怀、追思…”时禁用并移除背景音乐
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

const NO_MUSIC_KEYWORDS = [
  '哀悼', '悼念', '缅怀', '追思', '追悼', '沉痛', '悼',
];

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

function firstParagraphExcerpt(mdText) {
  const blocks = mdText.split(/\n\s*\n/);
  for (const b of blocks) {
    let t = b.trim();
    if (!t) continue;
    if (/^#{1,6}\s/.test(t)) continue;
    if (/^!\[/.test(t)) continue;
    if (/^\|/.test(t)) continue;
    if (/^[-*+]\s/.test(t)) continue;
    if (/^\d+\.\s/.test(t)) continue;
    if (/^```/.test(t)) continue;
    t = t
      .replace(/@@MATH@@\d+@@/g, ' ')
      .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
      .replace(/<[^>]+>/g, '')
      .replace(/[*_`#>~]/g, '')
      .replace(/\s+/g, ' ')
      .trim();
    if (t.length >= 5) return t.slice(0, 120);
  }
  return '';
}

/* ================================================================
 * 1) 幕布格式预处理
 * ================================================================ */

function preprocess(text) {
  const lines = text.split('\n');
  const out = [];

  for (let line of lines) {
    line = line
      .replace(/&gt;/g, '>')
      .replace(/&lt;/g, '<')
      .replace(/&amp;/g, '&');

    if (/^\s*\|/.test(line)) {
      line = line.replace(/\$([^$\n]+?)\$/g, (_, tex) => {
        return '$' + tex.replace(/\|/g, '\\vert ') + '$';
      });
      line = line.replace(/^\s+/, '');
    }

    const hm = line.match(/^\s*-\s+(#{2,4})\s+(.+)$/);
    if (hm) {
      out.push('');
      out.push(`${hm[1]} ${hm[2]}`);
      out.push('');
      continue;
    }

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
 * ================================================================ */

function extractMath(text) {
  const blocks = [];

  text = text.replace(/\$\$([\s\S]+?)\$\$/g, (_, tex) => {
    const i = blocks.length;
    blocks.push({ tex: tex.trim(), display: true });
    return `@@MATH@@${i}@@`;
  });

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
 * 3) 从正文抽取封面图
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
 * 4) 找上一篇
 * ================================================================ */

function findPrevPost(num) {
  const readTitle = (filePath) => {
    try {
      const html = fs.readFileSync(filePath, 'utf8');
      const m = html.match(/<h1 class="article-title">([\s\S]*?)<\/h1>/);
      return m ? m[1].trim() : null;
    } catch {
      return null;
    }
  };

  if (num !== null && num > 1) {
    for (let m = num - 1; m >= 1; m--) {
      const cand = path.join(POST_DIR, `post${m}.html`);
      if (fs.existsSync(cand)) {
        const title = readTitle(cand);
        if (title) return { link: `post${m}.html`, title };
      }
    }
  }

  const first = path.join(POST_DIR, 'post.html');
  if (fs.existsSync(first)) {
    const title = readTitle(first);
    if (title) return { link: 'post.html', title };
  }

  return null;
}

/* ================================================================
 * 5) 同步更新上一篇的「下一篇」
 * ================================================================ */

function updatePrevPostNextLink(prevFilePath, newLink, newTitle) {
  if (!fs.existsSync(prevFilePath)) return;

  let html = fs.readFileSync(prevFilePath, 'utf8');

  const nextHtml = `            <a class="navigation-item navigation-next" href="${escapeHtml(newLink)}">
                <span class="navigation-label">下一篇</span>
                <h4 class="navigation-title">${escapeHtml(newTitle)}</h4>
            </a>`;

  const navRe = /(<div class="navigation">)([\s\S]*?)(<\/div>)/;
  const m = html.match(navRe);
  if (!m) {
    console.warn(`· 未找到导航区域，跳过更新下一篇: ${prevFilePath}`);
    return;
  }

  let inner = m[2];
  const nextRe = /<a\b[^>]*class="[^"]*navigation-next[^"]*"[^>]*>[\s\S]*?<\/a>/;

  if (nextRe.test(inner)) {
    // 替换已有的 navigation-next（原本的“返回首页”或旧“下一篇”）
    inner = inner.replace(nextRe, nextHtml);
  } else {
    // 原本没有 navigation-next，追加到 </div> 前
    inner = inner.replace(/\s*$/, `\n${nextHtml}\n        `);
  }

  html = html.replace(navRe, `$1${inner}$3`);
  fs.writeFileSync(prevFilePath, html, 'utf8');

  console.log(`↻ 已更新 ${path.basename(prevFilePath)} 的下一篇 → ${newLink}`);
}

/* ================================================================
 * 6) HTML 模板
 * ================================================================ */

function renderTemplate({
  title,
  dateCN,
  dateISO,
  tags,
  excerpt,
  cover,
  content,
  author,
  authorUrl,
  prev,
  disableMusic,
}) {
  const tagHtml = tags
    .map(t => `<a class="article-tag" href="#">${escapeHtml(t)}</a>`)
    .join('\n                    ');

  const authorHtml = authorUrl
    ? `<a href="${escapeHtml(authorUrl)}" target="_blank">${escapeHtml(author)}</a>`
    : escapeHtml(author);

  const navigationHtml = prev
    ? `            <a class="navigation-item navigation-previous" href="${escapeHtml(prev.link)}">
                <span class="navigation-label">上一篇</span>
                <h4 class="navigation-title">${prev.title}</h4>
            </a>
            <a class="navigation-item navigation-next" href="https://zhr-0731.github.io/index.html">
                <span class="navigation-label">返回首页</span>
                <h4 class="navigation-title">浏览更多文章</h4>
            </a>`
    : `            <a class="navigation-item navigation-previous" href="https://zhr-0731.github.io/index.html">
                <span class="navigation-label">返回首页</span>
                <h4 class="navigation-title">浏览更多文章</h4>
            </a>`;

  const musicPlayerNavHtml = disableMusic
    ? ''
    : `                        <!-- 导航栏中的音乐播放器 -->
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

`;

  const musicAudioHtml = disableMusic
    ? ''
    : `    <!-- 音频元素 -->
    <audio id="backgroundMusic" loop autoplay>
        <source src="https://rscdn.ajmide.com/r_1700/nglive_1700.m3u8" type="application/vnd.apple.mpegurl">
        您的浏览器不支持音频播放
    </audio>

    <script src="../js/post/music.js"></script>
`;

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
${musicPlayerNavHtml}                        <li><a href="https://zhr-0731.github.io/index.html">文章|Article</a></li>
                        <li><a href="https://zhr-0731.github.io/about.html">关于|About</a></li>
                        <li><a href="https://zhr-0731.github.io/rss.html">订阅|RSS</a></li>
                    </ul>
                </nav>

                <!-- margin-left:0 覆盖 universal.css 的 margin-left:auto，让 nav 居中 -->
                <div class="header-search" style="margin-left: 0;">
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
                    作者：${authorHtml}
                    分类：
                    ${tagHtml}
                    —
                    <time datetime="${dateISO}">${dateCN}</time>
                </div>

                <h1 class="article-title">${escapeHtml(title)}</h1>

                <p class="article-excerpt">${escapeHtml(excerpt)}</p>

                <figure class="article-image">
                    <img src="${escapeHtml(cover)}" alt="${escapeHtml(title)}">
                </figure>
            </header>

            <!-- 文章正文 -->
            <div class="article-content">
${content}
            </div>
        </article>

        <!-- 导航按钮 -->
        <div class="navigation">
${navigationHtml}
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

${musicAudioHtml}    <script src="../js/search.js"></script>
</body>
</html>
`;
}

/* ================================================================
 * 7) 单个文件转换
 * ================================================================ */

function convertOne(relPath) {
  relPath = relPath.replace(/\\/g, '/').trim();
  if (!relPath) return false;

  const src  = path.join(ROOT, relPath);
  const base = path.basename(relPath, '.md');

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
  const h1 = body.match(/^#\s+(.+)$/m);
  if (h1) {
    if (!title) title = h1[1].trim();
    body = body.replace(/^#\s+.+$/m, '');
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

  // ---- 摘要 ----
  const excerpt = fm.excerpt || firstParagraphExcerpt(mdNoMath) || title;

  // ---- 渲染正文 ----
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
    ? fm.tags.map(String)
    : (fm.category ? [String(fm.category)] : ['技术']);

  const author    = fm.author || 'zhr-0731';
  const authorUrl = fm.authorUrl !== undefined
    ? fm.authorUrl
    : (author === 'zhr-0731' || author === 'zhr' ? 'https://github.com/zhr-0731' : null);

  // ---- 音乐禁用判断 ----
  const checkTexts = [...tags];
  if (fm.category) checkTexts.push(String(fm.category));
  const disableMusic = checkTexts.some(t =>
    NO_MUSIC_KEYWORDS.some(k => t.includes(k))
  );

  // ---- 上一篇 ----
  const numMatch = base.match(/^post(\d+)$/);
  const num = numMatch ? parseInt(numMatch[1], 10) : null;
  const prev = findPrevPost(num);

  // ---- 写出当前文章 ----
  const html = renderTemplate({
    title,
    dateCN,
    dateISO,
    tags,
    excerpt,
    cover,
    content: contentHTML,
    author,
    authorUrl,
    prev,
    disableMusic,
  });

  fs.mkdirSync(POST_DIR, { recursive: true });
  const outPath = path.join(POST_DIR, base + '.html');
  fs.writeFileSync(outPath, html, 'utf8');

  // ---- 同步更新上一篇的「下一篇」 ----
  if (prev) {
    const prevFilePath = path.join(POST_DIR, prev.link);
    updatePrevPostNextLink(prevFilePath, `${base}.html`, title);
  }

  // ---- 删除源 md ----
  fs.unlinkSync(src);

  console.log(
    `✓ ${relPath} → post/${base}.html` +
    (prev ? `  ← 上一篇: ${prev.link}` : '  （无上一篇）') +
    (disableMusic ? '  [已禁用背景音乐]' : '')
  );
  return true;
}

/* ================================================================
 * 8) 入口
 * ================================================================ */

function fileSortKey(f) {
  const m = path.basename(f).match(/^post(\d+)\.md$/);
  return m ? parseInt(m[1], 10) : 999999;
}

function main() {
  const files = process.argv.slice(2);

  if (!files.length) {
    console.log('没有需要转换的文件。');
    process.exit(0);
  }

  // 按 post 编号升序处理，保证多个文件同时发布时链路正确
  files.sort((a, b) => fileSortKey(a) - fileSortKey(b));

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