/*
    Field: the parsed stage map (design 3.1, 3.12, 10.3)
    - cells[ty][tx] holds the map character, tx 0..29 left to right, ty 0..14 bottom to top
    - kind is 'hare' or 'pred', the two walkability rules of the legend
    - The bale and leveret systems change cells as the stage plays (set), the lists below are the start state
*/

'use strict';

// which map characters each kind can walk on (design 3.12)
const FIELD_WALK = {
    hare: new Set(['.', '"', 'L', 'B', 'g', 'i', 'F', 'G', 'O']),
    pred: new Set(['.', '"', 'L', 'i', 'F', 'G', 'O']),
};

class Field
{
    /** @param {Array<string>} map - rows of the ASCII map, row 0 at the top */
    constructor(map)
    {
        const w = this.w = TUNE.mapW, h = this.h = TUNE.mapH;
        ASSERT(map.length === h, 'map needs ' + h + ' rows');
        this.cells = [];
        this.tufts = [];   // {tx, ty, leveret}
        this.bales = [];   // {tx, ty}
        this.ice = [];     // {tx, ty}
        this.spawns = {};  // F / G / O -> {tx, ty}
        this.burrow = undefined;
        for (let ty = 0; ty < h; ++ty)
        {
            const row = map[h - 1 - ty];
            ASSERT(row.length === w, 'map row ' + (h - 1 - ty) + ' needs ' + w + ' characters: ' + row);
            this.cells[ty] = row.split('');
            for (let tx = 0; tx < w; ++tx)
            {
                const c = row[tx];
                if (c === '"' || c === 'L')
                    this.tufts.push({tx, ty, leveret: c === 'L'});
                else if (c === 'H')
                    this.bales.push({tx, ty});
                else if (c === 'i')
                    this.ice.push({tx, ty});
                else if (c === 'B')
                    this.burrow = {tx, ty};
                else if (c === 'F' || c === 'G' || c === 'O')
                    this.spawns[c] = {tx, ty};
            }
        }
        ASSERT(!!this.burrow, 'map has no burrow');
    }

    inBounds(tx, ty) { return tx >= 0 && ty >= 0 && tx < this.w && ty < this.h; }

    /** The map character at a tile, fence outside the map */
    get(tx, ty) { return this.inBounds(tx, ty) ? this.cells[ty][tx] : '#'; }

    set(tx, ty, c) { this.inBounds(tx, ty) && (this.cells[ty][tx] = c); }

    isWalk(kind, tx, ty) { return FIELD_WALK[kind].has(this.get(tx, ty)); }

    isIce(tx, ty) { return this.get(tx, ty) === 'i'; }

    isTuft(tx, ty) { const c = this.get(tx, ty); return c === '"' || c === 'L'; }

    /** World position of a tile's centre */
    center(tx, ty) { return vec2(tx + .5, ty + .5); }

    /** The tile a world position is in */
    tileOf(pos) { return vec2(floor(pos.x), floor(pos.y)); }

    index(tx, ty) { return ty * this.w + tx; }

    /** Are all tiles from a to b walkable for kind? a and b share a row or column, both ends included
     *  @param {Vector2} a
     *  @param {Vector2} b
     *  @param {string} [kind] */
    laneClear(a, b, kind='pred')
    {
        ASSERT(a.x === b.x || a.y === b.y, 'laneClear needs tiles on one row or column');
        const dx = sign(b.x - a.x), dy = sign(b.y - a.y);
        for (let x = a.x, y = a.y;; x += dx, y += dy)
        {
            if (!this.isWalk(kind, x, y))
                return false;
            if (x === b.x && y === b.y)
                return true;
        }
    }

    /** The first tile along dir from (not including) fromTile that kind can not walk on
     *  @param {Vector2} fromTile
     *  @param {number} dir
     *  @param {string} [kind]
     *  @return {Vector2} */
    firstSolid(fromTile, dir, kind='pred')
    {
        let x = fromTile.x, y = fromTile.y;
        do { x += DIR_X[dir]; y += DIR_Y[dir]; }
        while (this.isWalk(kind, x, y));
        return vec2(x, y);
    }

    /** Breadth first distances in tiles from a tile, -1 where kind can not reach (design 10.6)
     *  @param {Vector2} fromTile
     *  @param {string} [kind]
     *  @return {Int16Array} - indexed by index(tx, ty) */
    bfs(fromTile, kind='pred')
    {
        const w = this.w, dist = new Int16Array(w * this.h).fill(-1);
        if (!this.isWalk(kind, fromTile.x, fromTile.y))
            return dist;
        const queue = [this.index(fromTile.x, fromTile.y)];
        dist[queue[0]] = 0;
        for (let head = 0; head < queue.length; ++head)
        {
            const i = queue[head], tx = i % w, ty = i / w | 0;
            for (let d = 0; d < 4; ++d)
            {
                const nx = tx + DIR_X[d], ny = ty + DIR_Y[d];
                if (!this.isWalk(kind, nx, ny)) continue;
                const j = this.index(nx, ny);
                if (dist[j] >= 0) continue;
                dist[j] = dist[i] + 1;
                queue.push(j);
            }
        }
        return dist;
    }

    /** The tile itself when kind can walk on it, else the nearest one that it can (by Manhattan rings, ties in
     *  scan order), clamped into the map (design 3.5: Ginger's ambush tile)
     *  @param {Vector2} tile
     *  @param {string} [kind]
     *  @return {Vector2} */
    nearestWalkable(tile, kind='pred')
    {
        const tx = clamp(tile.x, 0, this.w - 1), ty = clamp(tile.y, 0, this.h - 1);
        if (this.isWalk(kind, tx, ty)) return vec2(tx, ty);
        for (let r = 1; r < this.w + this.h; ++r)
        for (let dy = -r; dy <= r; ++dy)
        {
            const dx = r - abs(dy);
            for (const x of dx ? [tx - dx, tx + dx] : [tx])
                if (this.isWalk(kind, x, ty + dy))
                    return vec2(x, ty + dy);
        }
        return vec2(tx, ty);
    }

    /** Can the hare get from a tile to the burrow? (the bale check: it must never be shut in) */
    hareCanGoHome(tile)
    {
        const dist = this.bfs(vec2(this.burrow.tx, this.burrow.ty), 'hare');
        return this.inBounds(tile.x, tile.y) && dist[this.index(tile.x, tile.y)] >= 0;
    }

    /** Can the hare reach every tuft that holds a leveret from the burrow? (design 3.13, test 1) */
    leveretsReachable()
    {
        const dist = this.bfs(vec2(this.burrow.tx, this.burrow.ty), 'hare');
        for (let ty = 0; ty < this.h; ++ty)
        for (let tx = 0; tx < this.w; ++tx)
            if (this.get(tx, ty) === 'L' && dist[this.index(tx, ty)] < 0)
                return false;
        return true;
    }
}
