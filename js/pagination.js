/* 前端分页：每页 10 篇 */
(function () {
  const PAGE_SIZE = 10;
  const feed = document.getElementById('postFeed');
  if (!feed) return;

  const params = new URLSearchParams(location.search);
  let currentPage = Math.max(1, parseInt(params.get('page'), 10) || 1);
  let allItems = [];      // 全部文章节点
  let lastCount = -1;

  /* 只取最外层节点，避免 .card-wrapper 和 .post-card 重复计数 */
  function collectItems() {
    let list = feed.querySelectorAll('.card-wrapper');
    if (!list.length) list = feed.querySelectorAll('.post-card');
    return Array.from(list);
  }

  /* 渲染当前页 */
  function render() {
    allItems = collectItems();
    const total = allItems.length;
    if (!total) return;                       // 还没加载完，等下次

    const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
    if (currentPage > totalPages) currentPage = totalPages;

    const start = (currentPage - 1) * PAGE_SIZE;
    const end = start + PAGE_SIZE;

    allItems.forEach((el, i) => {
      el.style.display = (i >= start && i < end) ? '' : 'none';
    });

    renderPager(totalPages);
  }

  /* 生成翻页器 */
  function renderPager(totalPages) {
    let pager = document.getElementById('pagination');
    if (!pager) {
      pager = document.createElement('nav');
      pager.id = 'pagination';
      pager.className = 'pagination';
      feed.parentNode.appendChild(pager);     // 放在 #postFeed 后面
    }
    pager.innerHTML = '';

    if (totalPages <= 1) { pager.style.display = 'none'; return; }
    pager.style.display = 'flex';

    // 上一页
    pager.appendChild(makeBtn('上一页', currentPage - 1, currentPage === 1));

    // 页码
    pageNumbers(currentPage, totalPages).forEach(p => {
      if (p === '...') {
        const span = document.createElement('span');
        span.className = 'page-ellipsis';
        span.textContent = '…';
        pager.appendChild(span);
      } else {
        const btn = makeBtn(String(p), p, false);
        if (p === currentPage) btn.classList.add('active');
        pager.appendChild(btn);
      }
    });

    // 下一页
    pager.appendChild(makeBtn('下一页', currentPage + 1, currentPage === totalPages));
  }

  function makeBtn(text, page, disabled) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'page-btn';
    btn.textContent = text;
    btn.disabled = disabled;
    if (!disabled) btn.addEventListener('click', () => go(page));
    return btn;
  }

  /* 页码省略算法 */
  function pageNumbers(current, total) {
    if (total <= 7) return Array.from({ length: total }, (_, i) => i + 1);
    if (current <= 4) return [1, 2, 3, 4, 5, '...', total];
    if (current >= total - 3) return [1, '...', total - 4, total - 3, total - 2, total - 1, total];
    return [1, '...', current - 1, current, current + 1, '...', total];
  }

  /* 翻页 */
  function go(page) {
    currentPage = page;
    const url = new URL(location.href);
    if (page === 1) url.searchParams.delete('page');
    else url.searchParams.set('page', page);
    history.pushState({ page }, '', url);
    render();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  /* 浏览器前进/后退 */
  window.addEventListener('popstate', () => {
    currentPage = Math.max(1, parseInt(new URLSearchParams(location.search).get('page'), 10) || 1);
    render();
  });

  /* 监听文章加载完成（含搜索后重新渲染） */
  const observer = new MutationObserver(() => {
    const now = collectItems().length;
    if (now && now !== lastCount) {
      lastCount = now;
      render();
    }
  });
  observer.observe(feed, { childList: true, subtree: true });

  // 如果文章已经渲染好了
  setTimeout(() => { lastCount = collectItems().length; render(); }, 300);
})();