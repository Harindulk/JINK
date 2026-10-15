/*
    Dev-only test helpers (never shipped; index.html does not load this file, tests/index.html does)
    - Load from the browser console on the game page:
        await new Promise((ok)=> { const s = document.createElement('script'); s.src = 'tests/bot.js?' + Date.now();
            s.onload = ok; document.body.append(s); });
    - testStart(n, noPred): manual stepping, stage n (0-based) in its ready state; noPred keeps the predators away
    - testBot.go(tx, ty): runs the hare to a tile along the BFS flow field, stepping the engine
    - testSmart.play(n, maxSec): a bot that fetches leverets, banks them, jinks off every live line and keeps off tiles
      a predator could catch it on (next to a walking one, under the hawk's committed ring); returns a summary
    - testDuel(n, hareTile, hareDir, foxTile, foxDir) and testHawk(n, hareTile, dir): set up an attack scenario
*/

'use strict';

/** Start stage n (0-based) under manual stepping, in its ready state */
function testStart(n, noPred)
{
    setEngineManualStep(true);
    PlayScene.stageIndex = n;
    setScene(PlayScene);
    if (noPred)
        PlayScene.predators.forEach((p)=> { p.enterTime = ()=> 1e9; p.state = 'away2'; });
    engineStep(50);
    return PlayScene.state;
}

/** Follow a BFS flow field to a goal tile, holding the direction that brings the hare closer */
const testBot =
{
    goal(tx, ty) { this.target = vec2(tx, ty); this.dist = PlayScene.field.bfs(vec2(tx, ty), 'hare'); },
    tick()
    {
        const h = PlayScene.hare, f = PlayScene.field, t = h.mover.tile(), di = this.dist;
        let best = -1, bd = di[f.index(t.x, t.y)];
        for (const d of [h.dir, 0, 1, 2, 3])
        {
            const nx = t.x + DIR_X[d], ny = t.y + DIR_Y[d];
            if (!f.isWalk('hare', nx, ny)) continue;
            const v = di[f.index(nx, ny)];
            if (v >= 0 && v < bd) { bd = v; best = d; }
        }
        Input.inject(best, best >= 0);
    },
    run(maxFrames, until)
    {
        for (let i = 0; i < maxFrames; i++) { this.tick(); engineStep(1); if (until(i)) return i; }
        return -1;
    },
    go(tx, ty, max=900)
    {
        this.goal(tx, ty);
        const c = PlayScene.field.center(tx, ty);
        const r = this.run(max, ()=> PlayScene.hare.pos.distance(c) < .06);
        Input.inject(-1);
        return r;
    },
};

/** A bot that plays a stage: fetch the nearest hidden leveret (up to 3 at a time), bank, jink off live lines, keep
 *  away from predators (tests/tests.js runs it for the design 10.8 smoke test and the soak) */
const testSmart =
{
    goalTile()
    {
        const s = PlayScene, h = s.hare, f = s.field, b = f.burrow;
        const hidden = s.leverets.filter((l)=> l.state === 'hidden');
        if (!hidden.length || s.line.length >= 3) return vec2(b.tx, b.ty);
        const dist = f.bfs(h.mover.tile(), 'hare');
        let best, bd = 1e9;
        for (const l of hidden)
        {
            const t = f.tileOf(l.pos), d = dist[f.index(t.x, t.y)];
            if (d >= 0 && d < bd) { bd = d; best = t; }
        }
        return best || vec2(b.tx, b.ty);
    },
    tick()
    {
        const s = PlayScene, h = s.hare, f = s.field, t = h.mover.tile();
        const goal = this.goalTile();
        if (!this.g || this.g.x !== goal.x || this.g.y !== goal.y || time - this.gt > .5)
        {
            this.g = goal;
            this.gt = time;
            this.dist = f.bfs(goal, 'hare');
        }
        const a = Director.attacks[0];
        const onLane = (x, y)=> a && (a.axis ? abs(y + .5 - a.lane) < .3 : abs(x + .5 - a.lane) < .3);
        // the distance to the goal, plus a penalty for a tile a predator could catch the hare on
        const score = (d)=>
        {
            const nx = t.x + DIR_X[d], ny = t.y + DIR_Y[d], v = this.dist[f.index(nx, ny)];
            return (v < 0 ? 1e6 : v) + (this.risky(nx, ny) ? 100 : 0);
        };
        if (a && a.onLine(h.pos))
        {
            // jink: leave the line, the safer side nearer the goal first
            const d = (a.axis ? [0, 2] : [1, 3]).sort((p, q)=> score(p) - score(q))
                .find((d)=> f.isWalk('hare', t.x + DIR_X[d], t.y + DIR_Y[d]));
            if (d !== undefined) return Input.inject(d, true);
        }
        // toward the goal, never onto or along a live line, around predators; it never just waits
        let best = -1, bestScore = 1e9;
        const here = this.dist[f.index(t.x, t.y)];
        for (const d of [h.dir, 0, 1, 2, 3])
        {
            const nx = t.x + DIR_X[d], ny = t.y + DIR_Y[d];
            if (!f.isWalk('hare', nx, ny)) continue;
            if (onLane(nx, ny)) continue;
            // at the goal keep going (it is reached by running over it); a turn back costs a little
            const v = score(d) + (d === (h.dir + 2) % 4 ? .5 : 0);
            if (v < bestScore) { bestScore = v; best = d; }
        }
        if (here === 0 && bestScore < 100) best = -1;
        Input.inject(best, best >= 0);
    },
    /** Could a predator catch the hare on this tile soon? Near a walking one that can catch (or a step ahead of it),
     *  or under the hawk's committed ring */
    risky(tx, ty)
    {
        const c = vec2(tx + .5, ty + .5);
        for (const p of PlayScene.predators)
        {
            if (p instanceof Hawk)
            {
                if ((p.state === 'telegraph' || p.state === 'dive') && p.attack?.committed &&
                    c.distance(p.pos) < TUNE.hawkStrike + .6)
                    return true;
                continue;
            }
            if (!p.isOut() || !p.isHarmful()) continue;
            if (c.distance(p.pos) < 1.6 || c.distance(p.pos.add(DIRS[p.mover.dir])) < 1.2) return true;
        }
        return false;
    },
    play(n, maxSec=150)
    {
        testStart(n);
        this.g = undefined;
        const s = PlayScene;
        for (let frames = 0; frames < maxSec * 60; frames++)
        {
            this.tick();
            engineStep(1);
            if (s.state === 'gameover' || s.state === 'results') break;
        }
        Input.inject(-1);
        const log = Director.log;
        return {stage: n + 1, state: s.state, t: +s.stageTime.toFixed(1), lives: s.lives,
            banked: s.banked + '/' + s.leveretTotal, score: Score.total, jinks: Score.stats.jinks,
            perfects: Score.stats.perfects, crashes: Score.stats.crashes, bonks: Score.stats.bonks,
            catches: Score.stats.catches, grants: log.filter((e)=> e.ev === 'grant').map((e)=> e.pred[0]).join(''),
            outcomes: log.filter((e)=> e.ev === 'resolve').map((e)=> e.outcome[0]).join('')};
    },
};

// put the hare idle on a tile, ready to be attacked
function testPlaceHare(tile, dir)
{
    const h = PlayScene.hare;
    h.mover.place(vec2(...tile), dir);
    h.pos.setFrom(h.mover.pos);
    h.state = 'idle';
    h.graceUntil = h.invulnUntil = 0;
    h.wasOnBurrow = false;
    h.trail.restart(h.pos);
}

/** A fox (the stage's first) facing the hare, stage time past the first attack, the others kept away */
function testDuel(n, hareTile, hareDir, foxTile, foxDir)
{
    testStart(n);
    const s = PlayScene;
    Input.inject(0); engineStep(1); Input.inject(-1);
    s.stageTime = 7;
    testPlaceHare(hareTile, hareDir);
    const fox = s.predators[0];
    fox.entered = true;
    fox.setState('stalk');
    fox.mover.place(vec2(...foxTile), foxDir);
    fox.pos.setFrom(fox.mover.pos);
    fox.cooldownUntil = 0;
    s.predators.slice(1).forEach((p)=> p !== s.hawk && (p.enterTime = ()=> 1e9));
    s.hawk && (s.hawk.cooldownUntil = 1e9);
    Director.nextAllowed = 0;
    return s;
}

/** The hawk idle and ready to attack (set hawk.cooldownUntil = 0 to let it), the hare running dir from tile */
function testHawk(n, tile, dir)
{
    testStart(n);
    const s = PlayScene;
    Input.inject(0); engineStep(1); Input.inject(-1);
    s.predators.forEach((p)=> p !== s.hawk && (p.enterTime = ()=> 1e9));
    s.stageTime = 8.5;
    testPlaceHare(tile, dir);
    s.hawk.setState('idle');
    s.hawk.cooldownUntil = 1e9;
    Director.nextAllowed = 0;
    Input.inject(dir, true);
    engineStep(1);
    return s;
}

/** Fetch the game's scripts past the browser cache (one at a time, the dev server drops parallel ones), reload */
async function testReload()
{
    const srcs = [...document.scripts].map((s)=> s.src).filter(Boolean);
    for (const u of [location.href, ...srcs]) await fetch(u, {cache: 'reload'});
    location.reload();
}
