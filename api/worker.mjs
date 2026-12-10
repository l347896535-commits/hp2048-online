import { directions, moveBoard, newBoard } from '../site/board.mjs';

const encoder = new TextEncoder();
const namePattern = /^(?=[A-Za-z0-9]*[A-Za-z])[A-Za-z0-9]{2,24}$/;
const sessionLifetime = 7 * 24 * 60 * 60 * 1000;
const hex = value => Array.from(new Uint8Array(value), byte => byte.toString(16).padStart(2, '0')).join('');
const randomHex = size => hex(crypto.getRandomValues(new Uint8Array(size)));
const digest = async text => hex(await crypto.subtle.digest('SHA-256', encoder.encode(text)));

class HttpError extends Error {
    constructor(status, message) {
        super(message);
        this.status = status;
    }
}

async function keyedHash(secret, text) {
    const key = await crypto.subtle.importKey('raw', encoder.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
    return hex(await crypto.subtle.sign('HMAC', key, encoder.encode(text)));
}

function equal(a, b) {
    let difference = 0;
    for (let i = 0; i < a.length; i++) difference |= a.charCodeAt(i) ^ b.charCodeAt(i);
    return a.length === b.length && difference === 0;
}

async function limit(db, key, max, milliseconds) {
    const now = Date.now();
    const row = await db.prepare(`
        INSERT INTO limits VALUES (?, ?, 1)
        ON CONFLICT(key) DO UPDATE SET
            attempts = CASE WHEN until_at <= ? THEN 1 ELSE attempts + 1 END,
            until_at = CASE WHEN until_at <= ? THEN excluded.until_at ELSE until_at END
        WHERE until_at <= ? OR attempts < ?
        RETURNING attempts
    `).bind(key, now + milliseconds, now, now, now, max).first();
    if (!row) throw new HttpError(429, '尝试次数过多，请稍后再试。');
}

async function authenticate(request, env, body, register) {
    if (!env.PIN_SECRET || env.PIN_SECRET.length < 32) {
        throw new HttpError(503, '账号服务尚未配置。');
    }
    const { name, pin } = body;
    if (typeof name !== 'string' || !namePattern.test(name) || typeof pin !== 'string' || !/^\d{4}$/.test(pin)) {
        throw new HttpError(400, '名称须为 2–24 位英文字母或数字，至少含一个字母。密码须为四位数字。');
    }
    const db = env.DB;
    const username = name.toLowerCase();
    const action = register ? 'register' : 'login';
    const ip = request.headers.get('CF-Connecting-IP') ?? 'local';
    const address = await keyedHash(env.PIN_SECRET, 'ip:' + ip);
    await limit(db, action + ':ip:' + address, register ? 12 : 40, 15 * 60 * 1000);
    if (register) {
        const salt = randomHex(16);
        const hash = await keyedHash(env.PIN_SECRET, `pin:${username}:${salt}:${pin}`);
        const created = await db.prepare('INSERT INTO users VALUES (?, ?, ?, ?) ON CONFLICT DO NOTHING RETURNING username')
            .bind(username, name, salt, hash).first();
        if (!created) throw new HttpError(409, '这个名称已被使用。');
    } else {
        await limit(db, 'login:name:' + username, 5, 30 * 60 * 1000);
        const user = await db.prepare('SELECT * FROM users WHERE username = ?').bind(username).first();
        const hash = await keyedHash(env.PIN_SECRET, `pin:${username}:${user?.salt ?? 'missing'}:${pin}`);
        if (!user || !equal(hash, user.pin_digest)) throw new HttpError(401, '名称或密码不正确。');
        await db.prepare('DELETE FROM limits WHERE key = ?').bind('login:name:' + username).run();
    }
    const token = randomHex(32);
    const tokenHash = await digest(token);
    await db.prepare('INSERT INTO sessions VALUES (?, ?, ?)').bind(tokenHash, username, Date.now() + sessionLifetime).run();
    const user = await db.prepare('SELECT name FROM users WHERE username = ?').bind(username).first();
    return { name: user.name, token };
}

async function session(request, db, includeRank = false) {
    const match = request.headers.get('Authorization')?.match(/^Bearer ([a-f0-9]{64})$/);
    if (!match) throw new HttpError(401, '请先登录。');
    const tokenHash = await digest(match[1]);
    const user = await db.prepare(`
        SELECT users.username, users.name${includeRank ? ', ranked.board, ranked.revision, ranked.story, ranked.story_revision, ranked.best, ranked.best_at, ranked.best_path' : ''}
        FROM sessions JOIN users USING (username)
        ${includeRank ? 'LEFT JOIN ranked ON ranked.username = users.username' : ''}
        WHERE token_hash = ? AND expires > ?
    `).bind(tokenHash, Date.now()).first();
    if (!user) throw new HttpError(401, '登录已过期，请重新登录。');
    return { ...user, tokenHash };
}

async function getRank(db, username) {
    return db.prepare('SELECT * FROM ranked WHERE username = ?').bind(username).first();
}

function rankView(row) {
    return {
        game: row && JSON.parse(row.board),
        revision: row?.revision ?? 0,
        best: row?.best ?? 0,
        storyRevision: row?.story_revision ?? 0,
        story: row?.story ? JSON.parse(row.story) : null
    };
}

async function rankAction(db, user, body, action, current = undefined) {
    if (current === undefined) current = await getRank(db, user.username);
    if (body.revision !== (current?.revision ?? 0)) return { ...rankView(current), conflict: true };
    const previous = current && JSON.parse(current.board);
    let game;
    if (action === 'start') {
        game = newBoard();
    } else {
        if (!directions.includes(body.direction)) throw new HttpError(400, '无效的移动方向。');
        if (!previous || previous.over) return rankView(current);
        game = moveBoard(previous, body.direction);
        if (!game) return rankView(current);
    }

    const board = JSON.stringify(game);
    const best = current?.best ?? 0;
    const improved = game.over && game.score > best;
    const bestPath = improved ? completedPath(body, current.story) : current?.best_path;
    let changed;
    if (current) {
        changed = await db.prepare(`
            UPDATE ranked SET run_id = ?1, board = ?2, revision = revision + 1,
                story = CASE WHEN run_id = ?1 THEN story ELSE NULL END,
                story_revision = CASE WHEN run_id = ?1 THEN story_revision ELSE 0 END,
                story_write = CASE WHEN run_id = ?1 THEN story_write ELSE NULL END,
                best = ?, best_at = ?, best_path = ?
            WHERE username = ? AND revision = ? RETURNING *
        `).bind(game.id, board, improved ? game.score : best,
            improved ? Date.now() : current.best_at, bestPath, user.username, body.revision).first();
    } else {
        changed = await db.prepare(`
            INSERT INTO ranked(username, board, run_id, revision)
            VALUES (?, ?, ?, 1) ON CONFLICT DO NOTHING RETURNING *
        `).bind(user.username, board, game.id).first();
    }
    return changed ? rankView(changed) : { ...rankView(await getRank(db, user.username)), conflict: true };
}

function completedPath(body, savedStory) {
    const story = savedStory ? JSON.parse(savedStory) : null;
    const answers = body.answers ?? (story?.stage === 'complete' ? story.answers : null);
    if (Array.isArray(answers) && answers.length === 3 &&
        answers.every(answer => answer === 'dark' || answer === 'light')) {
        return answers.filter(answer => answer === 'dark').length >= 2 ? 'dark' : 'light';
    }
    return 'light';
}

async function saveRankCheckpoint(db, user, body, finish = false) {
    const { revision, story, writeId } = body;
    if (!Number.isSafeInteger(revision) || (story !== null && !object(story)) ||
        typeof writeId !== 'string' || !/^[a-f0-9-]{36}$/.test(writeId)) {
        throw new HttpError(400, '排行存档格式不正确。');
    }
    if (finish || body.moves !== undefined) return saveRankMoves(db, user, body, finish);
    const saved = await db.prepare(`
        INSERT INTO ranked_checkpoints (username, board, story, write_id)
        SELECT username, board, ?, ? FROM ranked WHERE username = ? AND revision = ?
        ON CONFLICT(username) DO UPDATE SET board = excluded.board, story = excluded.story, write_id = excluded.write_id
        RETURNING write_id
    `).bind(story === null ? null : JSON.stringify(story), writeId, user.username, revision).first();
    if (!saved) {
        const prior = await db.prepare('SELECT write_id FROM ranked_checkpoints WHERE username = ? AND write_id = ?')
            .bind(user.username, writeId).first();
        if (!prior) throw new HttpError(409, '排行棋盘已更新，请载入存档后再试。');
    }
    return { saved: true };
}

async function saveRankMoves(db, user, { revision, story, writeId, moves }, finish) {
    if (typeof moves !== 'string' || moves.length > 5000 || /[^0-3]/.test(moves)) {
        throw new HttpError(400, '排行走棋记录格式不正确。');
    }
    const current = await getRank(db, user.username);
    if (current?.revision !== revision) {
        const prior = finish
            ? current?.story_write === writeId
            : await db.prepare('SELECT write_id FROM ranked_checkpoints WHERE username = ? AND write_id = ?')
                .bind(user.username, writeId).first();
        if (prior) return { saved: true, revision: revision + 1, best: current.best };
        throw new HttpError(409, '排行棋盘已更新，请载入存档后再试。');
    }

    let game = JSON.parse(current.board);
    for (const move of moves) {
        const next = !game.over && moveBoard(game, directions[Number(move)]);
        if (!next) throw new HttpError(400, '走棋记录与存档不符，请重新读档。');
        game = next;
    }
    if (finish && !game.over) throw new HttpError(400, '排行对局尚未结束。');
    const savedStory = story === null ? null : JSON.stringify(story);
    const improved = game.over && game.score > current.best;
    const best = improved ? game.score : current.best;
    const update = db.prepare(`
            UPDATE ranked SET board = ?, revision = revision + 1, story = ?, story_write = ?,
                story_revision = story_revision + 1, best = ?, best_at = ?, best_path = ?
            WHERE username = ? AND revision = ?
            RETURNING revision
        `).bind(JSON.stringify(game), savedStory, writeId, best,
            improved ? Date.now() : current.best_at,
            improved ? completedPath({}, savedStory) : current.best_path, user.username, revision);
    if (finish) {
        if (!await update.first()) throw new HttpError(409, '排行棋盘已更新，成绩未能结算。');
        return { revision: revision + 1, best };
    }
    const [updated] = await db.batch([
        update,
        db.prepare(`
            INSERT INTO ranked_checkpoints (username, board, story, write_id)
            SELECT username, board, story, story_write FROM ranked WHERE username = ? AND story_write = ?
            ON CONFLICT(username) DO UPDATE SET board = excluded.board, story = excluded.story, write_id = excluded.write_id
        `).bind(user.username, writeId)
    ]);
    if (!updated.results.length) throw new HttpError(409, '排行棋盘已更新，请重新存档或读档。');
    return { saved: true, revision: revision + 1, best };
}

async function resumeRank(db, user) {
    const restored = await db.prepare(`
        UPDATE ranked SET
            board = checkpoint.board,
            run_id = json_extract(checkpoint.board, '$.id'),
            story = checkpoint.story,
            story_write = NULL,
            story_revision = ranked.story_revision + 1,
            revision = ranked.revision + 1
        FROM ranked_checkpoints AS checkpoint
        WHERE ranked.username = ? AND checkpoint.username = ranked.username
        RETURNING *
    `).bind(user.username).first();
    if (restored) return rankView(restored);
    const active = await getRank(db, user.username);
    return rankAction(db, user, { revision: active?.revision ?? 0 }, 'start', active);
}

async function writeSave(db, user, body) {
    if (!Number.isSafeInteger(body.revision) || body.revision < 0 || !object(body.state) ||
        typeof body.writeId !== 'string' || !/^[a-f0-9-]{36}$/.test(body.writeId)) {
        throw new HttpError(400, '存档格式不正确。');
    }
    const state = JSON.stringify(body.state);
    let row;
    if (body.revision === 0) {
        row = await db.prepare('INSERT INTO practice VALUES (?, 1, ?, ?) ON CONFLICT DO NOTHING RETURNING revision')
            .bind(user.username, state, body.writeId).first();
    } else {
        row = await db.prepare('UPDATE practice SET state = ?, write_id = ?, revision = revision + 1 WHERE username = ? AND revision = ? RETURNING revision')
            .bind(state, body.writeId, user.username, body.revision).first();
    }
    if (!row) {
        row = await db.prepare('SELECT revision FROM practice WHERE username = ? AND write_id = ?')
            .bind(user.username, body.writeId).first();
    }
    if (!row) throw new HttpError(409, '此存档已在另一个页面更新，请重新载入存档。');
    return row;
}

function object(value) {
    return value && typeof value === 'object' && !Array.isArray(value);
}

async function readBody(request) {
    const reader = request.body?.getReader();
    if (!reader) throw new HttpError(400, '请求内容为空。');
    const decoder = new TextDecoder();
    let size = 0;
    let raw = '';
    while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        size += value.byteLength;
        if (size > 12_000) {
            await reader.cancel();
            throw new HttpError(413, '请求内容过长。');
        }
        raw += decoder.decode(value, { stream: true });
    }
    try {
        const body = JSON.parse(raw + decoder.decode());
        if (object(body)) return body;
    } catch {
        // Return the same message for invalid JSON and invalid root types.
    }
    throw new HttpError(400, '请求格式不正确。');
}

async function dispatch(request, env, pathname) {
    const db = env.DB;
    const route = request.method + ' ' + pathname;
    if (route === 'GET /api/leaderboard') {
        const data = await db.prepare(`
            SELECT users.name, ranked.best AS score, ranked.best_path AS path
            FROM ranked JOIN users USING (username)
            WHERE ranked.best > 0 ORDER BY ranked.best DESC, ranked.best_at, ranked.username LIMIT 30
        `).all();
        return { entries: data.results };
    }
    if (route === 'POST /api/register' || route === 'POST /api/login') {
        return authenticate(request, env, await readBody(request), route.endsWith('register'));
    }
    const rankMove = route === 'POST /api/ranked/start' || route === 'POST /api/ranked/move';
    const user = await session(request, db, rankMove);
    switch (route) {
        case 'GET /api/me':
            return { name: user.name };
        case 'POST /api/logout':
            await db.prepare('DELETE FROM sessions WHERE token_hash = ?').bind(user.tokenHash).run();
            return {};
        case 'GET /api/ranked':
            return rankView(await getRank(db, user.username));
        case 'POST /api/ranked/resume':
            return resumeRank(db, user);
        case 'POST /api/ranked/save':
            return saveRankCheckpoint(db, user, await readBody(request));
        case 'POST /api/ranked/finish':
            return saveRankCheckpoint(db, user, await readBody(request), true);
        case 'POST /api/ranked/start':
        case 'POST /api/ranked/move':
            return rankAction(db, user, await readBody(request), pathname.endsWith('/start') ? 'start' : 'move', user.board ? user : null);
        case 'POST /api/ranked/story': {
            const { id, story, revision, writeId } = await readBody(request);
            if (typeof id !== 'string' || !object(story) || !Number.isSafeInteger(revision) ||
                typeof writeId !== 'string' || !/^[a-f0-9-]{36}$/.test(writeId)) {
                throw new HttpError(400, '答题进度格式不正确。');
            }
            let changed = await db.prepare(`
                UPDATE ranked SET story = ?, story_write = ?, story_revision = story_revision + 1
                WHERE username = ? AND run_id = ? AND story_revision = ? RETURNING story_revision AS revision
            `).bind(JSON.stringify(story), writeId, user.username, id, revision).first();
            if (!changed) {
                changed = await db.prepare(`
                    SELECT story_revision AS revision FROM ranked WHERE username = ? AND run_id = ? AND story_write = ?
                `).bind(user.username, id, writeId).first();
            }
            if (!changed) throw new HttpError(409, '排行对局的答题进度已在另一个页面更新。');
            return changed;
        }
        case 'GET /api/practice': {
            const row = await db.prepare('SELECT revision, state FROM practice WHERE username = ?').bind(user.username).first();
            return row ? { revision: row.revision, state: JSON.parse(row.state) } : { revision: 0, state: null };
        }
        case 'POST /api/practice':
            return writeSave(db, user, await readBody(request));
        default:
            throw new HttpError(404, '接口不存在。');
    }
}

export default {
    async fetch(request, env) {
        const origin = request.headers.get('Origin');
        const allowed = (env.ALLOWED_ORIGINS ?? '').split(',').map(value => value.trim());
        const headers = new Headers({
            'Cache-Control': 'no-store',
            'Vary': 'Origin',
            'X-Content-Type-Options': 'nosniff'
        });
        if (origin && !allowed.includes(origin)) {
            return Response.json({ error: '来源未获授权。' }, { status: 403, headers });
        }
        if (origin) headers.set('Access-Control-Allow-Origin', origin);
        if (request.method === 'OPTIONS') {
            headers.set('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
            headers.set('Access-Control-Allow-Headers', 'Content-Type, Authorization');
            return new Response(null, { status: 204, headers });
        }
        try {
            const data = await dispatch(request, env, new URL(request.url).pathname);
            return Response.json(data, { headers });
        } catch (error) {
            if (!(error instanceof HttpError)) console.error(error);
            return Response.json({ error: error.status ? error.message : '服务暂时不可用，请稍后重试。' },
                { status: error.status ?? 500, headers });
        }
    },
    async scheduled(_event, env) {
        const now = Date.now();
        await env.DB.prepare('DELETE FROM sessions WHERE expires <= ?').bind(now).run();
        await env.DB.prepare('DELETE FROM limits WHERE until_at <= ?').bind(now).run();
    }
};
