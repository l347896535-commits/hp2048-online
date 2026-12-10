import { directions, moveBoard } from './board.mjs';

const get = id => document.getElementById(id);
const tokenKey = 'hp2048-token';
const guestKey = 'hp2048-guest';
const modeKey = 'hp2048-mode';
const localHost = ['localhost', '127.0.0.1'].includes(location.hostname);
const base = (window.HP2048_API || '').replace(/\/$/, '');
const paths = {
    dark: { label: '黑暗路线', first: '最伟大的黑魔王', title: '黑巫师' },
    light: { label: '光明路线', first: '最伟大的白巫师', title: '白巫师' }
};

function pathAchievement(path, place) {
    if (place === 1) return paths[path].first;
    const digits = '零一二三四五六七八九';
    const tens = Math.floor(place / 10);
    const ones = place % 10;
    const ordinal = tens === 0 ? digits[ones]
        : (tens === 1 ? '' : digits[tens]) + '十' + (ones ? digits[ones] : '');
    return `第${ordinal}伟大的${paths[path].title}`;
}

function readGuest() {
    try {
        return JSON.parse(localStorage.getItem(guestKey));
    } catch {
        return null;
    }
}

export class OnlineGame {
    constructor(game) {
        this.game = game;
        this.name = '';
        this.token = sessionStorage.getItem(tokenKey) || '';
        this.transitioning = false;
        this.rank = null;
        this.rankMoves = '';
        this.practiceRevision = 0;
        this.editVersion = 0;
        this.savedVersion = 0;
        this.saveAttempt = null;
        this.finishAttempt = null;
        this.authDialog = get('account-dialog');
        this.leaderDialog = get('leaderboard-dialog');
    }

    get blocked() {
        return this.transitioning || this.accountLoadFailed;
    }

    async init() {
        get('mode-practice').addEventListener('click', () => this.chooseMode('practice'));
        get('mode-ranked').addEventListener('click', () => this.chooseMode('ranked'));
        get('open-account').addEventListener('click', () => this.openAccount());
        get('close-account').addEventListener('click', () => { if (!this.transitioning) this.authDialog.close(); });
        get('close-leaderboard').addEventListener('click', () => this.leaderDialog.close());
        get('open-leaderboard').addEventListener('click', () => this.showLeaderboard());
        get('account-form').addEventListener('submit', event => this.auth(event));
        this.authDialog.addEventListener('cancel', event => { if (this.transitioning) event.preventDefault(); });
        get('logout').addEventListener('click', () => this.logout());
        get('save-game').addEventListener('click', () => this.save());
        get('load-game').addEventListener('click', () => this.load());
        get('retry-finish').addEventListener('click', () => this.finish());
        window.addEventListener('online', () => {
            if (!get('retry-finish').hidden) void this.finish();
        });
        window.addEventListener('beforeunload', event => {
            if (!this.dirty) return;
            event.preventDefault();
            event.returnValue = true;
        });
        this.loadGuest();
        this.updateAccount();
        void this.fetchLeaderboard().catch(() => {});
        if (!this.token) return;
        await this.transition(async () => {
            try {
                const { name } = await this.api('/me');
                this.name = name;
                this.updateAccount();
                await this.enterMode(sessionStorage.getItem(modeKey) === 'ranked' ? 'ranked' : 'practice');
            } catch (error) {
                if (error.status === 401) this.forgetAccount();
                else if (this.name) this.accountLoadFailed = true;
                this.status(error.message);
            }
        });
    }

    loadGuest() {
        this.setMode('practice');
        const best = Number(localStorage.getItem('bestScoreWizardMobile')) || 0;
        this.game.restorePractice(readGuest(), best);
    }

    setMode(mode) {
        this.game.mode = mode;
        this.game.gridContainer.closest('.game-container').classList.toggle('ranked-mode', mode === 'ranked');
        get('mode-practice').setAttribute('aria-pressed', mode === 'practice');
        get('mode-ranked').setAttribute('aria-pressed', mode === 'ranked');
        if (this.name) sessionStorage.setItem(modeKey, mode);
    }

    status(message) {
        get('online-status').textContent = message;
    }

    updateAccount() {
        get('account-name').textContent = this.name || '游客';
        get('open-account').hidden = Boolean(this.name);
        get('logout').hidden = !this.name;
        this.status(this.name ? '正在载入云存档…' : '点击存档将进度保存在本浏览器');
    }

    get dirty() {
        return this.editVersion !== this.savedVersion;
    }

    canDiscard() {
        return !this.dirty || window.confirm('当前进度尚未存档，确定继续？');
    }

    resetSaveState() {
        this.savedVersion = this.editVersion;
        this.saveAttempt = null;
        this.finishAttempt = null;
        get('retry-finish').hidden = true;
    }

    async api(path, body) {
        if (!base && !localHost) throw new Error('在线服务尚未部署。');
        const headers = {};
        if (this.token) headers.Authorization = 'Bearer ' + this.token;
        if (body !== undefined) headers['Content-Type'] = 'application/json';
        let response;
        try {
            response = await fetch(base + '/api' + path, {
                method: body === undefined ? 'GET' : 'POST',
                headers,
                body: body === undefined ? undefined : JSON.stringify(body),
                keepalive: body !== undefined,
                signal: AbortSignal.timeout(12000)
            });
        } catch {
            throw new Error('连接失败，请检查网络后重试。');
        }
        const data = await response.json().catch(() => ({}));
        if (!response.ok) {
            const error = new Error(data.error || '服务暂时不可用，请稍后重试。');
            error.status = response.status;
            throw error;
        }
        return data;
    }

    async transition(action) {
        if (this.transitioning) return;
        this.transitioning = true;
        const ids = ['mode-practice', 'mode-ranked', 'new-game', 'try-again', 'logout', 'save-game', 'load-game'];
        ids.forEach(id => { get(id).disabled = true; });
        try {
            await action();
        } catch (error) {
            this.status(error.message);
            if (error.status === 401 && this.name) this.openAccount(this.game.mode, '登录已过期，请重新登录。');
        } finally {
            this.transitioning = false;
            ids.forEach(id => { get(id).disabled = false; });
        }
    }

    openAccount(mode = 'practice', message = '') {
        this.requestedMode = mode;
        get('account-message').textContent = message;
        if (!this.authDialog.open) this.authDialog.showModal();
    }

    auth(event) {
        event.preventDefault();
        if (!this.name && !this.canDiscard()) return;
        const fields = new FormData(event.currentTarget);
        const mode = this.requestedMode === 'ranked' ? 'ranked' : 'practice';
        const action = event.submitter?.value === 'register' ? '/register' : '/login';
        const buttons = [...event.currentTarget.querySelectorAll('button[type="submit"]')];
        return this.transition(async () => {
            buttons.forEach(button => { button.disabled = true; });
            try {
                const previousName = this.name;
                const { name, token } = await this.api(action, { name: fields.get('name'), pin: fields.get('pin') });
                this.token = token;
                this.name = name;
                sessionStorage.setItem(tokenKey, token);
                this.updateAccount();
                get('account-form').reset();
                this.authDialog.close();
                if (previousName === name && this.dirty && mode === this.game.mode && !this.accountLoadFailed) {
                    this.status('已登录，当前进度尚未存档。');
                } else {
                    try {
                        await this.enterMode(mode);
                    } catch (error) {
                        this.accountLoadFailed = true;
                        this.status(error.message + ' 点击模式名称可重新载入。');
                    }
                }
            } catch (error) {
                if (this.authDialog.open) get('account-message').textContent = error.message;
                else this.status(error.message);
            } finally {
                buttons.forEach(button => { button.disabled = false; });
            }
        });
    }

    chooseMode(mode) {
        if (!this.name) {
            if (mode === 'ranked') this.openAccount('ranked', '登录后即可进入排行版。');
            return;
        }
        return this.transition(async () => {
            if (this.canDiscard()) await this.enterMode(mode);
        });
    }

    async enterMode(mode) {
        this.status('正在载入云存档…');
        if (mode === 'practice') {
            const data = await this.api('/practice');
            this.practiceRevision = data.revision;
            this.setMode(mode);
            this.game.restorePractice(data.state);
            this.accountLoadFailed = false;
        } else {
            const data = await this.api('/ranked/resume', {});
            this.setMode(mode);
            this.rank = data;
            this.accountLoadFailed = false;
            this.restoreRank(data);
        }
        this.resetSaveState();
        this.status(mode === 'ranked' ? '排行版 · 点击存档保留当前棋盘' : '点击存档保留当前进度');
    }

    load() {
        return this.transition(async () => {
            if (!this.canDiscard()) return;
            if (this.name) {
                await this.enterMode(this.game.mode);
            } else {
                this.loadGuest();
                this.resetSaveState();
                this.status('已载入本浏览器的进度');
            }
        });
    }

    async logout() {
        await this.transition(async () => {
            if (!this.canDiscard()) return;
            try {
                await this.api('/logout', {});
            } catch (error) {
                if (error.status !== 401) throw error;
            }
            this.forgetAccount();
        });
    }

    forgetAccount() {
        sessionStorage.removeItem(tokenKey);
        sessionStorage.removeItem(modeKey);
        this.name = '';
        this.token = '';
        this.rank = null;
        this.rankMoves = '';
        this.accountLoadFailed = false;
        this.resetSaveState();
        this.loadGuest();
        this.updateAccount();
    }

    restart() {
        if (this.accountLoadFailed) return this.chooseMode(this.game.mode);
        return this.transition(async () => {
            if (!this.canDiscard()) return;
            if (this.game.mode === 'practice') {
                this.game.newGame();
                this.changed();
                return;
            }
            const data = await this.api('/ranked/start', { revision: this.rank.revision });
            this.rank = data;
            this.restoreRank(data);
            this.resetSaveState();
            if (!data.conflict) this.changed();
            else this.status('已同步另一页面的对局，请再次点击重新开始。');
        });
    }

    move(direction) {
        if (this.blocked || this.game.isPaused || !this.rank?.game || this.rank.game.over) return;
        if (this.rankMoves.length >= 5000) {
            this.status('请先存档，再继续走棋。');
            return;
        }
        const game = moveBoard(this.rank.game, direction);
        if (!game) return;
        this.rankMoves += directions.indexOf(direction);
        this.rank = { ...this.rank, game };
        this.game.displayRank(this.rank, false);
        this.changed();
        if (game.over) void this.finish();
    }

    restoreRank(data) {
        this.rankMoves = '';
        this.game.displayRank(data, true);
    }

    changed() {
        if (this.accountLoadFailed) return;
        this.editVersion++;
        this.status('尚未存档');
    }

    applyRankCommit(result, moveCount) {
        this.rankMoves = this.rankMoves.slice(moveCount);
        this.rank = { ...this.rank, revision: result.revision, best: result.best };
        this.game.bestScore = result.best;
        this.game.updateBestScore();
        if (this.rank.game.over && !this.rankMoves) void this.fetchLeaderboard().catch(() => {});
    }

    finish() {
        return this.transition(async () => {
            if (!this.rank?.game.over || this.game.mode !== 'ranked') return;
            const retry = get('retry-finish');
            retry.hidden = true;
            this.status('正在结算排行成绩…');
            try {
                if (this.saveAttempt) {
                    const pending = this.saveAttempt;
                    const saved = await this.api('/ranked/save', pending.body);
                    this.applyRankCommit(saved, pending.body.moves.length);
                    this.savedVersion = pending.version;
                    this.saveAttempt = null;
                }
                const attempt = this.finishAttempt ?? {
                    revision: this.rank.revision,
                    moves: this.rankMoves,
                    story: structuredClone(this.game.story()),
                    writeId: crypto.randomUUID()
                };
                this.finishAttempt = attempt;
                const result = await this.api('/ranked/finish', attempt);
                this.applyRankCommit(result, attempt.moves.length);
                this.finishAttempt = null;
                this.status('排行成绩已结算 · 棋盘尚未存档');
            } catch (error) {
                retry.hidden = false;
                throw error;
            }
        });
    }

    save() {
        return this.transition(async () => {
            if (this.accountLoadFailed) return;
            const version = this.editVersion;
            if (!this.name) {
                localStorage.setItem(guestKey, JSON.stringify(this.game.snapshot()));
                this.savedVersion = version;
                this.status('已保存到本浏览器');
                return;
            }

            const ranked = this.game.mode === 'ranked';
            const attempt = this.saveAttempt ?? {
                version,
                body: {
                    ...(ranked
                        ? { revision: this.rank.revision, moves: this.rankMoves, story: structuredClone(this.game.story()) }
                        : { revision: this.practiceRevision, state: structuredClone(this.game.snapshot()) }),
                    writeId: crypto.randomUUID()
                }
            };
            this.saveAttempt = attempt;
            this.status('正在保存…');
            const result = await this.api(ranked ? '/ranked/save' : '/practice', attempt.body);
            if (ranked) {
                this.applyRankCommit(result, attempt.body.moves.length);
                if (this.rank.game.over && !this.rankMoves) {
                    this.finishAttempt = null;
                    get('retry-finish').hidden = true;
                }
            } else {
                this.practiceRevision = result.revision;
            }
            this.savedVersion = attempt.version;
            this.saveAttempt = null;
            this.status(this.dirty ? '上一次存档已确认，当前进度尚未存档' : '云存档已保存');
        });
    }

    fetchLeaderboard() {
        this.leaderboardRequest ??= this.api('/leaderboard').then(({ entries }) => {
            const path = entries[0]?.path;
            const theme = path === 'dark' || path === 'light' ? path : 'neutral';
            this.leaderDialog.dataset.leaderTheme = theme;
            this.game.gridContainer.dataset.leaderTheme = theme;
            return entries;
        }).finally(() => { this.leaderboardRequest = null; });
        return this.leaderboardRequest;
    }

    async showLeaderboard() {
        const list = get('leaderboard-entries');
        const message = get('leaderboard-message');
        list.replaceChildren();
        message.textContent = '正在载入…';
        if (!this.leaderDialog.open) this.leaderDialog.showModal();
        try {
            const entries = await this.fetchLeaderboard();
            const pathPlaces = { dark: 0, light: 0 };
            const items = entries.map(({ name, score, path }, index) => {
                const numberedPath = path === 'dark' || path === 'light';
                const item = document.createElement('li');
                item.className = 'leaderboard-entry';
                if (numberedPath) item.dataset.path = path;
                const position = document.createElement('span');
                position.className = 'leaderboard-position';
                position.textContent = String(index + 1);
                const player = document.createElement('div');
                player.className = 'leaderboard-player';
                const playerName = document.createElement('strong');
                playerName.textContent = name;
                const achievement = document.createElement('span');
                achievement.className = 'leaderboard-achievement';
                achievement.textContent = numberedPath
                    ? pathAchievement(path, ++pathPlaces[path])
                    : '路线未记录';
                if (numberedPath) achievement.title = paths[path].label;
                player.append(playerName, achievement);
                const points = document.createElement('strong');
                points.className = 'leaderboard-points';
                points.textContent = score.toLocaleString('zh-CN');
                item.append(position, player, points);
                return item;
            });
            list.replaceChildren(...items);
            message.textContent = entries.length ? '' : '暂无已结束的排行对局。';
        } catch (error) {
            message.textContent = error.message;
        }
    }
}
