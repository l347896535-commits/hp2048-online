import { createServer } from 'node:http';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { Readable } from 'node:stream';
import { DatabaseSync } from 'node:sqlite';
import { randomBytes } from 'node:crypto';
import worker from './api/worker.mjs';

const port = Number(process.env.HP2048_PORT ?? 8787);
const directory = new URL('./.local/', import.meta.url);
await mkdir(directory, { recursive: true });
const secretPath = new URL('pin-secret', directory);
try {
    await writeFile(secretPath, randomBytes(32).toString('hex'), { flag: 'wx', mode: 0o600 });
} catch (error) {
    if (error.code !== 'EEXIST') throw error;
}

const database = new DatabaseSync(new URL('game.sqlite', directory));
database.exec('PRAGMA foreign_keys = ON; PRAGMA journal_mode = WAL;');
database.exec(await readFile(new URL('./api/migrations/0001_game.sql', import.meta.url), 'utf8'));
const migrations = ['0002_ranked_checkpoints.sql', '0003_ranked_best_path.sql'];
for (const [index, name] of migrations.entries()) {
    const version = index + 2;
    const migration = await readFile(new URL('./api/migrations/' + name, import.meta.url), 'utf8');
    database.exec('BEGIN IMMEDIATE');
    try {
        if (database.prepare('PRAGMA user_version').get().user_version < version) {
            database.exec(migration);
            database.exec(`PRAGMA user_version = ${version}`);
        }
        database.exec('COMMIT');
    } catch (error) {
        database.exec('ROLLBACK');
        throw error;
    }
}

const env = {
    PIN_SECRET: await readFile(secretPath, 'utf8'),
    ALLOWED_ORIGINS: ['localhost', '127.0.0.1'].map(host => `http://${host}:${port}`).join(','),
    DB: {
        batch(statements) {
            database.exec('BEGIN IMMEDIATE');
            try {
                const results = [];
                for (const statement of statements) results.push(statement.all());
                database.exec('COMMIT');
                return results;
            } catch (error) {
                database.exec('ROLLBACK');
                throw error;
            }
        },
        prepare(sql) {
            const statement = database.prepare(sql);
            const bind = (...args) => ({
                first: async () => statement.get(...args) ?? null,
                all: () => ({ results: statement.all(...args) }),
                run: async () => statement.run(...args)
            });
            return { ...bind(), bind };
        }
    }
};

const assets = new Map([
    ['index.html', 'text/html; charset=utf-8'],
    ['config.js', 'text/javascript; charset=utf-8'],
    ...['board', 'game', 'online', 'questions'].map(name => [name + '.mjs', 'text/javascript; charset=utf-8'])
]);

const server = createServer(async (request, response) => {
    const url = new URL(request.url, `http://127.0.0.1:${port}`);
    try {
        if (url.pathname.startsWith('/api/')) {
            const init = { method: request.method, headers: request.headers };
            if (!['GET', 'HEAD'].includes(request.method)) {
                init.body = Readable.toWeb(request);
                init.duplex = 'half';
            }
            const result = await worker.fetch(new Request(url, init), env);
            response.writeHead(result.status, Object.fromEntries(result.headers));
            response.end(Buffer.from(await result.arrayBuffer()));
            return;
        }
        const file = url.pathname === '/' ? 'index.html' : url.pathname.slice(1);
        if (!assets.has(file)) {
            response.writeHead(404).end('Not found');
            return;
        }
        const content = await readFile(new URL('site/' + file, import.meta.url));
        response.writeHead(200, { 'Content-Type': assets.get(file) }).end(content);
    } catch (error) {
        console.error(error);
        response.writeHead(500).end('Server error');
    }
});

server.listen(port, '127.0.0.1', () => console.log(`http://127.0.0.1:${port}/`));
