window.BlogSearch = (function () {
    function init() {
        const searchInput = document.getElementById('searchQuery');
        const searchBtn = document.getElementById('searchSubmitBtn');
        if (!searchInput || !searchBtn) return;

        function performSearch() {
            const query = searchInput.value.trim();
            if (query) {
                window.location.href = 'https://zhr-0731.github.io/search.html?q=' + encodeURIComponent(query);
            }
        }
        searchBtn.addEventListener('click', performSearch);
        searchInput.addEventListener('keypress', function (e) {
            if (e.key === 'Enter') performSearch();
        });
    }

    return { init };
})();

// ✅ 新增这段：只要页面上加载了 search.js，页面一加载完就自动初始化搜索
document.addEventListener('DOMContentLoaded', function () {
    window.BlogSearch.init();
});