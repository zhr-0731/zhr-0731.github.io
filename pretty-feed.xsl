<?xml version="1.0" encoding="UTF-8"?>
<xsl:stylesheet version="1.0"
    xmlns:xsl="http://www.w3.org/1999/XSL/Transform"
    xmlns:dc="http://purl.org/dc/elements/1.1/"
    xmlns:content="http://purl.org/rss/1.0/modules/content/"
    xmlns:atom="http://www.w3.org/2005/Atom"
    exclude-result-prefixes="dc content atom">
<xsl:output method="html" version="1.0" encoding="UTF-8" indent="yes"/>
<xsl:template match="/">
<html lang="zh-CN">
<head>
    <meta charset="UTF-8"/>
    <meta name="viewport" content="width=device-width, initial-scale=1.0"/>
    <title><xsl:value-of select="rss/channel/title"/> · 订阅源</title>

    <!-- 设置 Favicon -->
    <xsl:if test="rss/channel/image/url">
        <link rel="icon" href="{rss/channel/image/url}" type="image/png"/>
        <link rel="apple-touch-icon" href="{rss/channel/image/url}"/>
    </xsl:if>

    <style>
        <![CDATA[
        /* ================= 0. 字体注册 (与文章页一致) ================= */
        /* 文章标题：典迹悦动 */
        @font-face {
            font-family: "Monu YueDong";
            src: url("/fonts/MonuYueDong-1.1.ttf") format("truetype");
            font-weight: 100 900;
            font-style: normal;
            font-display: swap;
        }

        /* 正文：思源宋体 */
        @font-face {
            font-family: "Noto Serif SC";
            src: url("/fonts/NotoSerifSC-VF.ttf") format("truetype");
            font-weight: 100 900;
            font-style: normal;
            font-display: swap;
        }

        /* 其他全部文字：HarmonyOS Sans */
        @font-face {
            font-family: "HarmonyOS Sans SC";
            src: url("/fonts/HarmonyOS_Sans_SC_Regular.ttf") format("truetype");
            font-weight: 400;
            font-style: normal;
            font-display: swap;
        }
        @font-face {
            font-family: "HarmonyOS Sans SC";
            src: url("/fonts/HarmonyOS_Sans_SC_Bold.ttf") format("truetype");
            font-weight: 700;
            font-style: normal;
            font-display: swap;
        }

        /* ================= 1. 全局暴力重置 (纯白极简) ================= */
        * {
            margin: 0;
            padding: 0;
            box-sizing: border-box;
            box-shadow: none !important;
            backdrop-filter: none !important;
            -webkit-backdrop-filter: none !important;
            border-radius: 0 !important;
        }

        body {
            font-family: "HarmonyOS Sans SC", "HarmonyOS Sans", -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif;
            color: #1a1a1a;
            background-color: #ffffff !important;
            line-height: 1.6;
            padding: 40px 20px;
        }

        a {
            text-decoration: none;
            color: #0066cc;
            transition: opacity 0.2s;
        }
        a:hover { opacity: 0.7; }
        
        img {
            max-width: 100%;
            height: auto;
            display: block;
        }

        .container {
            max-width: 800px; /* 与文章详情页同宽 */
            margin: 0 auto;
        }

        /* ================= 2. 站点头部 ================= */
        .site-header {
            background: #ffffff;
            padding: 0 0 30px 0;
            margin-bottom: 40px;
            border-bottom: 1px solid #eaeaea;
            display: flex;
            align-items: center;
            gap: 20px;
            flex-wrap: wrap;
        }

        .site-avatar {
            width: 60px;
            height: 60px;
            border-radius: 50% !important; /* 头像保留圆形 */
            object-fit: cover;
            border: 1px solid #eaeaea;
            flex-shrink: 0;
        }

        .site-info h1 {
            font-size: 2.2rem;
            font-weight: 800;
            color: #000;
        }

        .site-info p {
            color: #666;
            font-size: 1.05rem;
            margin-top: 5px;
        }

        /* ================= 3. 文章列表 (极简线条分割) ================= */
        .post-item {
            background: transparent;
            border: none;
            border-bottom: 1px solid #eaeaea;
            margin-bottom: 40px;
            padding-bottom: 40px;
        }
        .post-item:last-child {
            border-bottom: none;
            margin-bottom: 0;
            padding-bottom: 0;
        }

        .post-title {
            font-family: "Monu YueDong", "HarmonyOS Sans SC", -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
            font-size: 2rem;
            font-weight: 800;
            line-height: 1.3;
            margin-bottom: 15px;
        }
        .post-title a {
            color: #000 !important;
        }
        .post-title a:hover {
            color: #0066cc !important;
        }

        .post-meta {
            display: flex;
            flex-wrap: wrap;
            align-items: center;
            gap: 12px;
            font-size: 0.9rem;
            color: #888;
            margin-bottom: 20px;
        }
        
        .post-meta .date::before { content: "📅 "; }
        .post-meta .author::before { content: "✍️ "; }
        
        .post-meta .categories {
            display: flex;
            flex-wrap: wrap;
            gap: 8px;
        }
        
        .category-tag {
            display: inline-block;
            background: #f5f5f5;
            color: #333;
            font-size: 0.8rem;
            padding: 4px 12px;
            margin-right: 4px;
        }

        /* 摘要 */
        .post-summary {
            color: #555;
            font-size: 1.05rem;
            margin-bottom: 24px;
            padding: 12px 16px;
            border-left: 3px solid #000;
            background: #f9f9f9;
        }

        /* ================= 4. 文章正文排版 ================= */
        .post-content {
            font-family: "Noto Serif SC", "Songti SC", "SimSun", Georgia, serif;
            font-size: 1.1rem;
            color: #333;
            line-height: 1.8;
            word-wrap: break-word;
        }
        
        .post-content p { margin-bottom: 20px; text-align: justify; }
        
        .post-content h2 {
            font-size: 1.5rem;
            font-weight: 700;
            color: #000;
            margin: 40px 0 20px;
            padding-bottom: 10px;
            border-bottom: 1px solid #eaeaea;
        }
        
        .post-content h3 {
            font-size: 1.25rem;
            font-weight: 600;
            color: #000;
            margin: 30px 0 15px;
        }

        .post-content ul, .post-content ol {
            padding-left: 24px;
            margin: 20px 0;
        }
        .post-content li { margin-bottom: 8px; }

        /* 引用块 */
        .post-content blockquote {
            border-left: 3px solid #000;
            background: #f9f9f9;
            padding: 15px 20px;
            margin: 24px 0;
            color: #555;
        }
        .post-content blockquote p { margin: 0; }

        /* 代码块 */
        .post-content pre {
            background: #f8f9fa;
            border: 1px solid #eaeaea;
            padding: 16px;
            overflow-x: auto;
            margin: 24px 0;
            font-family: inherit;
            font-size: 0.9rem;
            color: #333;
        }
        .post-content pre code {
            background: transparent;
            padding: 0;
            color: inherit;
        }
        
        /* 行内代码 */
        .post-content code {
            background: #f0f0f0;
            padding: 2px 6px;
            font-size: 0.9em;
            color: #d32f2f;
            font-family: inherit;
        }

        /* 图片 */
        .post-content img {
            margin: 24px 0;
            border: 1px solid #eaeaea;
        }

        /* 分割线 */
        .post-content hr {
            border: none;
            border-top: 1px solid #eaeaea;
            margin: 40px 0;
        }

        /* ================= 5. 页脚 ================= */
        .site-footer {
            background: transparent;
            padding: 40px 0;
            margin-top: 60px;
            border-top: 1px solid #eaeaea;
            text-align: center;
            color: #888;
            font-size: 0.9rem;
        }
        .site-footer a {
            color: #0066cc;
        }
        .site-footer a:hover {
            text-decoration: underline;
        }

        /* ================= 6. 响应式 ================= */
        @media (max-width: 768px) {
            body { padding: 20px 15px; }
            .site-header {
                flex-direction: column;
                text-align: center;
                padding-bottom: 20px;
            }
            .site-info h1 { font-size: 1.8rem; }
            .post-title { font-size: 1.5rem; }
            .post-content { font-size: 1rem; }
            .post-summary { font-size: 0.95rem; }
        }
        ]]>
    </style>
</head>
<body>
<div class="container">

    <!-- ===== 站点头部 ===== -->
    <header class="site-header">
        <xsl:if test="rss/channel/image/url">
            <img class="site-avatar" src="{rss/channel/image/url}" alt="博客头像"/>
        </xsl:if>
        <div class="site-info">
            <h1><xsl:value-of select="rss/channel/title"/></h1>
            <p><xsl:value-of select="rss/channel/description"/></p>
        </div>
    </header>

    <!-- ===== 遍历文章 ===== -->
    <xsl:for-each select="rss/channel/item">
        <article class="post-item">
            <h2 class="post-title">
                <a href="{link}"><xsl:value-of select="title"/></a>
            </h2>
            <div class="post-meta">
                <span class="date"><xsl:value-of select="pubDate"/></span>
                <xsl:if test="dc:creator">
                    <span class="author"><xsl:value-of select="dc:creator"/></span>
                </xsl:if>
                <span class="categories">
                    <xsl:for-each select="category">
                        <span class="category-tag"><xsl:value-of select="."/></span>
                    </xsl:for-each>
                </span>
            </div>
            <xsl:if test="description">
                <div class="post-summary"><xsl:value-of select="description"/></div>
            </xsl:if>
            <div class="post-content">
                <xsl:value-of select="content:encoded" disable-output-escaping="yes"/>
            </div>
        </article>
    </xsl:for-each>

    <!-- ===== 页脚 ===== -->
    <footer class="site-footer">
        <p>
            <xsl:value-of select="rss/channel/title"/> · 
            由 <a href="https://zhr-0731.github.io" target="_blank">zhr-0731.github.io</a> 维护 · 
            通过 <a href="https://www.w3.org/TR/REC-xml/" target="_blank">XML</a> + <a href="https://www.w3.org/TR/xslt/" target="_blank">XSLT</a> 渲染
        </p>
    </footer>

</div>
</body>
</html>
</xsl:template>
</xsl:stylesheet>