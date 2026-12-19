import sys
import os
import subprocess
import requests
from bs4 import BeautifulSoup

print("=== Buttondown 脚本开始执行 ===", flush=True)

api_key = os.getenv('BUTTONDOWN_API_KEY')
repo_name = os.getenv('REPO')

print(f"当前工作目录: {os.getcwd()}", flush=True)
print(f"环境变量 BUTTONDOWN_API_KEY 是否存在: {'是' if api_key else '否'}", flush=True)
if not api_key:
    print("错误: BUTTONDOWN_API_KEY 未设置", flush=True)
    sys.exit(1)

print(f"环境变量 REPO: {repo_name}", flush=True)

API_BASE = 'https://api.buttondown.email/v1'


def get_new_posts():
    """
    优先读取 workflow 传入的 NEW_POSTS 环境变量（逗号分隔的 post/*.html 路径）；
    否则尝试用 git diff-tree 检测当前 HEAD 提交新增的 post/ 下文件。
    """
    env_posts = (os.getenv('NEW_POSTS') or '').strip()
    if env_posts:
        posts = [p.strip() for p in env_posts.split(',') if p.strip()]
        print(f"从 NEW_POSTS 环境变量读取: {posts}", flush=True)
        return posts

    # 回退：检测当前 HEAD 提交新增的文件
    try:
        # 优先 diff-tree，只比对 HEAD 与它的父提交
        result = subprocess.run(
            ['git', 'diff-tree', '--no-commit-id', '--name-only', '-r',
             '--diff-filter=A', 'HEAD'],
            capture_output=True, text=True, check=False
        )
        if result.returncode != 0 or not result.stdout.strip():
            print("diff-tree 未检测到或失败，尝试 HEAD~1 对比...", flush=True)
            result = subprocess.run(
                ['git', 'diff', '--name-only', '--diff-filter=A', 'HEAD~1', 'HEAD'],
                capture_output=True, text=True, check=False
            )
            if result.returncode != 0:
                print(f"git diff 失败: {result.stderr.strip()}", flush=True)
                return []

        output = result.stdout.strip()
        if not output:
            print("git 未检测到新增文件", flush=True)
            return []

        files = [line.strip() for line in output.split('\n') if line.strip()]
        print(f"git 检测到的新增文件: {files}", flush=True)

        posts = [f for f in files if f.startswith('post/') and f.endswith('.html')]
        print(f"新增的文章: {posts}", flush=True)
        return posts

    except Exception as e:
        print(f"执行 git 检测失败: {e}", flush=True)
        return []


def extract_post_info(post_path):
    """从 HTML 文件中提取标题、摘要和正文 HTML"""
    if not os.path.exists(post_path):
        print(f"文件不存在: {post_path}", flush=True)
        return None, None, None, None

    try:
        with open(post_path, 'r', encoding='utf-8') as f:
            html = f.read()
        print("成功读取 HTML 内容", flush=True)
    except Exception as e:
        print(f"读取文件失败: {e}", flush=True)
        return None, None, None, None

    soup = BeautifulSoup(html, 'html.parser')

    # 标题
    title_tag = soup.find('h1', class_='article-title')
    if title_tag:
        title = title_tag.get_text(strip=True)
    else:
        title_tag = soup.find('title')
        title = title_tag.get_text(strip=True) if title_tag else "无标题"
    print(f"标题: {title}", flush=True)

    # 摘要
    meta_desc = soup.find('meta', attrs={'name': 'description'})
    if meta_desc and meta_desc.get('content'):
        summary = meta_desc['content']
    else:
        content_div = soup.find('div', class_='article-content')
        if content_div:
            text = content_div.get_text(strip=True)
            summary = text[:200] + '...' if len(text) > 200 else text
        else:
            summary = ""
    print(f"摘要: {summary}", flush=True)

    # 正文
    content_div = soup.find('div', class_='article-content')
    if content_div:
        for tag in content_div.find_all(['script', 'style']):
            tag.decompose()
        body_html = str(content_div)
    else:
        body_html = "<p>文章内容无法提取</p>"

    base_url = "https://zhr-0731.github.io"
    name = os.path.basename(post_path).replace('.html', '')
    article_url = f"{base_url}/post/{name}.html"
    print(f"文章 URL: {article_url}", flush=True)

    return title, summary, body_html, article_url


def send_buttondown_email(title, summary, body_html, article_url):
    """调用 Buttondown API 创建并发送邮件"""
    headers = {
        'Authorization': f'Token {api_key}',
        'Content-Type': 'application/json',
    }

    full_html = f"""
{body_html}

<hr style="margin-top: 30px; border: 0; border-top: 1px solid rgba(128, 128, 128, 0.3);">
<p style="text-align: center; margin: 20px 0;">
    <a href="{article_url}" style="background-color: #59c090; color: white; padding: 10px 20px; text-decoration: none; border-radius: 5px; font-weight: bold;">阅读全文</a>
</p>
<p style="color: #888; font-size: 0.9em; text-align: center;">如果邮件中图片无法显示，请点击阅读全文在浏览器中查看。</p>

<div style="font-size: 0.85em; color: #888; text-align: center; margin-top: 20px;">
    <p style="margin: 5px 0;">本文由 <a href="https://zhr-0731.github.io" style="color: inherit; text-decoration: underline;">zhr的博客</a> 创作，采用 <a href="https://creativecommons.org/licenses/by-nc/4.0/" style="color: inherit; text-decoration: underline;">CC BY-NC 4.0</a> 许可协议。</p>
    <div style="margin: 10px 0;">
        <a href="https://creativecommons.org/licenses/by-nc/4.0/" target="_blank" rel="noopener noreferrer">
            <img src="https://mirrors.creativecommons.org/presskit/icons/cc.svg" alt="CC" style="width: 24px; height: 24px; margin: 0 4px; filter: invert(0.6); display: inline-block; vertical-align: middle;">
            <img src="https://mirrors.creativecommons.org/presskit/icons/by.svg" alt="BY" style="width: 24px; height: 24px; margin: 0 4px; filter: invert(0.6); display: inline-block; vertical-align: middle;">
            <img src="https://mirrors.creativecommons.org/presskit/icons/nc.svg" alt="NC" style="width: 24px; height: 24px; margin: 0 4px; filter: invert(0.6); display: inline-block; vertical-align: middle;">
        </a>
    </div>
    <p style="margin: 5px 0;">作者依法保留保护作品完整权，被许可人不得以歪曲、篡改或其他方式改变作者原意。</p>
    <p style="margin: 5px 0;">本许可不适用于本博客中引用的第三方图片、视频等素材。</p>
</div>
"""

    email_data = {
        "subject": f"{title}",
        "body": full_html,
        "status": "about_to_send",
    }

    print("正在创建并发送邮件...", flush=True)

    try:
        resp = requests.post(f"{API_BASE}/emails", json=email_data, headers=headers, timeout=30)
        resp.raise_for_status()
        result = resp.json()
        print(f"Buttondown 响应: {result}", flush=True)
        print("邮件已成功发送！", flush=True)
        return True
    except Exception as e:
        print(f"发送邮件失败: {e}", flush=True)
        try:
            print(f"响应内容: {resp.text}", flush=True)
        except Exception:
            pass
        return False


def main():
    new_posts = get_new_posts()
    if not new_posts:
        print("没有新增文章，脚本正常退出", flush=True)
        sys.exit(0)

    overall_ok = True
    for post_path in new_posts:
        print(f"处理文章: {post_path}", flush=True)

        title, summary, body_html, article_url = extract_post_info(post_path)
        if not title:
            print(f"跳过（提取失败）: {post_path}", flush=True)
            overall_ok = False
            continue

        if not send_buttondown_email(title, summary, body_html, article_url):
            overall_ok = False

    if not overall_ok:
        sys.exit(1)

    print("=== 脚本执行完毕 ===", flush=True)


if __name__ == '__main__':
    main()