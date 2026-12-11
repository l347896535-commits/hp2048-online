export const directions = ['left', 'right', 'up', 'down'];

function seed(id) {
    let state = 2166136261;
    for (const character of id) state = Math.imul(state ^ character.charCodeAt(0), 16777619);
    return state >>> 0;
}

function spawn(grid, state) {
    const empty = grid.flatMap((row, r) => row.flatMap((value, c) => value ? [] : [[r, c]]));
    if (!empty.length) return state;
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    const [r, c] = empty[Math.floor(state / 2 ** 32 * empty.length)];
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    grid[r][c] = state / 2 ** 32 < 0.9 ? 2 : 4;
    return state;
}

export function canMove(grid) {
    return grid.some((row, r) => row.some((value, c) =>
        !value || value === row[c + 1] || value === grid[r + 1]?.[c]));
}

export function newBoard() {
    const grid = Array.from({ length: 4 }, () => Array(4).fill(0));
    const id = crypto.randomUUID();
    const rng = spawn(grid, spawn(grid, seed(id)));
    return { id, grid, score: 0, over: false, rng };
}

export function slide(game, direction, mergedLevels) {
    const grid = game.grid.map(row => [...row]);
    const vertical = direction === 'up' || direction === 'down';
    const reverse = direction === 'right' || direction === 'down';
    const indices = reverse ? [3, 2, 1, 0] : [0, 1, 2, 3];
    let score = game.score;
    for (let line = 0; line < 4; line++) {
        const cells = indices.map(index => vertical ? [index, line] : [line, index]);
        const tiles = cells.map(([r, c]) => grid[r][c]).filter(Boolean);
        const merged = [];
        for (let start = 0; start < tiles.length;) {
            let end = start + 1;
            while (end < tiles.length && tiles[end] === tiles[start]) end++;
            const count = end - start;
            if (count === 1) {
                merged.push(tiles[start]);
            } else {
                const value = tiles[start] * 2;
                for (let i = 1; i < count; i++) merged.push(value);
                mergedLevels?.push(value);
                score += value * (count - 1);
            }
            start = end;
        }
        cells.forEach(([r, c], i) => { grid[r][c] = merged[i] ?? 0; });
    }
    if (grid.every((row, r) => row.every((value, c) => value === game.grid[r][c]))) return null;
    return { grid, score };
}

export function moveBoard(game, direction, mergedLevels) {
    const next = slide(game, direction, mergedLevels);
    if (!next) return null;
    const rng = spawn(next.grid, game.rng ?? seed(game.id));
    return { id: game.id, ...next, over: !canMove(next.grid), rng };
}
