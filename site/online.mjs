const get = id => document.getElementById(id);
const tokenKey = 'hp2048-token';
const guestKey = 'hp2048-guest';
const modeKey = 'hp2048-mode';
const localHost = ['localhost', '127.0.0.1'].includes(location.hostname);
const base = (window.HP2048_API || '').replace(/\/$/, '');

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
        this.rankBusy = false;
        this.rank = null;
        this.practiceRevision = 0;
        this.storyRevision = 0;
        this.pending = null;
        this.inFlight = null;
        this.failed = null;
        this.saving = null;
        this.saveError = null;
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
        get('retry-save').addEventListener('click', () => this.retry());
        window.addEventListener('online', () => { if (this.saveError && this.saveError.status !== 409) this.retry(); });
        window.addEventListener('beforeunload', event => {
            if (!this.pending && !this.inFlight && !this.failed) return;
            event.preventDefault();
            event.returnValue = true;
        });
        this.loadGuest();
        this.updateAccount();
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
        this.status(this.name ? '正在载入云存档…' : '游客进度保存在本浏览器');
    }

    setSaveError(error = null) {
        this.saveError = error;
        const button = get('retry-save');
        button.hidden = !error;
        button.textContent = error?.status === 409 ? '载入云存档' : '重试保存';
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
        if (this.transitioning || this.rankBusy) return;
        this.transitioning = true;
        const ids = ['mode-practice', 'mode-ranked', 'new-game', 'try-again', 'logout'];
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
        const fields = new FormData(event.currentTarget);
        const mode = this.requestedMode === 'ranked' ? 'ranked' : 'practice';
        const action = event.submitter?.value === 'register' ? '/register' : '/login';
        const buttons = [...event.currentTarget.querySelectorAll('button[type="submit"]')];
        return this.transition(async () => {
            buttons.forEach(button => { button.disabled = true; });
            try {
                const previousName = this.name;
                const { name, token } = await this.api(action, { name: fields.get('name'), pin: fields.get('pin') });
                if (previousName && previousName !== name) this.clearQueue();
                this.token = token;
                this.name = name;
                sessionStorage.setItem(tokenKey, token);
                this.updateAccount();
                get('account-form').reset();
                this.authDialog.close();
                if (previousName === name && (this.failed || this.pending)) {
                    await this.flush();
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
            await this.flush();
            await this.enterMode(mode);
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
            if (!data.state) this.changed();
        } else {
            let data = await this.api('/ranked');
            if (!data.game) data = await this.api('/ranked/start', { revision: data.revision });
            this.setMode(mode);
            this.rank = data;
            this.accountLoadFailed = false;
            this.restoreRank(data);
        }
        if (!this.saving) this.status(mode === 'ranked' ? '云存档已同步 · 技能与悔棋停用' : '云存档已同步');
    }

    async logout() {
        await this.transition(async () => {
            await this.flush();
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
        this.accountLoadFailed = false;
        this.clearQueue();
        this.loadGuest();
        this.updateAccount();
    }

    restart() {
        if (this.accountLoadFailed) return this.chooseMode(this.game.mode);
        return this.transition(async () => {
            if (this.game.mode === 'practice') {
                this.game.newGame();
                this.changed();
                return;
            }
            await this.flush();
            const data = await this.api('/ranked/start', { revision: this.rank.revision });
            this.rank = data;
            this.restoreRank(data);
            this.status(data.conflict ? '已同步另一页面的对局，请再次点击重新开始。' : '新对局已保存');
        });
    }

    async move(direction) {
        if (this.rankBusy || this.transitioning || this.accountLoadFailed) return;
        this.rankBusy = true;
        try {
            const before = this.rank.revision;
            const data = await this.api('/ranked/move', { direction, revision: before });
            this.rank = data;
            if (data.conflict) this.restoreRank(data);
            else if (data.revision !== before) this.game.displayRank(data, false);
            if (data.conflict) this.status('已同步另一页面的对局');
            else if (!this.saveError && !this.saving) this.status(data.game.over ? '本局成绩已结算' : '云存档已保存 · 技能与悔棋停用');
        } catch (error) {
            if (error.status === 401) {
                this.openAccount('ranked', '登录已过期，请重新登录。');
            } else {
                try {
                    this.rank = await this.api('/ranked');
                    this.restoreRank(this.rank);
                    this.status('已重新同步云端棋盘');
                } catch {
                    this.status(error.message);
                }
            }
        } finally {
            this.rankBusy = false;
        }
    }

    restoreRank(data) {
        this.storyRevision = data.storyRevision;
        this.game.displayRank(data, true);
    }

    changed(storyOnly = false) {
        if (this.accountLoadFailed) return;
        if (!this.name) {
            if (this.game.mode === 'practice') localStorage.setItem(guestKey, JSON.stringify(this.game.snapshot()));
            return;
        }
        if (this.game.mode === 'ranked') {
            if (!storyOnly) return;
            this.pending = { path: '/ranked/story', data: { id: this.rank.game.id, story: structuredClone(this.game.story()), writeId: crypto.randomUUID() } };
        } else {
            this.pending = { path: '/practice', data: { state: structuredClone(this.game.snapshot()), writeId: crypto.randomUUID() } };
        }
        if (!this.saveError) this.startSaving();
    }

    startSaving() {
        if (this.saving || (!this.pending && !this.failed)) return;
        this.saving = this.saveQueued().finally(() => { this.saving = null; });
    }

    async saveQueued() {
        this.status('正在保存…');
        while (this.pending || this.failed) {
            const entry = this.failed || this.pending;
            if (entry === this.pending) this.pending = null;
            this.failed = null;
            this.inFlight = entry;
            const practice = entry.path === '/practice';
            entry.data.revision ??= practice ? this.practiceRevision : this.storyRevision;
            try {
                const result = await this.api(entry.path, entry.data);
                if (practice) this.practiceRevision = result.revision;
                else this.storyRevision = result.revision;
            } catch (error) {
                this.failed = entry;
                this.setSaveError(error);
                this.status(error.message);
                return;
            } finally {
                this.inFlight = null;
            }
        }
        this.setSaveError();
        this.status(this.game.mode === 'ranked' ? '云存档已保存 · 技能与悔棋停用' : '云存档已保存');
    }

    async flush() {
        if (this.saveError?.status === 409) throw this.saveError;
        if (!this.saving) this.startSaving();
        if (this.saving) await this.saving;
        if (this.saveError) throw this.saveError;
    }

    async retry() {
        return this.transition(async () => {
            if (this.saveError?.status === 409) {
                if (!window.confirm('载入云存档会舍弃此页面未保存的进度。继续吗？')) return;
                await this.enterMode(this.game.mode);
                this.clearQueue();
                return;
            }
            await this.flush();
        });
    }

    clearQueue() {
        this.pending = null;
        this.failed = null;
        this.setSaveError();
    }

    async showLeaderboard() {
        const list = get('leaderboard-entries');
        const message = get('leaderboard-message');
        list.replaceChildren();
        message.textContent = '正在载入…';
        if (!this.leaderDialog.open) this.leaderDialog.showModal();
        try {
            const { entries } = await this.api('/leaderboard');
            const items = entries.map(({ name, score }) => {
                const item = document.createElement('li');
                item.textContent = name + ' · ' + score.toLocaleString('zh-CN');
                return item;
            });
            list.replaceChildren(...items);
            message.textContent = entries.length ? '' : '暂无已结束的排行对局。';
        } catch (error) {
            message.textContent = error.message;
        }
    }
}
