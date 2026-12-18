# post-md 使用说明

这个目录用来存放**待发布**的文章 Markdown 文件。
文件 push 之后，GitHub Action 会自动把它转成 HTML 并放到 `post/` 目录。

## 命名规则（重要）

- ✅ `post1.md`、`post2.md`、`post99.md`、`post100.md` —— 会被自动处理
- ❌ `example.md`、`abc.md`、`post-1.md`、`Post1.md` —— 不会被处理
- ❌ `INTRO.md` —— 永远不处理（本文件）

转换完成后的对应关系：

```
post-md/post99.md  →  post/post99.html
```

同时 `post-md/post99.md` 会被删除。

## 文章开头的 frontmatter

文章开头用 `---` 包裹一段 YAML，包含元信息。字段**全部可选**：

```markdown
---
title: 文章标题
date: 2025-12-07
author: zhr
category: 技术
tags: [技术, GitHub]
excerpt: 一句话简介，会显示在文章卡片上
cover: https://example.com/cover.jpg
---

正文内容从这里开始……
```

### 字段说明

| 字段 | 必填 | 说明 | 缺省值 |
| --- | --- | --- | --- |
| title | 否 | 文章标题 | 正文第一个 `# 标题`；再没有就用文件名 |
| date | 否 | 日期，格式 `YYYY-MM-DD` | 当天 |
| author | 否 | 作者名 | 页面固定显示为 zhr |
| category | 否 | 主分类，单值 | 与 tags 合并，默认「技术」 |
| tags | 否 | 标签数组 `[a, b]` | 同 category |
| excerpt | 否 | 摘要 | 正文第一段前 120 字 |
| cover | 否 | 封面图 URL | 默认图 |

## 支持的格式

- 标准 Markdown
- 幕布（Mubu）导出格式：`- ## 章节` / `- ### 小节` / `- 内容`
- LaTeX 公式：行内 `$...$`，块级 `$$...$$`
- 表格（包括表格中的公式）
- 代码块

## 注意事项

1. **文件名必须是 `post+数字.md`**，否则会被跳过
2. **不要修改 `INTRO.md`**（它不触发工作流）
3. **转换后源 md 会被删除**，如需保留请自行备份
4. **一次 push 多个 `postN.md`** 会全部一起转换
5. **修改已有 `postN.md` 不会触发**（因为已删掉），需要再发布请用下一个数字
6. **frontmatter 写错会导致解析失败**：注意 YAML 语法，冒号后要有空格，字符串不要随便加引号
7. **公式里的 `|` 在表格中要写成 `\vert`**，否则会被表格列切分

## 示例

参考同目录的 `example.md`，可以直接复制改成 `post99.md` 来用。
