// 音乐播放器功能
document.addEventListener('DOMContentLoaded', function() {
    const backgroundMusic = document.getElementById('backgroundMusic');
    const playPauseBtnCompact = document.getElementById('playPauseBtnCompact');
    const musicTitleCompact = document.getElementById('musicTitleCompact');

    // 设置音频自动播放
    function setupAutoplay() {
        // 尝试自动播放
        const playPromise = backgroundMusic.play();

        if (playPromise !== undefined) {
            playPromise.then(() => {
                console.log('音乐自动播放成功');
                playPauseBtnCompact.classList.add('playing');
            }).catch(error => {
                console.log('自动播放被阻止，等待用户交互:', error);
                // 移除播放状态
                playPauseBtnCompact.classList.remove('playing');
            });
        }
    }

    // 页面加载后尝试自动播放
    setTimeout(() => {
        setupAutoplay();
    }, 500);

    // 播放/暂停按钮点击事件
    playPauseBtnCompact.addEventListener('click', function() {
        if (backgroundMusic.paused) {
            backgroundMusic.play().then(() => {
                this.classList.add('playing');
            }).catch(error => {
                console.error('播放失败:', error);
            });
        } else {
            backgroundMusic.pause();
            this.classList.remove('playing');
        }
    });

    // 音频事件监听
    backgroundMusic.addEventListener('play', function() {
        playPauseBtnCompact.classList.add('playing');
    });

    backgroundMusic.addEventListener('pause', function() {
        playPauseBtnCompact.classList.remove('playing');
    });

    backgroundMusic.addEventListener('ended', function() {
        playPauseBtnCompact.classList.remove('playing');
    });

    backgroundMusic.addEventListener('error', function() {
        console.error('音频加载失败');
        playPauseBtnCompact.disabled = true;
        playPauseBtnCompact.style.background = '#ccc';
        musicTitleCompact.textContent = '加载失败';
    });
});
