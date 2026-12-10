import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { Readable } from 'node:stream';

const port = Number(process.env.PORT ?? 8788);
const origin = new URL(process.env.RENDER_EXTERNAL_URL ?? `http://localhost:${port}`).origin;
const upstream = new URL(process.env.HP2048_UPSTREAM);
const assets = new Map([
    ['/index.html', 'text/html; charset=utf-8'],
    ...['board', 'game', 'online', 'questions'].map(name => [
        '/' + name + '.mjs', 'text/javascript; charset=utf-8'
    ])
]);

async function proxy(request, response, url) {
    if (request.headers.origin && request.headers.origin !== origin) {
        response.writeHead(403).end();
        return;
    }
    if (!['GET', 'POST'].includes(request.method)) {
        response.writeHead(405, { Allow: 'GET, POST' }).end();
        return;
    }
    const target = new URL(upstream);
    target.pathname = url.pathname;
    target.search = url.search;
    const headers = new Headers();
    for (const name of ['authorization', 'content-type']) {
        if (request.headers[name]) headers.set(name, request.headers[name]);
    }
    const result = await fetch(target, {
        method: request.method,
        headers,
        body: request.method === 'POST' ? Readable.toWeb(request) : undefined,
        duplex: 'half',
        redirect: 'error',
        signal: AbortSignal.timeout(10_000)
    });
    const body = Buffer.from(await result.arrayBuffer());
    response.writeHead(result.status, {
        'Content-Type': result.headers.get('content-type') ?? 'application/json',
        'Cache-Control': 'no-store'
    }).end(body);
}

createServer(async (request, response) => {
    response.setHeader('X-Content-Type-Options', 'nosniff');
    try {
        const url = new URL(request.url, origin);
        if (url.pathname.startsWith('/api/')) {
            await proxy(request, response, url);
            return;
        }
        if (!['GET', 'HEAD'].includes(request.method)) {
            response.writeHead(405, { Allow: 'GET, HEAD' }).end();
            return;
        }
        if (url.pathname === '/config.js') {
            response.writeHead(200, {
                'Content-Type': 'text/javascript; charset=utf-8',
                'Cache-Control': 'no-store'
            }).end('window.HP2048_API = window.location.origin;\n');
            return;
        }
        const path = url.pathname === '/' ? '/index.html' : url.pathname;
        const contentType = assets.get(path);
        if (!contentType) {
            response.writeHead(404).end();
            return;
        }
        const body = await readFile(new URL('./site' + path, import.meta.url));
        response.writeHead(200, { 'Content-Type': contentType }).end(body);
    } catch {
        response.writeHead(502, {
            'Content-Type': 'application/json; charset=utf-8',
            'Cache-Control': 'no-store'
        }).end(JSON.stringify({ error: '服务暂时不可用，请稍后重试。' }));
    }
}).listen(port, '0.0.0.0');
