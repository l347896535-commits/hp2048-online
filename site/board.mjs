export const directions = ['left', 'right', 'up', 'down'];

function random() {
    return crypto.getRandomValues(new Uint32Array(1))[0] / 2 ** 32;
}

function spawn(grid) {
    const empty = grid.flatMap((row, r) => row.flatMap((value, c) => value ? [] : [[r, c]]));
    if (!empty.length) return;
    const [r, c] = empty[Math.floor(random() * empty.length)];
    grid[r][c] = random() < 0.9 ? 2 : 4;
}

export function canMove(grid) {
    return grid.some((row, r) => row.some((value, c) =>
        !value || value === row[c + 1] || value === grid[r + 1]?.[c]));
}

export function newBoard() {
    const grid = Array.from({ length: 4 }, () => Array(4).fill(0));
    spawn(grid);
    spawn(grid);
    return { id: crypto.randomUUID(), grid, score: 0, over: false };
}

export function slide(game, direction) {
    const grid = game.grid.map(row => [...row]);
    const vertical = direction === 'up' || direction === 'down';
    const reverse = direction === 'right' || direction === 'down';
    const indices = reverse ? [3, 2, 1, 0] : [0, 1, 2, 3];
    let score = game.score;
    for (let line = 0; line < 4; line++) {
        const cells = indices.map(index => vertical ? [index, line] : [line, index]);
        const tiles = cells.map(([r, c]) => grid[r][c]).filter(Boolean);
        const merged = [];
        for (let i = 0; i < tiles.length; i++) {
            if (tiles[i] === tiles[i + 1]) {
                const value = tiles[i] * 2;
                merged.push(value);
                score += value;
                i++;
            } else {
                merged.push(tiles[i]);
            }
        }
        cells.forEach(([r, c], i) => { grid[r][c] = merged[i] ?? 0; });
    }
    if (grid.every((row, r) => row.every((value, c) => value === game.grid[r][c]))) return null;
    return { grid, score };
}

export function moveBoard(game, direction) {
    const next = slide(game, direction);
    if (!next) return null;
    spawn(next.grid);
    return { id: game.id, ...next, over: !canMove(next.grid) };
}
