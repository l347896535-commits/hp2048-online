export const tokenKey = 'hp2048-token';

const localHost = ['localhost', '127.0.0.1'].includes(location.hostname);
const base = (window.HP2048_API || '').replace(/\/$/, '');

export async function requestGame(path, body, token) {
    if (!base && !localHost) throw new Error('在线服务尚未部署。');
    const headers = {};
    if (token) headers.Authorization = 'Bearer ' + token;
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
