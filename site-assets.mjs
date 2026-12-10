const pages = new Map([
    ['/', 'index.html'],
    ['/index.html', 'index.html'],
    ['/practice.html', 'game.html'],
    ['/ranked.html', 'game.html']
]);
const modules = new Set(['account', 'home', 'board', 'game', 'online', 'questions'].map(name => `/${name}.mjs`));

export function siteAsset(path) {
    const page = pages.get(path);
    if (page) return { file: page, type: 'text/html; charset=utf-8' };
    if (path === '/config.js' || modules.has(path)) {
        return { file: path.slice(1), type: 'text/javascript; charset=utf-8' };
    }
    return null;
}
