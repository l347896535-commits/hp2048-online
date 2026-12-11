import { canMove, slide } from './board.mjs';
import { extraEvents } from './questions.mjs';
import { OnlineGame, pageMode } from './online.mjs';
import { tokenKey } from './account.mjs';

// 创建星星背景
function createStars() {
    const starsContainer = document.getElementById('stars');
    for (let i = 0; i < 50; i++) {
        const star = document.createElement('div');
        star.className = 'star';
        star.style.left = Math.random() * 100 + '%';
        star.style.top = Math.random() * 100 + '%';
        star.style.animationDelay = Math.random() * 3 + 's';
        starsContainer.appendChild(star);
    }
}
createStars();

// 巫师战力等级映射 - 光明线
const WIZARD_LEVELS = {
    2: '麻瓜',
    4: '哑炮',
    8: '一年级',
    16: '二年级',
    32: '三年级',
    64: '四年级',
    128: '五年级',
    256: '六年级',
    512: '七年级',
    1024: '实习傲罗',
    2048: '傲罗',
    4096: '凤凰社成员',
    8192: '凤凰社领袖',
    16384: '最伟大的白巫师',
    32768: '梅林之约'
};

// 巫师战力等级映射 - 黑暗线
const DARK_WIZARD_LEVELS = {
    1024: '见习食死徒',
    2048: '食死徒',
    4096: '高级食死徒',
    8192: '黑魔王',
    16384: '最伟大的黑巫师',
    32768: '梅林之约'
};

// 成就配置 - 光明线
const ACHIEVEMENTS = {
    256: {
        icon: '📜',
        title: '通过O.W.L.s考试！',
        desc: '恭喜！你已成功通过五年级O.W.L.s考试！\n继续努力，向N.E.W.T.s进发！'
    },
    1024: {
        icon: '🎓',
        title: '通过N.E.W.T.s考试！',
        desc: '恭喜你完成了七年级所有学业！\nN.E.W.T.s考试已通过，开始你的实习傲罗生涯！'
    },
    2048: {
        icon: '⚔️',
        title: '恭喜成为傲罗！',
        desc: '你已正式成为一名傲罗！\n黑暗恐惧你的名字，正义之剑为你而战！'
    },
    4096: {
        icon: '🦉',
        title: '恭喜加入凤凰社！',
        desc: '邓布利多亲自邀请你加入凤凰社！\n与最伟大的巫师并肩作战，对抗黑魔法！'
    },
    16384: {
        icon: '🌟',
        title: '魔法已登峰造极！',
        desc: '你已成为最伟大的白巫师！\n你的名字将被永远铭记在魔法史册中！'
    },
    32768: {
        icon: '🔮',
        title: '梅林之约！',
        desc: '你已超越所有巫师！\n梅林亲自与你立下契约，你就是魔法世界的传奇！'
    }
};

// 成就配置 - 黑暗线
const DARK_ACHIEVEMENTS = {
    1024: {
        icon: '🖤',
        title: '成为见习食死徒！',
        desc: '你选择了黑暗的道路...\n黑魔法将与你同在！'
    },
    2048: {
        icon: '💀',
        title: '晋升食死徒！',
        desc: '你已正式成为黑魔王的忠实仆从！\n黑魔标记将永远铭刻在你的手臂上！'
    },
    4096: {
        icon: '⚫',
        title: '成为高级食死徒！',
        desc: '你已获得黑魔王的极度信任！\n在黑暗世界中，你已位高权重！'
    },
    8192: {
        icon: '🐍',
        title: '成为黑魔王！',
        desc: '你已取代伏地魔成为新的黑魔王！\n整个魔法世界都在你的阴影之下！\n蛇语将为你效忠！'
    },
    16384: {
        icon: '👑',
        title: '成为最伟大的黑巫师！',
        desc: '你已超越黑魔王！\n整个魔法世界都在你的掌控之中！\n黑暗将为你加冕！'
    },
    32768: {
        icon: '💜',
        title: '梅林之约！',
        desc: '你已超越黑魔王！\n与梅林签订黑暗契约，你就是黑暗世界的终极传奇！'
    }
};

// 魔法事件抉择系统
const MAGIC_EVENTS = [
    {
        id: 1,
        title: '神秘的黑魔法笔记',
        description: '你在霍格沃茨的废弃教室里发现了一本古老的黑魔法笔记，上面记载着强大的魔法...',
        choices: [
            { text: '将笔记交给校长', path: 'light', result: '笔记被妥善处理...\n邓布利多对你刮目相看' },
            { text: '偷偷学习其中的魔法', path: 'dark', result: '你打开了笔记...\n强大的力量涌入你的身体！' }
        ]
    },
    {
        id: 2,
        title: '神秘人的邀请',
        description: '一个神秘人找到你，承诺给你无上的力量和地位，但需要你为他做事...',
        choices: [
            { text: '婉言谢绝', path: 'light', result: '你拒绝了他！\n保持了自己的立场' },
            { text: '考虑合作', path: 'dark', result: '你获得了他的信任！\n他的部分力量已被你掌握！' }
        ]
    },
    {
        id: 3,
        title: '古老的交易',
        description: '一个声音在你耳边低语：放弃某些东西，就能获得统治整个魔法世界的力量...',
        choices: [
            { text: '拒绝交易', path: 'light', result: '你战胜了诱惑！\n内心更加坚定！' },
            { text: '接受交易', path: 'dark', result: '你接受了！\n整个魔法世界都将在你脚下颤抖！' }
        ]
    },
    {
        id: 4,
        title: '禁林的请求',
        description: '你在禁林深处遇到了一头强大的生物，它请求你帮助它脱困，作为回报，它愿意为你效力...',
        choices: [
            { text: '帮助它脱困', path: 'light', result: '你帮助了它！\n它决定帮助你！' },
            { text: '与它签订契约', path: 'dark', result: '契约达成！\n它的力量与你融合！' }
        ]
    },
    {
        id: 5,
        title: '时空裂隙',
        description: '你发现了一个时空裂隙，里面传出强大而危险的魔力，有人告诉你可以通过它获得前所未有的力量...',
        choices: [
            { text: '封印裂隙', path: 'light', result: '你成功封印了裂隙！\n魔法部对你感激不尽！' },
            { text: '进入获取力量', path: 'dark', result: '你进入了裂隙...\n当你出来时，你已拥有改天换地的力量！' }
        ]
    },
    {
        id: 6,
        title: '同学的请求',
        description: '一位同学被发现使用了争议的魔法伤害他人，魔法部要求你作证，但他曾帮助过你...',
        choices: [
            { text: '说出真相', path: 'light', result: '你选择了真相！\n魔法世界因你而更加安全！' },
            { text: '帮助隐瞒', path: 'dark', result: '你包庇了他...\n他对你感激涕零，愿意为你效忠！' }
        ]
    },
    {
        id: 7,
        title: '魔力源泉',
        description: '你发现了一个古老的魔力源泉，它可以让你获得无比强大的魔力，但需要以某些东西作为代价...',
        choices: [
            { text: '只取所需', path: 'light', result: '你控制住了欲望！\n获得了适度的力量！' },
            { text: '汲取全部', path: 'dark', result: '你汲取了全部力量！\n整个源泉为你而枯竭！' }
        ]
    },
    {
        id: 8,
        title: '家族的遗产',
        description: '你是古老巫师家族的最后传人，家族留下了一个强大的魔法道具，使用它可以让你瞬间获得无上力量...',
        choices: [
            { text: '摧毁它', path: 'light', result: '你摧毁了它！\n你的正义之名传遍整个魔法界！' },
            { text: '使用它', path: 'dark', result: '你继承了力量！\n这是连最强者都忌惮的力量！' }
        ]
    },
    {
        id: 9,
        title: '禁书',
        description: '你在图书馆发现了一本被禁止的魔法书，里面记载着失传的魔法，但阅读它会耗费大量精力...',
        choices: [
            { text: '上报学校', path: 'light', result: '你将书上交！\n校长对你刮目相看！' },
            { text: '悄悄研读', path: 'dark', result: '你掌握了失传的魔法！\n强大的力量在你体内涌动！' }
        ]
    },
    {
        id: 10,
        title: '秘密任务',
        description: '一个神秘人向你提供强大的魔法秘籍，但代价是你必须为他完成一项任务...',
        choices: [
            { text: '婉言谢绝', path: 'light', result: '你拒绝了！\n坚守自己的原则！' },
            { text: '接受任务', path: 'dark', result: '你获得了秘籍！\n但也陷入了未知的漩涡...' }
        ]
    },
    {
        id: 11,
        title: '沉睡的巨龙',
        description: '你在禁林深处发现了一头沉睡的火龙，它的龙血可以让人获得超凡的力量...',
        choices: [
            { text: '悄悄离开', path: 'light', result: '你选择了不打扰！\n这是最好的结果！' },
            { text: '取走龙血', path: 'dark', result: '龙血的力量在你体内燃烧！\n你获得了超凡的力量！' }
        ]
    },
    {
        id: 12,
        title: '镜像世界的邀请',
        description: '你发现了一面古老的镜子，它能通往一个镜像世界，那里有另一个你，答应与你共享力量...',
        choices: [
            { text: '打碎镜子', path: 'light', result: '你打碎了镜子！\n镜像世界崩塌，你的本心更加坚定！' },
            { text: '进入镜像世界', path: 'dark', result: '你与镜像融合！\n两个世界的力量归于你一身！' }
        ]
    },
    {
        id: 13,
        title: '魔法石的秘密',
        description: '尼可·勒梅的秘密被你发现，魔法石可以让你获得永生，但需要牺牲他人的生命力量...',
        choices: [
            { text: '将秘密上报邓布利多', path: 'light', result: '你保护了魔法石！\n邓布利多对你充满信任！' },
            { text: '暗中保留魔法石', path: 'dark', result: '你获得了永生的可能！\n魔法石的力量任你支配！' }
        ]
    },
    {
        id: 14,
        title: '摄魂怪的背叛',
        description: '摄魂怪发现了你，它们愿意与你做一笔交易：让你获得控制它们的力量，作为交换你要释放更多痛苦...',
        choices: [
            { text: '坚决抵抗', path: 'light', result: '你战胜了摄魂怪！\n你的意志力空前强大！' },
            { text: '接受交易', path: 'dark', result: '摄魂怪为你所用！\n你可以让任何陷入绝望！' }
        ]
    },
    {
        id: 15,
        title: '时间转换器的代价',
        description: '你得到了一个时间转换器，但每次使用都会消耗使用者的生命...',
        choices: [
            { text: '只用于紧急情况', path: 'light', result: '你谨慎使用时间的力量！\n避免了时间的反噬！' },
            { text: '频繁使用改变过去', path: 'dark', result: '你改变了历史！\n虽然付出了代价，但获得了操控时间的能力！' }
        ]
    },
    {
        id: 16,
        title: '狼人的友谊',
        description: '你认识了一位狼人朋友，他愿意教你如何控制狼人形态，但这会让你也变成狼人...',
        choices: [
            { text: '帮助他保持人性', path: 'light', result: '你帮助他控制了自己！\n友谊之光战胜了黑暗！' },
            { text: '学习狼人力量', path: 'dark', result: '你成为了强大的狼人！\n在月圆之夜，你是无敌的！' }
        ]
    },
    {
        id: 17,
        title: '消失柜的秘密',
        description: '你发现了博金-博客店里的消失柜可以通往霍格沃茨，这个秘密可以让你做很多事...',
        choices: [
            { text: '上报学校加强安保', path: 'light', result: '你保护了学校！\n校长为你的忠诚而骄傲！' },
            { text: '偷偷利用它', path: 'dark', result: '消失柜成了你的秘密通道！\n没人能阻止你的行动！' }
        ]
    },
    {
        id: 18,
        title: '预言球的选择',
        description: '你偶然得到了一个预言球，上面显示了一个关于魔法世界未来的预言，预言球可以卖个大价钱...',
        choices: [
            { text: '将预言上报魔法部', path: 'light', result: '预言被妥善保管！\n你获得了魔法部的表彰！' },
            { text: '将预言卖给黑市', path: 'dark', result: '预言为你换来巨额财富！\n这些财富可以用于黑暗计划！' }
        ]
    },
    ...extraEvents
];
const eventsById = new Map(MAGIC_EVENTS.map(event => [event.id, event]));

function getRandomEvents() {
    const deck = [...MAGIC_EVENTS];
    return Array.from({ length: 3 }, () => {
        const event = deck.splice(Math.floor(Math.random() * deck.length), 1)[0];
        return { id: event.id, reversed: Math.random() < 0.5 };
    });
}

// 创建等级图例
function createLegend() {
    const legend = document.getElementById('legend');
    // 只显示到七年级（512）
    const lightLevels = [2, 4, 8, 16, 32, 64, 128, 256, 512];

    const lightColors = {
        2: 'linear-gradient(145deg, #4a5568, #2d3748)',
        4: 'linear-gradient(145deg, #744210, #5c2d0d)',
        8: 'linear-gradient(145deg, #1e40af, #1e3a8a)',
        16: 'linear-gradient(145deg, #7c3aed, #6d28d9)',
        32: 'linear-gradient(145deg, #2c5282, #1a365d)',
        64: 'linear-gradient(145deg, #553c9a, #44337a)',
        128: 'linear-gradient(145deg, #c05621, #9c4221)',
        256: 'linear-gradient(145deg, #0e7490, #155e75)',
        512: 'linear-gradient(145deg, #9d174d, #831843)'
    };

    // 添加等级
    lightLevels.forEach(level => {
        const item = document.createElement('div');
        item.className = 'legend-item';
        item.innerHTML = `
            <div class="legend-color" style="background: ${lightColors[level]}"></div>
            <span>${WIZARD_LEVELS[level]}</span>
        `;
        legend.appendChild(item);
    });

    // 添加分隔
    const divider = document.createElement('div');
    divider.className = 'legend-divider';
    divider.innerHTML = '<span>✦ 命运之路由你抉择 ✦</span>';
    legend.appendChild(divider);
}
createLegend();

class HarryPotterGame {
    constructor() {
        this.size = 4;
        this.grid = [];
        this.score = 0;
        this.mode = 'practice';
        this.bestScore = parseInt(localStorage.getItem('bestScoreWizardMobile')) || 0;
        this.gameOver = false;
        this.won = false;
        this.achievementsShown = new Set();
        this.isPaused = false;
        this.previousState = null;
        this.touchStartX = 0;
        this.touchStartY = 0;
        this.touchEndX = 0;
        this.touchEndY = 0;
        this.minSwipeDistance = 30;
        // 复活次数统计
        this.avadaCount = 0;
        this.patronusCount = 0;
        // 分支相关变量
        this.currentPath = 'light'; // 'light' 或 'dark'
        this.eventIndex = 0;
        this.currentEvents = [];
        this.init();
    }

    init() {
        this.gridElement = document.getElementById('grid');
        this.gridContainer = document.getElementById('grid-container');
        this.scoreElement = document.getElementById('score');
        this.bestScoreElement = document.getElementById('best-score');
        this.gameMessageElement = document.getElementById('game-message');
        this.gameOverElement = document.getElementById('game-over');
        this.finalScoreElement = document.getElementById('final-score');
        this.finalBestScoreElement = document.getElementById('final-best-score');
        this.achievementPopup = document.getElementById('achievement-popup');
        this.achievementTitle = document.getElementById('achievement-title');
        this.achievementLevel = document.getElementById('achievement-level');
        this.achievementDesc = document.getElementById('achievement-desc');
        this.achievementIcon = document.querySelector('.achievement-icon');
        this.achievementContinueBtn = document.getElementById('achievement-continue');
        this.undoBtn = document.getElementById('undo-btn');

        // 弹窗元素
        this.eventPopup = document.getElementById('event-popup');
        this.resultPopup = document.getElementById('result-popup');

        this.createGrid();
        this.setupEventListeners();
        this.updateBestScore();
        this.newGame();
        this.showSwipeHint();
    }

    createGrid() {
        this.gridElement.innerHTML = '';
        for (let i = 0; i < this.size * this.size; i++) {
            const cell = document.createElement('div');
            cell.className = 'cell';
            this.gridElement.appendChild(cell);
        }
    }

    setupEventListeners() {
        // 触摸事件
        this.gridContainer.addEventListener('touchstart', (e) => this.handleTouchStart(e), { passive: true });
        this.gridContainer.addEventListener('touchmove', (e) => this.handleTouchMove(e), { passive: false });
        this.gridContainer.addEventListener('touchend', (e) => this.handleTouchEnd(e), { passive: true });

        // 键盘事件（用于调试）
        document.addEventListener('keydown', (e) => this.handleKeyPress(e));

        // 按钮事件
        document.getElementById('new-game').addEventListener('click', () => this.online?.restart());
        document.getElementById('try-again').addEventListener('click', () => this.online?.restart());
        document.getElementById('avada-btn').addEventListener('click', () => this.avadaKedavra());
        document.getElementById('patronus-btn').addEventListener('click', () => this.expectoPatronum());
        this.achievementContinueBtn.addEventListener('click', () => {
            this.hideAchievement();
            this.online?.changed();
        });
        this.undoBtn.addEventListener('click', () => this.undo());

        // 结果弹窗继续按钮
        document.getElementById('result-continue').addEventListener('click', () => this.hideResultAndContinue());
    }

    saveState() {
        this.previousState = {
            grid: this.grid.map(row => [...row]),
            score: this.score
        };
        this.undoBtn.disabled = false;
    }

    undo() {
        if (this.mode !== 'practice' || this.isPaused || this.online?.blocked || !this.previousState) return;
        this.grid = this.previousState.grid.map(row => [...row]);
        this.score = this.previousState.score;
        this.previousState = null;
        this.gameOver = false;
        this.gameOverElement.classList.remove('show');
        this.gameMessageElement.textContent = '滑动屏幕移动';
        this.undoBtn.disabled = true;
        this.updateScore();
        this.render();
        this.online?.changed();
    }

    avadaKedavra() {
        if (this.mode !== 'practice' || !this.gameOver || this.online?.blocked) return;
        this.avadaCount++;
        this.setReviveCounts();
        this.grid = this.grid.map(row => row.map(value => value <= 4 ? 0 : value));
        this.addRandomTile();
        this.finishSkill('avada', '💀 阿瓦达索命！清除麻瓜和哑炮！');
    }

    expectoPatronum() {
        if (this.mode !== 'practice' || !this.gameOver || this.online?.blocked) return;
        this.patronusCount++;
        this.setReviveCounts();
        const minValue = Math.min(...this.grid.flat().filter(Boolean));
        if (minValue < 16384) {
            this.grid = this.grid.map(row => row.map(value => {
                if (value !== minValue) return value;
                this.score += value * 2;
                return value * 2;
            }));
        } else {
            this.addRandomTile();
        }
        this.finishSkill('patronus', '🦅 守护神显灵！');
    }

    finishSkill(skill, message) {
        this.gameMessageElement.textContent = message;
        this.gridContainer.classList.add(skill + '-active');
        setTimeout(() => this.gridContainer.classList.remove(skill + '-active'), 500);
        this.previousState = null;
        this.updateScore();
        this.render();
        this.checkGameState();
        this.online?.changed();
    }

    setReviveCounts() {
        document.getElementById('avada-count').textContent = this.avadaCount;
        document.getElementById('patronus-count').textContent = this.patronusCount;
    }

    handleTouchStart(e) {
        if (this.gameOver || this.isPaused) return;
        this.touchStartX = e.changedTouches[0].screenX;
        this.touchStartY = e.changedTouches[0].screenY;
    }

    handleTouchMove(e) {
        // 防止滚动
        if (e.target.closest('#grid-container')) {
            e.preventDefault();
        }
    }

    handleTouchEnd(e) {
        if (this.gameOver || this.isPaused) return;

        this.touchEndX = e.changedTouches[0].screenX;
        this.touchEndY = e.changedTouches[0].screenY;

        this.handleSwipe();
    }

    handleSwipe() {
        const x = this.touchEndX - this.touchStartX;
        const y = this.touchEndY - this.touchStartY;
        if (Math.max(Math.abs(x), Math.abs(y)) < this.minSwipeDistance) return;
        const direction = Math.abs(x) > Math.abs(y) ? (x > 0 ? 'right' : 'left') : (y > 0 ? 'down' : 'up');
        this.move(direction);
    }

    handleKeyPress(event) {
        const keys = { ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right' };
        if (!keys[event.key] || event.target.closest('input, dialog') || document.querySelector('dialog[open]')) return;
        if (this.gameOver || this.isPaused) return;
        event.preventDefault();
        this.move(keys[event.key]);
    }

    move(direction) {
        if (this.gameOver || this.isPaused || this.online?.blocked) return;
        if (this.mode === 'ranked') {
            this.online.move(direction);
            return;
        }
        const mergedLevels = [];
        const next = slide(this, direction, mergedLevels);
        if (!next) return;
        this.saveState();
        this.grid = next.grid;
        this.score = next.score;
        this.addRandomTile();
        this.updateScore();
        this.render();
        this.checkGameState(mergedLevels);
        this.online?.changed();
    }

    showSwipeHint() {
        const hint = document.createElement('div');
        hint.className = 'swipe-hint';
        hint.textContent = '→';
        this.gridContainer.appendChild(hint);
        setTimeout(() => hint.remove(), 2000);
    }

    resetBoard() {
        this.grid = Array.from({ length: this.size }, () => Array(this.size).fill(0));
        this.score = 0;
        this.avadaCount = 0;
        this.patronusCount = 0;
        this.setReviveCounts();
        this.gameOver = false;
        this.won = false;
        this.merlin = false;
        this.achievementsShown.clear();
        this.previousState = null;
        this.currentPath = 'light';
        this.currentEvents = [];
        this.eventIndex = 0;
        this.answers = [];
        this.storyStage = '';
        this.gameOverElement.classList.remove('show');
        this.eventPopup.classList.remove('show');
        this.resultPopup.classList.remove('show', 'dark-result');
        this.hideAchievement();
        this.gameMessageElement.textContent = '滑动屏幕移动';
    }

    newGame(best = this.bestScore) {
        this.resetBoard();
        this.bestScore = best;
        this.addRandomTile();
        this.addRandomTile();
        this.updateScore();
        this.render();
        this.updateBoardControls(false);
    }

    snapshot() {
        return {
            grid: this.grid, score: this.score, best: this.bestScore,
            previous: this.previousState, avada: this.avadaCount, patronus: this.patronusCount,
            won: this.won, merlin: this.merlin, achievements: [...this.achievementsShown], story: this.story()
        };
    }

    story() {
        return { path: this.currentPath, events: this.currentEvents, index: this.eventIndex,
            answers: this.answers, stage: this.storyStage };
    }

    restoreStory(story) {
        if (!story || !Array.isArray(story.events) || story.events.length !== 3 ||
            !story.events.every(event => event && eventsById.has(event.id)) ||
            !Array.isArray(story.answers) || !story.answers.every(path => path === 'light' || path === 'dark')) return;
        const { stage, index } = story;
        const active = (stage === 'question' || stage === 'result') && Number.isInteger(index) && index >= 0 && index < 3;
        if (active && story.answers.length !== index + Number(stage === 'result')) return;
        if (!active && (stage !== 'complete' || story.answers.length !== 3)) return;
        this.currentEvents = story.events;
        this.eventIndex = active ? index : 3;
        this.answers = story.answers;
        this.storyStage = stage;
        this.currentPath = stage === 'complete' && this.answers.filter(path => path === 'dark').length >= 2 ? 'dark' : 'light';
    }

    restorePractice(state, initialBest = 0) {
        if (!state || !validGrid(state.grid) || !validCount(state.score)) {
            this.newGame(initialBest);
            return;
        }
        this.resetBoard();
        this.grid = state.grid;
        this.score = state.score;
        this.bestScore = validCount(state.best) ? state.best : initialBest;
        this.previousState = validGrid(state.previous?.grid) && validCount(state.previous.score) ? state.previous : null;
        this.avadaCount = validCount(state.avada) ? state.avada : 0;
        this.patronusCount = validCount(state.patronus) ? state.patronus : 0;
        this.won = Boolean(state.won);
        this.merlin = Boolean(state.merlin);
        this.achievementsShown = new Set(Array.isArray(state.achievements) ? state.achievements : []);
        this.setReviveCounts();
        this.restoreStory(state.story);
        this.updateScore();
        this.render();
        this.updateBoardControls(!canMove(this.grid));
    }

    displayRank(data, restore, mergedLevels) {
        if (restore) {
            this.resetBoard();
            this.restoreStory(data.story);
        }
        this.bestScore = data.best;
        this.grid = data.game.grid;
        this.score = data.game.score;
        this.updateScore();
        this.render();
        if (restore) {
            this.updateBoardControls(data.game.over);
        } else {
            this.checkGameState(mergedLevels);
        }
    }

    updateBoardControls(over) {
        this.gameOver = over;
        this.gameOverElement.classList.toggle('show', over);
        this.undoBtn.disabled = this.mode !== 'practice' || !this.previousState;
        this.updateBestScore();
        if (over) {
            this.finalScoreElement.textContent = this.score;
            this.finalBestScoreElement.textContent = Math.max(this.score, this.bestScore);
            this.gameMessageElement.textContent = '魔法旅程结束!';
        }
    }

    showAchievement(level) {
        if (!ACHIEVEMENTS[level] || this.achievementsShown.has(level)) return;
        this.achievementsShown.add(level);

        const achievement = ACHIEVEMENTS[level];
        if (achievement) {
            this.isPaused = true;
            this.achievementIcon.textContent = achievement.icon;
            this.achievementTitle.textContent = achievement.title;
            this.achievementLevel.textContent = WIZARD_LEVELS[level];
            this.achievementDesc.textContent = achievement.desc;
            this.achievementPopup.classList.add('show');

            // 震动反馈
            if (navigator.vibrate) {
                navigator.vibrate([50, 50, 50]);
            }
        }
    }

    hideAchievement() {
        this.achievementPopup.classList.remove('show');
        this.isPaused = false;
    }

    addRandomTile() {
        const emptyCells = [];
        for (let r = 0; r < this.size; r++) {
            for (let c = 0; c < this.size; c++) {
                if (this.grid[r][c] === 0) {
                    emptyCells.push({ r, c });
                }
            }
        }

        if (emptyCells.length > 0) {
            const { r, c } = emptyCells[Math.floor(Math.random() * emptyCells.length)];
            this.grid[r][c] = Math.random() < 0.9 ? 2 : 4;
        }
    }

    render() {
        const cells = this.gridElement.children;
        for (let r = 0; r < this.size; r++) {
            for (let c = 0; c < this.size; c++) {
                const index = r * this.size + c;
                const value = this.grid[r][c];
                const cell = cells[index];

                // 清除之前的dark-path类和文字长度类
                cell.classList.remove('dark-path', 'long-text', 'medium-text');

                if (value === 0) {
                    cell.innerHTML = '';
                    cell.setAttribute('data-value', '0');
                } else {
                    // 根据当前路径显示正确的等级名称
                    let levelName;
                    if (this.currentPath === 'dark' && DARK_WIZARD_LEVELS[value]) {
                        levelName = DARK_WIZARD_LEVELS[value];
                        cell.classList.add('dark-path');
                    } else {
                        levelName = WIZARD_LEVELS[value] || String(value);
                    }
                    // 根据文字长度添加样式类
                    if (levelName.length >= 6) {
                        cell.classList.add('long-text');
                    } else if (levelName.length >= 4) {
                        cell.classList.add('medium-text');
                    }
                    cell.innerHTML = `<div class="level-number">${value}</div><div class="level-name">${levelName}</div>`;
                    cell.setAttribute('data-value', value);
                }
            }
        }
    }

    updateScore() {
        this.scoreElement.textContent = this.score;
        if (this.mode === 'practice' && this.score > this.bestScore) {
            this.bestScore = this.score;
            this.updateBestScore();
        }
    }

    updateBestScore() {
        this.bestScoreElement.textContent = this.bestScore;
    }

    checkGameState(mergedLevels = []) {
        const levels = [...new Set(mergedLevels)].sort((a, b) => b - a);
        if (levels.length && this.storyStage === 'question') {
            this.showNextEvent();
        } else if (levels.length && this.storyStage === 'result') {
            this.showResult(this.getChoice(this.answers[this.eventIndex]));
        } else if (!this.storyStage && levels[0] >= 1024) {
            this.startMagicEvents();
            this.online?.changed(true);
        } else if (!this.isPaused) {
            const level = levels.find(value => this.currentPath === 'light'
                ? ACHIEVEMENTS[value] && !this.achievementsShown.has(value)
                : DARK_ACHIEVEMENTS[value] && !this.achievementsShown.has('dark_' + value));
            if (this.currentPath === 'light') this.showAchievement(level);
            else this.showDarkAchievement(level);
        }
        if (levels.includes(32768) && !this.merlin) {
            this.merlin = true;
            this.gameMessageElement.textContent = this.currentPath === 'dark' ? '👑 梅林之约！黑暗之主！' : '✨ 梅林之约！魔法之巅！';
        } else if (!this.won && levels[0] >= 16384) {
            this.won = true;
            this.gameMessageElement.textContent = this.currentPath === 'dark' ? '☠ 最伟大的黑巫师！' : '⚡ 最伟大的白巫师！';
        }
        this.updateBoardControls(!canMove(this.grid));
    }

    startMagicEvents() {
        this.hideAchievement();
        this.currentEvents = getRandomEvents();
        this.eventIndex = 0;
        this.answers = [];
        this.showNextEvent();
    }

    showNextEvent() {
        this.storyStage = 'question';
        this.isPaused = true;
        const draw = this.currentEvents[this.eventIndex];
        const event = eventsById.get(draw.id);
        document.getElementById('event-title').textContent = event.title;
        document.getElementById('event-desc').textContent = event.description;
        document.getElementById('event-progress-num').textContent = this.eventIndex + 1;
        const choices = draw.reversed ? [...event.choices].reverse() : event.choices;
        const choicesContainer = document.getElementById('event-choices');
        choicesContainer.replaceChildren(...choices.map(choice => {
            const button = document.createElement('button');
            button.type = 'button';
            button.className = 'event-choice-btn';
            button.textContent = choice.text;
            button.addEventListener('click', () => {
                if (this.storyStage !== 'question') return;
                this.answers.push(choice.path);
                this.showResult(choice);
                this.online?.changed(true);
            });
            return button;
        }));
        this.eventPopup.classList.add('show');
    }

    getChoice(path) {
        return eventsById.get(this.currentEvents[this.eventIndex].id).choices.find(choice => choice.path === path);
    }

    showResult(choice) {
        this.storyStage = 'result';
        this.isPaused = true;
        this.eventPopup.classList.remove('show');
        const last = this.eventIndex === 2;
        const dark = this.answers.filter(path => path === 'dark').length >= 2;
        document.getElementById('result-icon').textContent = last ? (dark ? '🌑' : '🌕') : '🔮';
        document.getElementById('result-title').textContent = last ? (dark ? '黑暗路线' : '光明路线') : '抉择结果';
        document.getElementById('result-desc').textContent = choice.result;
        this.resultPopup.classList.toggle('dark-result', last && dark);
        this.resultPopup.classList.add('show');
    }

    hideResultAndContinue() {
        if (this.storyStage !== 'result') return;
        this.resultPopup.classList.remove('show', 'dark-result');
        this.eventIndex++;
        if (this.eventIndex < 3) {
            this.showNextEvent();
        } else {
            this.storyStage = 'complete';
            this.isPaused = false;
            if (this.answers.filter(path => path === 'dark').length >= 2) {
                this.currentPath = 'dark';
                this.render();
                this.showDarkAchievement(1024);
            } else {
                this.showAchievement(1024);
            }
        }
        this.online?.changed(true);
    }

    // 显示黑暗线成就
    showDarkAchievement(level) {
        if (!DARK_ACHIEVEMENTS[level] || this.achievementsShown.has('dark_' + level)) return;
        this.achievementsShown.add('dark_' + level);

        const achievement = DARK_ACHIEVEMENTS[level];
        if (achievement) {
            this.isPaused = true;
            this.achievementIcon.textContent = achievement.icon;
            this.achievementTitle.textContent = achievement.title;
            this.achievementLevel.textContent = DARK_WIZARD_LEVELS[level];
            this.achievementDesc.textContent = achievement.desc;
            this.achievementPopup.classList.add('show');

            // 震动反馈
            if (navigator.vibrate) {
                navigator.vibrate([50, 50, 50]);
            }
        }
    }

}

function validCount(value) {
    return Number.isSafeInteger(value) && value >= 0;
}

function validGrid(grid) {
    return Array.isArray(grid) && grid.length === 4 && grid.every(row =>
        Array.isArray(row) && row.length === 4 && row.every(value =>
            validCount(value) && (value === 0 || (value >= 2 && Number.isInteger(Math.log2(value))))));
}

if (pageMode === 'ranked' && !sessionStorage.getItem(tokenKey)) {
    location.replace('./index.html?play=ranked');
} else {
    const game = new HarryPotterGame();
    game.online = new OnlineGame(game);
    void game.online.init();
}
