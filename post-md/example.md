---
title: 示例文章标题
date: 2025-12-07
author: zhr
category: 技术
tags: [技术, 示例]
excerpt: 这是一篇示例文章，展示 md 开头应包含的字段和格式
cover: https://images.unsplash.com/photo-1598960087461-556c5a1f864a?crop=entropy&cs=tinysrgb&fit=max&fm=jpg&q=80&w=1200
---

# 示例文章标题

这是一篇示例文章，用来展示 `post-md/` 目录下文章的**推荐写法**。

## 开头的 frontmatter

`---` 之间的部分叫做 frontmatter，用来写元信息：

- `title`：标题
- `date`：日期（YYYY-MM-DD）
- `author`：作者
- `category`：主分类
- `tags`：标签数组
- `excerpt`：一句话简介（显示在文章卡片上）
- `cover`：封面图 URL

下面就是正文。

## 正文可以包含什么

### 段落

普通段落直接写就行，会自动渲染成 `<p>`。

### 列表

- 第一项
- 第二项
- 第三项

### 表格

| 字段 | 说明 | 必填 |
| --- | --- | --- |
| title | 文章标题 | 否 |
| date | 发布日期 | 否 |
| cover | 封面图 URL | 否 |

### 公式

行内公式：$E = mc^2$，欧拉公式 $e^{i\pi} + 1 = 0$。

块级公式：

$$
\int_{-\infty}^{+\infty} e^{-x^2} \, dx = \sqrt{\pi}
$$

### 代码块

```python
print("Hello, world!")
```

### 引用

> 引用一段话，会被渲染成 `<blockquote>`。

## 小结

按这种格式写 `postN.md`，push 之后就会被自动转换成 `post/postN.html`。

如果需要发布，把本文件复制为 `post99.md`（或其它 `post+数字.md`），改改内容后 push 即可。
