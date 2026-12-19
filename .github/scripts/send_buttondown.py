import sys
import os
import re
import json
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

# 与 last_state.json 同目录
SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
STATE_FILE = os.path.join(SCRIPT_DIR, 'newsletter_state.json')


def load_state():
    """读取已发送记录，返回 set(path)"""
    if not os.path.exists(STATE_FILE):
        print(f"{STATE_FILE} 不存在，初始化为空", flush=True)
        return set()

    try:
        with open(STATE_FILE, 'r', encoding='utf-8') as f:
            data = json.load(f)
        sent = data.get('sent', [])
        result = set()
        for item in sent:
            if isinstance(item, str):
                result.add(item)
            elif isinstance(item, dict) and item.get('post'):
                result.add(item['post'])
        return result
    except Exception as e:
        print(f"读取 {STATE_FILE} 失败: {e}", flush=True)
        return set()


def save_state(sent_set):
    """保存已发送记录（保持排序，便于 git diff 干净）"""
    data = {
        'sent': sorted(sent_set)
    }
    with open(STATE_FILE, 'w', encoding='utf-8') as f:
        json.dump(data, f, ensure_ascii=False, indent=2)
        f.write('\n')


def post_sort_key(p):
    m = re.search(r'post(\d*)\.html$', p)
    if m:
        num = m.group(1)
        return int(num) if num else 0
    return 999999


def get_new_posts(sent_set):
    """
    1) 如果传了 NEW_POSTS 环境变量，优先使用它
    2) 否则扫描 post/ 下所有 post*.html，排除已在 state 里的
    """
    env_posts = (os.getenv('NEW_POSTS') or '').strip()
    if env_posts:
        posts = [p.strip() for p in env_posts.split(',') if p.strip()]
        posts = [p for p in posts if p not in sent_set]
        print(f"从 NEW_POSTS 读取待发送: {posts}", flush=True)
        return posts

    if not os.path.isdir('post'):
        print("post/ 目录不存在", flush=True)
        return []

    candidates = []
    for f in os.listdir('post'):
        if re.match(r'^post\d*\.html$', f):
            candidates.append(f'post/{f}')

    candidates.sort(key=post_sort_key)

    posts = [p for p in candidates if p not in sent_set and os.path.isfile(p)]
    print(f"扫描 post/ 目录，发现未发送: {posts}", flush=True)
    return posts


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
    """调用 Buttondown API 创建并发送邮件（直接发送 HTML），返回 (成功, email_id)"""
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
        return True, result.get('id')
    except Exception as e:
        print(f"发送邮件失败: {e}", flush=True)
        try:
            print(f"响应内容: {resp.text}", flush=True)
        except Exception:
            pass
        return False, None


def main():
    sent_set = load_state()
    print(f"已发送记录数量: {len(sent_set)}", flush=True)

    new_posts = get_new_posts(sent_set)
    if not new_posts:
        print("没有需要发送的新文章，脚本正常退出", flush=True)
        sys.exit(0)

    overall_ok = True
    for post_path in new_posts:
        print(f"处理文章: {post_path}", flush=True)

        title, summary, body_html, article_url = extract_post_info(post_path)
        if not title:
            print(f"跳过（提取失败）: {post_path}", flush=True)
            overall_ok = False
            continue

        success, email_id = send_buttondown_email(title, summary, body_html, article_url)
        if success:
            sent_set.add(post_path)
            save_state(sent_set)
            print(f"已记录到 {STATE_FILE}: {post_path}", flush=True)
        else:
            overall_ok = False

    if not overall_ok:
        print("有文章发送失败，退出码 1", flush=True)
        sys.exit(1)

    print("=== 脚本执行完毕 ===", flush=True)


if __name__ == '__main__':
    main()