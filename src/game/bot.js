/*
    BotController: drives the hare for the title's live attract demo (design 6, 10.3)
    - Steers the hare's mover itself (the hare's own input is off), so the player's menu keys never move it
    - Jinks off every live danger line, late enough to look sharp (time to contact under jinkAt s), turning the
      other way from its last jink when both ways are open, so its runs zigzag
    - Otherwise runs a BFS flow field: to the nearest hidden leveret while the line has room and some are left,
      else home to the burrow; it keeps clear of the tiles next to a walking predator when it can
*/

'use strict';

class BotController
{
    constructor(scene)
    {
        this.scene = scene;
        this.lastTurn = 1;
        this.target = undefined;
        this.dist = undefined;
        this.distTime = -1e9;
        this.jinkAt = rand(.35, .55);
        this.roam = true;
        this.roamTile = undefined;
        this.roamUntil = 0;
    }

    // the flow field to a tile, recomputed when the target changes or every half second
    flowTo(t)
    {
        const same = this.target && this.target.x === t.x && this.target.y === t.y;
        if (!same || time - this.distTime > .5)
        {
            this.target = t.copy();
            this.dist = this.scene.field.bfs(t, 'hare');
            this.distTime = time;
        }
        return this.dist;
    }

    /** Once per tick from the scene's update, before the objects move */
    update()
    {
        const s = this.scene, h = s.hare, m = h.mover, f = s.field;
        if (s.state === 'ready')
            return m.request([0, 1, 2, 3].find((d)=> m.canEnter(m.tile(), d)) ?? 0);
        if (s.state !== 'play' || (h.state !== 'run' && h.state !== 'idle')) return;
        const t = m.tile();

        // jink off a live line
        const a = Director.attacks[0];
        if (a && !a.jinked && a.jinkOpen() && a.onLine(h.pos) && a.timeToContact(h.pos) < this.jinkAt)
        {
            const ways = (a.axis ? [0, 2] : [1, 3]).filter((d)=> m.canEnter(t, d));
            if (ways.length)
            {
                // the other way from the last jink when it can, a zigzag
                const sign = (d)=> dirTurnSign(m.dir, d) || 1;
                const pick = ways.find((d)=> sign(d) === -this.lastTurn) ?? ways[0];
                this.lastTurn = sign(pick);
                this.jinkAt = rand(.3, .55);
                return m.request(pick);
            }
        }

        // where to: the nearest hidden leveret, or home
        let goal;
        if (s.line.length < TUNE.lineMax)
        {
            let best = 1e9;
            for (const l of s.leverets)
            {
                if (l.state !== 'hidden') continue;
                const d = abs(l.tuft.tile.x - t.x) + abs(l.tuft.tile.y - t.y);
                if (d < best) best = d, goal = l.tuft.tile;
            }
        }
        if (!goal || s.line.length >= 3)
            goal = s.line.length ? vec2(f.burrow.tx, f.burrow.ty) : goal;
        // a show-off: with leverets in tow it roams until it has jinked a couple of times, so the demo shows the
        // game's one move before it banks
        if (this.roam && goal && s.line.length && Score.stats.jinks < 2 && s.stageTime < 40)
        {
            if (!this.roamTile || time > this.roamUntil || abs(this.roamTile.x - t.x) + abs(this.roamTile.y - t.y) < 2)
            {
                for (let i = 0; i < 40; ++i)
                {
                    const r = vec2(randInt(1, f.w - 1), randInt(1, f.h - 1));
                    if (f.isWalk('hare', r.x, r.y) && abs(r.x - t.x) + abs(r.y - t.y) > 8) { this.roamTile = r; break; }
                }
                this.roamUntil = time + 4;
            }
            goal = this.roamTile || goal;
        }
        if (!goal) return;
        const dist = this.flowTo(goal);

        // step to the neighbour closest to the goal, keeping off tiles next to a walking predator if it can
        const near = (x, y)=> s.predators.some((p)=> p.isOut() && p.isHarmful() && p.mover &&
            abs(p.mover.tile().x - x) + abs(p.mover.tile().y - y) <= 1);
        let best = -1, bestScore = 1e9;
        for (const d of [m.dir, 0, 1, 2, 3])
        {
            if (!m.canEnter(t, d) || d === dirOpposite(m.dir) && m.moving) continue;
            const x = t.x + DIR_X[d], y = t.y + DIR_Y[d], v = dist[f.index(x, y)];
            if (v < 0) continue;
            const score = v + (near(x, y) ? 6 : 0);
            if (score < bestScore) best = d, bestScore = score;
        }
        if (best < 0)
            best = [0, 1, 2, 3].find((d)=> m.canEnter(t, d)) ?? -1;
        best >= 0 && m.request(best);
    }
}
