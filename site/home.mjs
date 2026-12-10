import { requestGame, tokenKey } from './account.mjs';

const get = id => document.getElementById(id);
const dialog = get('account-dialog');
const form = get('account-form');
const rankedLink = get('enter-ranked');
let goToRanked = new URLSearchParams(location.search).get('play') === 'ranked';
let busy = false;

function showAccount(name = '') {
    get('account-name').textContent = name;
    get('account-name').hidden = !name;
    get('open-account').hidden = Boolean(name);
    get('logout').hidden = !name;
}

function openAccount(ranked = false) {
    goToRanked = ranked;
    get('account-message').textContent = ranked ? '登录后即可进入竞技场版。' : '';
    if (!dialog.open) dialog.showModal();
}

get('open-account').addEventListener('click', () => openAccount());
get('close-account').addEventListener('click', () => { if (!busy) dialog.close(); });
dialog.addEventListener('cancel', event => { if (busy) event.preventDefault(); });
rankedLink.addEventListener('click', event => {
    if (sessionStorage.getItem(tokenKey) || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    openAccount(true);
});

form.addEventListener('submit', async event => {
    event.preventDefault();
    if (busy) return;
    busy = true;
    const buttons = Array.from(form.querySelectorAll('button'));
    buttons.forEach(button => { button.disabled = true; });
    get('account-message').textContent = '正在验证账号…';
    try {
        const action = event.submitter?.value === 'register' ? '/register' : '/login';
        const { name, token } = await requestGame(action, Object.fromEntries(new FormData(form)));
        sessionStorage.setItem(tokenKey, token);
        showAccount(name);
        get('home-status').textContent = '';
        form.reset();
        dialog.close();
        if (goToRanked) location.assign(rankedLink.href);
    } catch (error) {
        get('account-message').textContent = error.message;
    } finally {
        busy = false;
        buttons.forEach(button => { button.disabled = false; });
    }
});

get('logout').addEventListener('click', async event => {
    const button = event.currentTarget;
    button.disabled = true;
    try {
        await requestGame('/logout', {}, sessionStorage.getItem(tokenKey));
        sessionStorage.removeItem(tokenKey);
        showAccount();
        get('home-status').textContent = '';
    } catch (error) {
        if (error.status === 401) {
            sessionStorage.removeItem(tokenKey);
            showAccount();
        } else {
            get('home-status').textContent = error.message;
        }
    } finally {
        button.disabled = false;
    }
});

async function restoreAccount() {
    const token = sessionStorage.getItem(tokenKey);
    if (!token) {
        if (goToRanked) openAccount(true);
        return;
    }
    try {
        const { name } = await requestGame('/me', undefined, token);
        if (sessionStorage.getItem(tokenKey) !== token) return;
        showAccount(name);
        if (goToRanked && !dialog.open) location.replace(rankedLink.href);
    } catch (error) {
        if (sessionStorage.getItem(tokenKey) !== token) return;
        if (error.status === 401) {
            sessionStorage.removeItem(tokenKey);
            showAccount();
            if (goToRanked) openAccount(true);
        } else {
            get('home-status').textContent = error.message;
        }
    }
}

void restoreAccount();
window.addEventListener('pageshow', event => {
    if (event.persisted) {
        showAccount();
        void restoreAccount();
    }
});
