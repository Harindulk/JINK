/*
    JINK! headless tests (dev only, design 10.8): open http://localhost:8080/tests/
    - tests/index.html loads the engine, sets headless mode and manual stepping, then the same src files as the game
      (main.js calls engineInit), then tests/bot.js (the smart bot) and this file
    - Every test drives the real game: PlayScene stages, Input.inject for the hare, engineStep for time; scenario
      set-up only places animals, sets the stage clock, or stops a predator from walking off
    - Math.random is seeded per test, so a run is repeatable
    - Results go to the page (PASS / FAIL per test, with every check) and the console; window.jtSummary holds them
    - Design 10.8 checks 1-7 are the numbered tests; the rest (E1-E11) are extra hardening checks
    - ?only=E2 runs just the tests whose name starts with E2
    - Top-level names start with jt / JT_ (the engine declares none of those; the name test checks it)
*/

'use strict';

const JT_TESTS = [];
const JT_FRAME = 1 / 60;
let jtCurrent;  // the test being run: {name, checks: [{ok, message}], error}

/** Register a test; fn may be async */
function jtTest(name, fn, seed=1) { JT_TESTS.push({name, fn, seed}); }

/** Record one check of the running test */
function jtCheck(ok, message)
{
    jtCurrent.checks.push({ok: !!ok, message});
    return !!ok;
}

function jtNear(a, b, eps=1e-6) { return Math.abs(a - b) <= eps; }

function jtFix(n, digits=3) { return typeof n === 'number' ? n.toFixed(digits) : String(n); }

/** Seed Math.random (mulberry32), the engine's rand() and the game's randomness use it */
function jtSeed(seed)
{
    let a = seed >>> 0;
    Math.random = ()=>
    {
        a = a + 0x6D2B79F5 | 0;
        let t = Math.imul(a ^ a >>> 15, 1 | a);
        t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
        return ((t ^ t >>> 14) >>> 0) / 4294967296;
    };
}

// ---------------------------------------------------------------------------------------------------------------
// driving the game

/** Step one frame at a time until cond() holds (checked before each step), at most maxFrames steps;
 *  returns the frames stepped, or -1 if it never held */
function jtStepUntil(cond, maxFrames=600)
{
    for (let i = 0; ; ++i)
    {
        if (cond()) return i;
        if (i >= maxFrames) return -1;
        engineStep(1);
    }
}

/** Step until game time has moved on by seconds (slow motion and hit-stop take more frames) */
function jtWait(seconds, maxFrames=36000)
{
    const end = time + seconds - 1e-9;
    return jtStepUntil(()=> time >= end, maxFrames);
}

/** Keep a predator off the field: a fox never enters, the hawk is gone */
function jtBench(p)
{
    p.attack = undefined;
    if (p instanceof Hawk)
        return p.setState('gone');
    p.enterTime = ()=> 1e9;
    p.entered = false;
    p.setState('enter');
}

/** Start stage index (0-based) and run its intro to the ready state
 *  @param {number} index
 *  @param {Object} [o] - {bench: true (every predator) | 'foxes', play: false to leave the hare sitting} */
function jtStage(index, o={})
{
    PlayScene.stageIndex = index;
    setScene(PlayScene);
    const s = PlayScene;
    for (const p of s.predators)
        if (o.bench === true || o.bench === 'foxes' && !(p instanceof Hawk))
            jtBench(p);
    jtStepUntil(()=> s.state === 'ready', 120);
    if (o.play !== false)
    {
        // the first press: the hare leaves the burrow the first free way and the stage clock starts
        const b = s.field.burrow, d = [0, 1, 2, 3].find((d)=> s.field.isWalk('hare', b.tx + DIR_X[d], b.ty + DIR_Y[d]));
        Input.inject(d);
        engineStep(1);
        Input.inject(-1);
    }
    return s;
}

/** Put the hare on a tile centre, stopped, facing dir, open to attack (no grace or invulnerability) */
function jtPlaceHare(tx, ty, dir)
{
    const s = PlayScene, h = s.hare;
    h.mover.place(vec2(tx, ty), dir);
    h.pos.setFrom(h.mover.pos);
    h.state = 'idle';
    h.control = true;
    h.invulnUntil = h.graceUntil = 0;
    h.wasOnBurrow = h.onBurrow();
    h.trail.restart(h.pos);
    s.lineOdo = h.trail.odo;
    return h;
}

/** Put a walking predator on the field at a tile centre, stalking, its cooldown over */
function jtPlaceFox(p, tx, ty, dir)
{
    delete p.enterTime; // undo a bench
    p.entered = true;
    p.attack = undefined;
    p.mover.place(vec2(tx, ty), dir);
    p.pos.setFrom(p.mover.pos);
    p.cooldownUntil = 0;
    p.setState('stalk');
    return p;
}

/** A fox duel on stage index: the hare and Rusty placed, the stage clock past the first attack, nothing else out
 *  @param {number} index
 *  @param {Array<number>} hare - [tx, ty, dir]
 *  @param {Array<number>} fox - [tx, ty, dir] */
function jtDuel(index, hare, fox)
{
    const s = jtStage(index, {bench: true});
    s.stageTime = 7;
    Director.nextAllowed = 0;
    const h = jtPlaceHare(...hare);
    const f = jtPlaceFox(s.predators[0], ...fox);
    return {s, h, f};
}

/** The first Director log entry of a kind */
function jtLog(ev) { return Director.log.find((e)=> e.ev === ev); }

/** Run the hare to a tile along the hare's BFS distances, holding the way that gets closer each frame; the hare
 *  runs on past it afterwards (it never stops by itself); returns the frames taken, -1 if it never got there */
function jtGo(tx, ty, maxFrames=1500)
{
    const s = PlayScene, f = s.field, h = s.hare;
    const dist = f.bfs(vec2(tx, ty), 'hare'), goal = f.center(tx, ty);
    const frames = jtStepUntil(()=>
    {
        if (h.pos.distance(goal) < .06) return true;
        const t = h.mover.tile();
        let best = -1, bestDist = dist[f.index(t.x, t.y)];
        for (const d of [h.dir, 0, 1, 2, 3])
        {
            if (!f.isWalk('hare', t.x + DIR_X[d], t.y + DIR_Y[d])) continue;
            const v = dist[f.index(t.x + DIR_X[d], t.y + DIR_Y[d])];
            if (v >= 0 && v < bestDist)
                best = d, bestDist = v;
        }
        Input.inject(best, best >= 0);
        return false;
    }, maxFrames);
    Input.inject(-1);
    return frames;
}

/** Count the map characters of a Field */
function jtCount(field, c)
{
    let n = 0;
    for (let ty = 0; ty < field.h; ++ty)
    for (let tx = 0; tx < field.w; ++tx)
        field.get(tx, ty) === c && ++n;
    return n;
}

// a 30x15 test map: the leveret tuft at (1,1) sits in a pocket whose only way in is (2,1), with the bale at (2,2)
// right above it, so a dash down column 2 would push the bale into the way in and shut the leveret off
const JT_POCKET_MAP = [
    '##############################',
    '#F...........................#',
    '#............................#',
    '#............................#',
    '#............................#',
    '#............................#',
    '#............................#',
    '#............................#',
    '#............................#',
    '#............................#',
    '#............................#',
    '#............................#',
    '#RH..........B...............#',
    '#L...........................#',
    '##############################'];

// ---------------------------------------------------------------------------------------------------------------
// design 10.8 checks

jtTest('1. every map is 30x15, every L and " tuft is reachable from B', ()=>
{
    const leverets = [3, 4, 5, 5, 6, 6]; // design 5.1
    STAGES.forEach((stage, i)=>
    {
        const map = stage.map, n = i + 1;
        jtCheck(map.length === TUNE.mapH && map.every((row)=> row.length === TUNE.mapW),
            `stage ${n}: ${map.length} rows, widths ${[...new Set(map.map((r)=> r.length))].join('/')}`);
        const field = new Field(map);
        let border = true;
        for (let tx = 0; tx < field.w; ++tx)
            border &&= field.get(tx, 0) === '#' && field.get(tx, field.h - 1) === '#';
        for (let ty = 0; ty < field.h; ++ty)
            border &&= field.get(0, ty) === '#' && field.get(field.w - 1, ty) === '#';
        jtCheck(border, `stage ${n}: the outer ring is fence`);
        jtCheck(jtCount(field, 'B') === 1, `stage ${n}: one burrow`);
        const dist = field.bfs(vec2(field.burrow.tx, field.burrow.ty), 'hare');
        const cut = field.tufts.filter((t)=> dist[field.index(t.tx, t.ty)] < 0).map((t)=> `(${t.tx},${t.ty})`);
        jtCheck(!cut.length, `stage ${n}: all ${field.tufts.length} tufts reachable` +
            (cut.length ? ', not ' + cut.join(' ') : ''));
        const count = field.tufts.filter((t)=> t.leveret).length;
        jtCheck(count === leverets[i], `stage ${n}: ${count} leverets (design 5.1: ${leverets[i]})`);
        const spawns = [...stage.foxes, ...(stage.boar ? ['O'] : [])];
        jtCheck(spawns.every((k)=> field.spawns[k]), `stage ${n}: spawns ${spawns.join(' ')} on the map`);
        // every predator spawn can get out onto the field
        for (const k of spawns)
        {
            const sp = field.spawns[k], reach = field.bfs(vec2(sp.tx, sp.ty), 'pred').filter((d)=> d >= 0).length;
            jtCheck(reach > 100, `stage ${n}: spawn ${k} reaches ${reach} tiles`);
        }
    });
});

jtTest('2. a hare running straight along a fox lane gets caught (then respawns)', ()=>
{
    const {s, h, f} = jtDuel(0, [12, 8, 1], [6, 8, 1]);
    Input.inject(1, true); // run right, away along the row, never turning
    jtCheck(jtStepUntil(()=> Director.attacks.length > 0, 30) >= 0, 'Rusty is granted the attack');
    const a = Director.attacks[0];
    jtCheck(a && a.pred === f && a.dir === 1 && a.axis === 1, 'the line runs along row 8 toward the hare');
    jtStepUntil(()=> s.state !== 'play', 300);
    jtCheck(s.state === 'caught' && s.caughtBy === f, `caught by Rusty (state ${s.state})`);
    jtCheck(!jtLog('jink') && Score.stats.jinks === 0, 'no jink credit');
    jtCheck(s.lives === TUNE.lives - 1, `a life lost (${s.lives} left)`);
    Input.inject(-1); // let go, or the hare runs off the burrow the moment it is back

    // design 3.10: after respawnDelay the hare pops out of the burrow, blinking, and attacks wait 3 s
    const t0 = time;
    jtStepUntil(()=> s.state === 'play', 300);
    jtCheck(jtNear(time - t0, TUNE.respawnDelay, .05), `respawns ${jtFix(time - t0)} s later`);
    jtCheck(h.state === 'sit' && h.onBurrow(), 'sitting on the burrow');
    jtCheck(jtNear(h.invulnUntil - time, TUNE.invuln, .02), 'invulnerable for 2 s');
    jtCheck(Director.nextAllowed - time >= TUNE.respawnNoAttack - .02, 'no attack for 3 s');
    const spawn = s.field.center(f.spawn.x, f.spawn.y);
    jtCheck(f.pos.distance(spawn) < .2, 'Rusty poofed back to his spawn');
});

jtTest('3. turning at telegraph start escapes with jink credit and the fox skids', ()=>
{
    const {s, h, f} = jtDuel(0, [12, 8, 1], [6, 8, 1]);
    Input.inject(1, true);
    jtStepUntil(()=> Director.attacks.length > 0, 30);
    const a = Director.attacks[0];
    if (!jtCheck(a && a.phase === 'telegraph', 'the telegraph starts')) return;
    Input.inject(0, true); // up, across the line
    jtStepUntil(()=> a.jinked || a.phase !== 'telegraph', 60);
    jtCheck(a.jinked && a.phase === 'telegraph', 'jinked during the telegraph');
    const jink = jtLog('jink');
    jtCheck(jink && jink.sign === -1, 'right to up is a ZIG (counter-clockwise)');
    jtCheck(jink && !jink.perfect && jink.ttc > TUNE.perfectWindow, `not PERFECT this early (ttc ${jtFix(jink?.ttc)})`);
    jtCheck(Score.stats.jinks === 1 && Score.total === TUNE.jinkBase, `+${TUNE.jinkBase} (total ${Score.total})`);
    jtStepUntil(()=> jtLog('resolve') || s.state !== 'play', 300);
    const r = jtLog('resolve');
    jtCheck(r && r.outcome === 'skid' && r.jinked, `the attack resolves as a skid (${r?.outcome})`);
    jtCheck(f.state === 'skid', `the fox skids (${f.state})`);
    const over = f.moveFrom ? a.along(f.moveFrom) - a.exitAlong : NaN;
    jtCheck(over >= TUNE.foxOvershoot - 1e-6 && over <= TUNE.foxOvershoot + TUNE.foxDash,
        `the skid starts ${jtFix(over)} u past where the hare left the line`);
    jtStepUntil(()=> f.state !== 'skid', 60);
    jtCheck(f.state === 'dizzy' && jtNear(f.dizzyTime, TUNE.dizzySkid), 'then dizzy for 0.8 s');
    jtWait(1);
    jtCheck(s.state === 'play' && s.lives === TUNE.lives && Score.stats.catches === 0, 'never caught');
    jtCheck(!Director.attacks.length && r && jtNear(Director.nextAllowed, r.t + TUNE.attackGap[0] + TUNE.jinkGrace),
        'the next token waits the stage gap plus the jink grace');
});

jtTest('4. a 180-degree reversal is caught; so are standing still and stopping at a wall', ()=>
{
    // reversal: flee right, reverse toward the fox when the telegraph starts
    let {s, h, f} = jtDuel(0, [12, 8, 1], [6, 8, 1]);
    Input.inject(1, true);
    jtStepUntil(()=> Director.attacks.length > 0, 30);
    jtCheck(Director.attacks.length === 1, 'the attack starts');
    Input.inject(3, true);
    engineStep(1);
    jtCheck(h.dir === 3 && h.moving, 'the hare reverses at once');
    jtStepUntil(()=> s.state !== 'play', 300);
    jtCheck(s.state === 'caught' && s.caughtBy === f, `reversal: caught (state ${s.state})`);
    jtCheck(!jtLog('jink') && Score.stats.jinks === 0, 'a reversal is never a jink');

    // standing still in range
    ({s, h, f} = jtDuel(0, [12, 8, 1], [7, 8, 1]));
    jtStepUntil(()=> s.state !== 'play', 300);
    jtCheck(s.state === 'caught' && s.caughtBy === f && !jtLog('jink'), `idle: caught (state ${s.state})`);

    // running ahead into the fence keeps the hare on the line
    ({s, h, f} = jtDuel(0, [24, 8, 1], [18, 8, 1]));
    Input.inject(1, true);
    jtStepUntil(()=> s.state !== 'play', 300);
    jtCheck(s.state === 'caught' && s.caughtBy === f && !jtLog('jink') && h.pos.x > 27,
        `stopping at a wall: caught at x ${jtFix(h.pos.x, 2)}`);
});

/** Stage 2, foxes benched: the hare running right along row 6 from (3,6); the hawk starts its attack when the hare
 *  is 0.4 u before a tile centre, so 57 frames later (time to contact 0.2) it is 0.2 u past one: a late turn then
 *  happens at once */
function jtHawkRun()
{
    const s = jtStage(1, {bench: 'foxes'});
    const hk = s.hawk, h = s.hare;
    s.stageTime = 8.5;
    Director.nextAllowed = 0;
    hk.cooldownUntil = 1e9;
    hk.setState('idle');
    hk.pos.setFrom(hk.idlePoint());
    jtPlaceHare(3, 6, 1);
    Input.inject(1, true);
    jtStepUntil(()=> h.moving && jtNear(h.pos.x, Math.round(h.pos.x), 1e-6), 30);
    hk.cooldownUntil = 0;
    engineStep(1);
    return {s, hk, h, a: hk.attack};
}

jtTest('5. the hawk catches a straight runner; a turn at time-to-contact 0.2 escapes with PERFECT', ()=>
{
    // straight
    let {s, hk, h, a} = jtHawkRun();
    if (!jtCheck(hk.state === 'telegraph' && a, `the hawk attacks the runner (${hk.state})`)) return;
    jtCheck(jtNear(h.pos.x - floor(h.pos.x), .1, 1e-6), `it starts 0.4 u before a centre (x ${jtFix(h.pos.x)})`);
    jtStepUntil(()=> s.state !== 'play' || hk.state === 'ground', 120);
    jtCheck(s.state === 'caught' && s.caughtBy === hk, `straight: caught by the hawk (state ${s.state})`);
    jtCheck(!jtLog('jink'), 'no jink');

    // the turn at time-to-contact 0.2
    ({s, hk, h, a} = jtHawkRun());
    if (!jtCheck(hk.state === 'telegraph' && a, 'the hawk attacks again')) return;
    let pressed = false;
    jtStepUntil(()=>
    {
        if (!pressed && a.timeToContact() - JT_FRAME <= .2 + 1e-9)
        {
            const t = h.mover.tile();
            Input.inject(s.field.isWalk('hare', t.x, t.y + 1) ? 0 : 2, true);
            pressed = true;
        }
        return a.jinked || s.state !== 'play';
    }, 90);
    const jink = jtLog('jink');
    jtCheck(jink && jtNear(jink.ttc, .2, .02), `the jink lands at time-to-contact ${jtFix(jink?.ttc)}`);
    jtCheck(jink && jink.perfect && Score.stats.perfects === 1, 'it is a PERFECT');
    jtCheck(Score.total === TUNE.jinkBase + TUNE.perfectBonus,
        `+${TUNE.jinkBase} +${TUNE.perfectBonus} (total ${Score.total})`);
    jtCheck(a.committed, 'the shadow commits when the hare leaves its lane');
    jtStepUntil(()=> s.state !== 'play' || hk.state === 'ground', 120);
    const r = jtLog('resolve');
    jtCheck(s.state === 'play' && r && r.outcome === 'miss',
        `escaped: the dive misses (${r?.outcome}, state ${s.state})`);
    jtCheck(h.pos.distance(hk.pos) >= TUNE.hawkStrike, `landed ${jtFix(h.pos.distance(hk.pos), 2)} u from the hare`);
});

jtTest('6. a bale push that would cut off a leveret tuft wobbles instead of moving', ()=>
{
    // the rule on its own: Field and Bale
    jtStage(0, {bench: true});
    const field = new Field(JT_POCKET_MAP);
    jtCheck(field.leveretsReachable(), 'the pocket tuft starts reachable');
    const bale = new Bale(field, {tx: 2, ty: 2});
    jtCheck(bale.push(2, 1) === 0, 'a push down into the only way in does not move it');
    jtCheck(bale.tile.x === 2 && bale.tile.y === 2 && field.get(2, 2) === 'H' && field.get(2, 1) === '.',
        'the bale and the field cells stay put');
    jtCheck(bale.bumpTime === time && field.leveretsReachable(), 'it wobbles; the tuft is still reachable');
    jtCheck(bale.push(1, 1) === 1 && bale.tile.x === 3 && field.get(2, 2) === '.' && field.get(3, 2) === 'H',
        'a push that cuts nothing off moves it a tile');
    bale.destroy();

    // in play: Rusty dashes down column 2, the hare jinks off the line just above the bale, Rusty crashes into it
    const original = STAGES[0].map;
    STAGES[0].map = JT_POCKET_MAP;
    try
    {
        const {s, h, f} = jtDuel(0, [2, 3, 1], [2, 8, 2]);
        jtStepUntil(()=> Director.attacks.length > 0, 30);
        const a = Director.attacks[0];
        if (!jtCheck(a && a.dir === 2 && a.endTile.x === 2 && a.endTile.y === 2, 'the line runs down to the bale'))
            return;
        Input.inject(1, true);
        jtStepUntil(()=> jtLog('resolve') || s.state !== 'play', 300);
        const r = jtLog('resolve');
        jtCheck(r && r.outcome === 'crash' && r.jinked, `the dash crashes (${r?.outcome})`);
        jtCheck(Score.pts.crash === TUNE.crashBonus, `CRASH +${TUNE.crashBonus} after a jink`);
        const b = s.baleAt(2, 2);
        jtCheck(b && b.bumpTime > 0 && s.field.get(2, 2) === 'H' && s.field.get(2, 1) === '.',
            'the bale wobbles and stays');
        jtCheck(s.field.leveretsReachable(), 'the leveret can still be reached');
        jtWait(.5);
        jtCheck(b && b.tile.x === 2 && b.tile.y === 2 && b.pos.distance(vec2(2.5, 2.5)) < 1e-6,
            'still on its tile later');
    }
    finally { STAGES[0].map = original; }

    // and the real stage 1 bale at (19,7) is pushed a tile by a crash along row 7
    const {s, f} = jtDuel(0, [18, 7, 1], [13, 7, 1]);
    jtStepUntil(()=> Director.attacks.length > 0, 30);
    Input.inject(0, true);
    jtStepUntil(()=> jtLog('resolve') || s.state !== 'play', 300);
    jtCheck(jtLog('resolve')?.outcome === 'crash', 'stage 1: the dash along row 7 crashes into the bale');
    jtWait(.4);
    const b = s.bales.find((b)=> b.tile.y === 7);
    jtCheck(b && b.tile.x === 20 && s.field.get(19, 7) === '.' && s.field.get(20, 7) === 'H' &&
        b.pos.distance(vec2(20.5, 7.5)) < 1e-6, `stage 1: the bale slides to (20,7) (${b?.tile})`);
});

jtTest('7. bot smoke test: stage 1 cleared in < 150 s in 8+ of 10 seeds, stage 3 in 6+ of 10', ()=>
{
    for (const [index, need] of [[0, 8], [2, 6]])
    {
        const runs = [];
        for (let seed = 1; seed <= 10; ++seed)
        {
            jtSeed(seed * 7919);
            runs.push(testSmart.play(index, 150));
        }
        const cleared = runs.filter((r)=> r.state === 'results' && r.t < 150);
        jtCheck(cleared.length >= need, `stage ${index + 1}: cleared ${cleared.length}/10 (times ` +
            runs.map((r)=> r.state === 'results' ? r.t : r.state).join(', ') + ')');
    }
    Input.inject(-1);
});

// ---------------------------------------------------------------------------------------------------------------
// extra hardening checks

jtTest('E1. hare movement: 0.1 u/f, buffered turn, late turn with cornering, reverse, stop at a wall', ()=>
{
    const s = jtStage(0, {bench: true, play: false}), h = s.hare;
    jtCheck(h.state === 'sit' && s.state === 'ready', 'the hare sits on the burrow until the first input');
    Input.inject(0, true);
    engineStep(10);
    jtCheck(s.state === 'play' && s.stageTime > 0, 'the first input starts the stage clock');
    jtCheck(h.pos.x === 14.5 && jtNear(h.pos.y, 3.5, 1e-9), `10 frames up is 1 u (${h.pos})`);
    engineStep(7); // y 4.2
    Input.inject(1);
    jtStepUntil(()=> h.dir === 1, 20);
    jtCheck(h.pos.x >= 14.5 && h.pos.y === 4.5, `a press 0.3 u before a centre turns on it (${h.pos})`);
    jtStepUntil(()=> h.pos.x >= 16.7 - 1e-9, 40); // 0.2 u past the centre of (16,4)
    Input.inject(0);
    engineStep(1);
    jtCheck(h.dir === 0, 'a press 0.2 u past a centre turns at once (late turn)');
    engineStep(1);
    jtCheck(jtNear(h.pos.x, 16.5, 1e-9), `the off-lane 0.2 u is gone in 2 frames (x ${h.pos.x})`);
    Input.inject(2);
    engineStep(1);
    jtCheck(h.dir === 2 && h.moving, 'a reverse is instant');
    jtStepUntil(()=> !h.moving, 60);
    jtCheck(h.state === 'idle' && h.pos.x === 16.5 && h.pos.y === 1.5, `stops at the fence (${h.pos})`);
});

jtTest('E2. leverets: found, follow 0.85 u apart on the path, one bank of 3 scores 600, then the stage clears', ()=>
{
    const s = jtStage(0, {bench: true}), h = s.hare;
    for (const [tx, ty] of [[14, 7], [4, 10], [26, 9]])
    {
        const n = s.line.length;
        jtCheck(jtGo(tx, ty) >= 0 && s.line.length === n + 1, `found the leveret at (${tx},${ty})`);
    }
    jtCheck(jtGo(10, 2) >= 0, 'ran back toward the burrow');
    const spaced = s.line.every((l, k)=> l.state === 'follow' && jtNear(l.behind, TUNE.leveretSpacing * (k + 1)) &&
        l.pos.distance(h.pathAt(l.behind)) < 1e-9);
    jtCheck(spaced, 'leveret k sits 0.85 k u back on the hare\'s path (' +
        s.line.map((l)=> jtFix(l.behind, 2)).join(', ') + ')');
    jtCheck(jtGo(14, 2) >= 0, 'reached the burrow');
    jtStepUntil(()=> s.state !== 'play', 180);
    jtCheck(s.banked === 3 && Score.stats.banked === 3, `all 3 banked (${s.banked})`);
    jtCheck(Score.pts.bank === 600, `one group of 3 scores 600 (${Score.pts.bank})`);
    jtCheck(s.state === 'clear', `the stage clears (${s.state})`);
    const p = Score.pts, bonus = round(TUNE.timeBonusPerSec * max(0, TUNE.par[0] - s.stageTime));
    jtCheck(p.clear === TUNE.clearBonus && p.noCatch === TUNE.noCatchBonus && p.time === bonus,
        `clear ${p.clear}, no-catch ${p.noCatch}, time ${p.time} (${jtFix(s.stageTime, 1)} s)`);
    jtCheck(Score.total === 600 + p.clear + p.noCatch + p.time, `total ${Score.total}`);
    jtWait(TUNE.clearTime + .1);
    jtCheck(s.state === 'results' && s.results?.length === 6, 'then the results with 6 score lines');
});

jtTest('E3. scoring: chain, ZIGZAG doubling, PERFECT, chain timeout, bank groups, clear bonuses', ()=>
{
    const s = jtStage(0, {bench: true}), pos = s.hare.pos;
    const jink = (sign, ttc=1)=>
    {
        const before = Score.total, r = Score.onJink(sign, ttc, pos);
        return {...r, gained: Score.total - before};
    };
    const seq = [[-1, 1, 50, 1, false], [1, 1, 200, 2, true], [1, 1, 150, 3, false], [-1, 1, 400, 4, true]];
    seq.forEach(([sign, ttc, points, chain, zigzag], i)=>
    {
        i && jtWait(1);
        const r = jink(sign, ttc);
        jtCheck(r.gained === points && r.chain === chain && r.zigzag === zigzag,
            `${sign < 0 ? 'ZIG' : 'ZAG'} ${i + 1}: +${r.gained} chain ${r.chain}${r.zigzag ? ' ZIGZAG' : ''}` +
            ` (want +${points} chain ${chain})`);
    });
    jtWait(TUNE.chainWindow + .05);
    jtCheck(Score.chain === 0, 'the chain ends 4 s after the last jink');
    let r = jink(1);
    jtCheck(r.gained === 50 && r.chain === 1, `a new chain starts at x1 (+${r.gained})`);
    jtWait(.5);
    r = jink(-1, .25);
    jtCheck(r.perfect && r.zigzag && r.gained === 50 * 2 * 2 + TUNE.perfectBonus,
        `a PERFECT ZIGZAG at chain 2: +${r.gained} (want ${50 * 2 * 2 + TUNE.perfectBonus})`);
    jtCheck(Score.stats.jinks === 6 && Score.stats.perfects === 1 && Score.stats.zigzags === 3, 'the stats add up');

    // bank groups: 100 x n(n+1)/2
    const want = [100, 300, 600, 1000, 1500, 2100];
    const got = want.map((w, i)=> Score.onBank(i + 1, pos));
    jtCheck(got.every((g, i)=> g === want[i]), `bank groups of 1-6 score ${got.join(', ')}`);

    // stage clear bonuses (design 5.5)
    Score.reset(STAGES[0]);
    let lines = Score.onClear(45.3, 0, '3/3');
    jtCheck(Score.pts.time === 294 && Score.pts.noCatch === 2000 && Score.total === 1000 + 294 + 2000,
        `clear in 45.3 s: time ${Score.pts.time}, total ${Score.total}`);
    Score.reset(STAGES[0]);
    Score.stats.catches = 1;
    lines = Score.onClear(75, 0, '3/3');
    jtCheck(Score.pts.time === 0 && Score.pts.noCatch === 0 && Score.total === 1000 && lines.length === 6,
        `over par and caught once: total ${Score.total}`);
});

jtTest('E4. no attack before the first-attack time: stage 1 fox at 6 s, stage 2 hawk at 8 s', ()=>
{
    // stage 1: Rusty stands at his spawn, the hare idles 5 tiles along his row; only the clock holds him back
    let s = jtStage(0, {bench: true});
    const f = s.predators[0];
    delete f.enterTime;
    f.chooseDir = ()=> -1; // he never walks off
    jtPlaceHare(6, 13, 3);
    let entered, granted;
    jtStepUntil(()=>
    {
        if (f.entered && entered === undefined) entered = s.stageTime;
        if (Director.attacks.length && granted === undefined) granted = s.stageTime;
        return granted !== undefined || s.stageTime > 8;
    }, 1000);
    jtCheck(jtNear(entered, TUNE.foxEnterTime, .02), `Rusty enters at ${jtFix(entered)} s`);
    jtCheck(granted >= TUNE.firstAttack[0] && granted < TUNE.firstAttack[0] + .05,
        `his first attack starts at ${jtFix(granted)} s, never before 6`);

    // stage 2: the hawk arrives at 6 s and first attacks at 8 s, at a hare idling in the open
    s = jtStage(1, {bench: 'foxes'});
    const hk = s.hawk;
    jtPlaceHare(3, 6, 1);
    let arrived;
    granted = undefined;
    jtStepUntil(()=>
    {
        if (hk.state !== 'away' && arrived === undefined) arrived = s.stageTime;
        if (Director.attacks.length && granted === undefined) granted = s.stageTime;
        return granted !== undefined || s.stageTime > 10;
    }, 1000);
    jtCheck(jtNear(arrived, TUNE.hawkArrive, .02), `the hawk arrives at ${jtFix(arrived)} s`);
    jtCheck(granted >= TUNE.hawkFirst && granted < TUNE.hawkFirst + .05,
        `its first attack starts at ${jtFix(granted)} s`);
});

jtTest('E5. the burrow is safe, and leaving it gives 1 s of grace', ()=>
{
    const s = jtStage(0, {bench: true}), h = s.hare, f = s.predators[0];
    jtPlaceHare(14, 2, 0);
    jtPlaceFox(f, 9, 2, 1);
    f.chooseDir = ()=> -1;
    let grantable = false;
    jtStepUntil(()=> (grantable ||= Director.canGrant(f), false), 120);
    jtCheck(!grantable && !h.isTargetable() && !h.isVulnerable(), 'no token while the hare sits on the burrow');
    jtCheck(s.state === 'play' && !Director.attacks.length, 'no attack, not caught');
    Input.inject(0); // up, off the burrow
    jtStepUntil(()=> !h.onBurrow(), 20);
    const left = time;
    jtCheck(jtNear(h.graceUntil - left, TUNE.burrowGrace), 'the exit grace runs 1 s');
    jtStepUntil(()=> h.isTargetable(), 120);
    jtCheck(jtNear(time - left, TUNE.burrowGrace, JT_FRAME + 1e-9), `targetable ${jtFix(time - left)} s after leaving`);
});

jtTest('E6. the hawk never dives at a hare in a tuft or on ice', ()=>
{
    for (const [index, cover, open, what] of [[1, [14, 4], [13, 4], 'tuft'], [4, [6, 8], [6, 7], 'ice']])
    {
        const s = jtStage(index, {bench: 'foxes'}), hk = s.hawk;
        s.stageTime = 9;
        Director.nextAllowed = 0;
        hk.setState('idle');
        hk.cooldownUntil = 0;
        jtPlaceHare(cover[0], cover[1], 1);
        jtCheck(what === 'tuft' ? s.field.isTuft(...cover) : s.field.isIce(...cover),
            `stage ${index + 1}: (${cover}) is ${what}`);
        jtWait(2);
        jtCheck(!Director.attacks.length && !jtLog('grant'),
            `stage ${index + 1}: no dive for 2 s at a hare on ${what}`);
        jtPlaceHare(open[0], open[1], 1);
        jtStepUntil(()=> Director.attacks.length > 0, 30);
        jtCheck(Director.attacks[0]?.pred === hk, `stage ${index + 1}: in the open next to it, it dives`);
    }
});

jtTest('E7. crossing a fox lane at right angles is safe; a reversal under the hawk is still caught', ()=>
{
    // Rusty stands at (6,8) facing along row 8; the hare runs up column 11 across it, 5 tiles from him
    const s = jtStage(0, {bench: true}), h = s.hare;
    s.stageTime = 7;
    Director.nextAllowed = 0;
    const f = jtPlaceFox(s.predators[0], 6, 8, 1);
    f.chooseDir = ()=> -1;
    jtPlaceHare(11, 4, 0);
    Input.inject(0, true);
    let crossed = false;
    jtStepUntil(()=> (crossed ||= jtNear(h.pos.y, 8.5, .051)) && h.pos.y > 10 || Director.attacks.length > 0, 120);
    jtCheck(crossed && !Director.attacks.length && !jtLog('grant'), 'no attack on a hare crossing the row');
    jtPlaceHare(11, 8, 1);
    Input.inject(-1);
    jtStepUntil(()=> Director.attacks.length > 0, 30);
    jtCheck(Director.attacks[0]?.pred === f, 'the same hare idling on the row is attacked');

    // the hawk: reversing during its telegraph flips the shadow to the other side, the dive still lands on the hare
    const run = jtHawkRun(), a = run.a;
    if (!jtCheck(run.hk.state === 'telegraph' && a, 'the hawk attacks the runner')) return;
    jtStepUntil(()=> a.timeToContact() <= .6, 60);
    Input.inject(3, true);
    engineStep(1);
    jtCheck(run.h.dir === 3 && run.hk.pos.x < run.h.pos.x,
        'after the reversal the shadow leads the hare the other way');
    jtStepUntil(()=> run.s.state !== 'play' || run.hk.state === 'ground', 120);
    jtCheck(run.s.state === 'caught' && run.s.caughtBy === run.hk && !jtLog('jink'),
        'reversing does not escape the hawk');
});

jtTest('E8. a catch scatters the whole line into free tufts; 0 lives is game over; R retries', ()=>
{
    const s = jtStage(0, {bench: true}), h = s.hare;
    jtGo(14, 7);
    jtGo(4, 10);
    jtCheck(s.line.length === 2, `two leverets in the line (${s.line.length})`);
    jtWait(.5);
    // Rusty pops up on the hare's tile: a contact catch, and the last life goes
    s.lives = 1;
    const t = h.mover.tile(), f = s.predators[0];
    jtPlaceFox(f, t.x, t.y, h.dir);
    f.chooseDir = ()=> -1;
    jtStepUntil(()=> s.state !== 'play', 60);
    jtCheck(s.state === 'caught' && s.caughtBy === f, `caught by contact (state ${s.state})`);
    const scattered = s.leverets.filter((l)=> l.state === 'scatter');
    jtCheck(!s.line.length && scattered.length === 2, 'the whole line scatters');
    jtWait(TUNE.scatterTime + .05);
    const hidden = s.leverets.filter((l)=> l.state === 'hidden');
    const tufts = new Set(hidden.map((l)=> l.tuft));
    jtCheck(hidden.length === 3 && tufts.size === 3 && hidden.every((l)=> l.tuft.leveret &&
        s.field.get(l.tuft.tile.x, l.tuft.tile.y) === 'L' && l.pos.distance(l.tuft.pos) < 1e-9),
        'all three hide again, each in a tuft of its own');
    jtStepUntil(()=> s.state !== 'caught', 120);
    jtCheck(s.state === 'gameover' && s.lives === 0, `game over at 0 lives (${s.state})`);
    jtWait(.6);
    Input.injectAction('restart');
    jtStepUntil(()=> s.state !== 'gameover', 5);
    jtCheck(s.state === 'intro' && s.lives === TUNE.lives && Score.total === 0 && s.banked === 0,
        `R retries the stage (${s.state}, ${s.lives} lives)`);
});

/** Play a stage for seconds of game time with a driver, checking the fairness rules and invariants every frame;
 *  restarts the stage after a game over or a clear; returns {frames, grants, jinks, catches, clears, problems} */
function jtSoak(index, seconds, drive)
{
    const stats = {grants: 0, jinks: 0, catches: 0, clears: 0, reversals: 0, problems: []};
    const problem = (text)=> stats.problems.length < 8 &&
        stats.problems.push(`stage ${index + 1} t ${jtFix(time, 2)}: ${text}`);
    let s = jtStage(index), logAt = 0, lastResolve, respawnAt = -1e9, catches = 0, lastState = s.state;
    let liveBefore, total = 0;
    const gap = TUNE.attackGap[index], before = new Map();
    const own = ()=> s.predators.forEach((p)=> p.mover.jtOwner = p);
    own();
    const restart = ()=>
    {
        s = jtStage(index);
        own();
        logAt = 0;
        lastResolve = liveBefore = undefined;
        respawnAt = -1e9;
        catches = total = 0;
        lastState = s.state;
        before.clear();
    };
    // walking predators reverse only on a tile centre, at most once every reverseMinGap s (design 3.5)
    const turnTo = GridMover.prototype.turnTo;
    GridMover.prototype.turnTo = function(d, type)
    {
        const p = this.jtOwner;
        if (p && p.state === 'stalk' && this.moving && d === dirOpposite(this.dir))
        {
            abs(this.alongOffset()) > 1e-6 && problem(`${p.name} reversed ${jtFix(this.alongOffset())} u off a centre`);
            time - (p.jtReversed ?? -1e9) < TUNE.reverseMinGap - 1e-6 &&
                problem(`${p.name} reversed again ${jtFix(time - p.jtReversed)} s later`);
            p.jtReversed = time;
            ++stats.reversals;
        }
        return turnTo.call(this, d, type);
    };
    const end = time + seconds;
    let frames = 0;
    try
    {
        while (time < end && frames < seconds * 60 * 4)
        {
            drive(s);
            engineStep(1);
            ++frames;

            // one token, held by a predator in an attacking state; nobody else attacking (in play: a catch freezes
            // everything until the predators poof home)
            const attacks = Director.attacks;
            attacks.length > 1 && problem(`${attacks.length} live attacks`);
            const live = attacks[0];
            if (live && live.pred.attack !== live) problem(`${live.pred.name} does not hold its attack`);
            if (s.state === 'play')
                for (const p of s.predators)
                    if (['telegraph', 'strike', 'dive'].includes(p.state) && (!live || live.pred !== p))
                        problem(`${p.name} is in ${p.state} without the token`);

            // while an attack is live the other walking predators stand still and watch (a skid or crash of an
            // earlier attack may finish)
            if (s.state === 'play' && live && live === liveBefore)
                for (const p of s.predators)
                    if (p !== live.pred && !(p instanceof Hawk) && p.isOut() && before.has(p) &&
                        !['skid', 'crash', 'dizzy'].includes(p.state) && p.pos.distance(before.get(p)) > 1e-9)
                        problem(`${p.name} moved (${p.state}) during ${live.pred.name}'s attack`);
            liveBefore = live;
            for (const p of s.predators)
                before.set(p, p.pos.copy());

            // nobody leaves the walkable tiles or the number line; points are never taken back
            const h = s.hare, ht = h.mover.tile();
            Number.isFinite(h.pos.x + h.pos.y) && s.field.isWalk('hare', ht.x, ht.y) ||
                problem(`the hare is at ${h.pos} (${s.field.get(ht.x, ht.y)})`);
            for (const p of s.predators)
            {
                const t = s.field.tileOf(p.pos);
                Number.isFinite(p.pos.x + p.pos.y) || problem(`${p.name} is at ${p.pos}`);
                p instanceof Hawk || !p.isOut() || s.field.isWalk('pred', t.x, t.y) ||
                    problem(`${p.name} (${p.state}) is on ${s.field.get(t.x, t.y)} at ${p.pos}`);
            }
            Score.total >= total || problem(`the score went down from ${total} to ${Score.total}`);
            total = Score.total;

            // the log: gaps after a resolve, the respawn block, jinks
            if (Score.stats.catches > catches)
            {
                // a catch: never on the burrow, while invulnerable or in the exit grace, or by a dizzy predator
                catches = Score.stats.catches;
                ++stats.catches;
                lastResolve = undefined;
                const by = s.caughtBy;
                (time < h.invulnUntil || time < h.graceUntil || h.onBurrow()) &&
                    problem(`caught on the burrow or while protected, by ${by?.name}`);
                by && ['dizzy', 'crash', 'enter'].includes(by.state) && !(by instanceof Hawk) &&
                    problem(`caught by ${by.name} in ${by.state}`);
            }
            if (lastState === 'caught' && s.state === 'play')
                respawnAt = time;
            lastState = s.state;
            for (; logAt < Director.log.length; ++logAt)
            {
                const e = Director.log[logAt];
                if (e.ev === 'resolve')
                    lastResolve = e;
                else if (e.ev === 'jink')
                    ++stats.jinks;
                else if (e.ev === 'grant')
                {
                    ++stats.grants;
                    const wait = lastResolve ? gap + (lastResolve.jinked ? TUNE.jinkGrace : 0) : 0;
                    if (lastResolve && e.t < lastResolve.t + wait - 1e-6)
                        problem(`${e.pred} granted ${jtFix(e.t - lastResolve.t)} s after a resolve (gap ${wait})`);
                    if (e.t < respawnAt + TUNE.respawnNoAttack - 1e-6)
                        problem(`${e.pred} granted ${jtFix(e.t - respawnAt)} s after a respawn`);
                    if (s.stageTime < s.predators.find((p)=> p.name === e.pred).firstAttackTime() - 1e-6)
                        problem(`${e.pred} granted at stage time ${jtFix(s.stageTime)}`);
                    lastResolve = undefined;
                }
            }

            // leverets are never lost or doubled; the L cells match the hidden ones
            const field = s.field, lv = s.leverets;
            const hidden = lv.filter((l)=> l.state === 'hidden' || l.state === 'scatter').length;
            const home = lv.filter((l)=> l.state === 'bank' || l.state === 'home').length;
            hidden + s.line.length + home === s.leveretTotal && home === s.banked ||
                problem(`leverets: ${hidden} hidden + ${s.line.length} in line + ${home} home != ${s.leveretTotal}`);
            jtCount(field, 'L') === hidden || problem(`${jtCount(field, 'L')} L cells for ${hidden} hidden leverets`);

            // bales sit on their H cells, and never shut a leveret off
            s.bales.every((b)=> field.get(b.tile.x, b.tile.y) === 'H') && jtCount(field, 'H') === s.bales.length ||
                problem('a bale is off its H cell');
            frames % 30 || field.leveretsReachable() || problem('a hidden leveret can not be reached');

            if (s.state === 'gameover' || s.state === 'results')
            {
                s.state === 'results' && ++stats.clears;
                restart();
            }
        }
    }
    finally { GridMover.prototype.turnTo = turnTo; }
    stats.frames = frames;
    return stats;
}

/** A random driver: a new direction every 0.15-1 s, sometimes letting go */
function jtRandomDriver()
{
    let next = 0;
    return ()=>
    {
        if (time < next) return;
        next = time + rand(.15, 1);
        const d = randInt(-1, 4);
        Input.inject(d, d >= 0 && rand() < .6);
    };
}

jtTest('E9. soak, every stage: one token, watchers freeze, gaps and grace, respawn block, fair catches, ' +
    'predator reversals, leverets and bales consistent', ()=>
{
    const totals = {grants: 0, jinks: 0, catches: 0, clears: 0, reversals: 0};
    for (let index = 0; index < STAGES.length; ++index)
    for (const [label, drive] of [['bot', ()=> testSmart.tick()], ['random', jtRandomDriver()]])
    {
        jtSeed(1000 + index * 17 + label.length);
        testSmart.g = undefined;
        const r = jtSoak(index, 90, drive);
        for (const k in totals) totals[k] += r[k];
        jtCheck(!r.problems.length, `stage ${index + 1} ${label} 90 s: ${r.grants} attacks, ${r.jinks} jinks, ` +
            `${r.catches} catches, ${r.clears} clears, ${r.reversals} predator reversals` +
            (r.problems.length ? '\n' + r.problems.join('\n') : ''));
    }
    Input.inject(-1);
    jtCheck(totals.grants > 50 && totals.jinks > 20 && totals.catches > 5 && totals.reversals > 5,
        `the soak saw real play: ${totals.grants} attacks, ${totals.jinks} jinks, ${totals.catches} catches, ` +
        `${totals.reversals} predator reversals`);
});

jtTest('E10. no game top-level name clashes with the engine or a browser global; the scripts match index.html',
    async ()=>
{
    // the test page loads the same game scripts, in the same order, as the game
    const page = await (await fetch('../index.html', {cache: 'no-store'})).text();
    const gameScripts = [...page.matchAll(/<script src="(src\/[^"]+)"/g)].map((m)=> m[1]);
    const ours = [...document.scripts].map((s)=> s.getAttribute('src') || '').filter((s)=> s.startsWith('../src/'))
        .map((s)=> s.slice(3));
    jtCheck(gameScripts.length > 10 && gameScripts.join() === ours.join(),
        `tests/index.html loads index.html's ${gameScripts.length} game scripts in order`);

    // every top-level declaration of the game and of these dev scripts
    const names = new Map(), twice = [];
    for (const file of [...gameScripts, 'tests/bot.js', 'tests/tests.js'])
    {
        const text = await (await fetch('../' + file, {cache: 'no-store'})).text();
        for (const m of text.matchAll(/^(?:let|const|var|function|class|async\s+function)\s+([A-Za-z_$][\w$]*)/gm))
        {
            names.has(m[1]) && twice.push(`${m[1]} (${names.get(m[1])}, ${file})`);
            names.set(m[1], file);
        }
    }
    jtCheck(!twice.length, 'every top-level name is declared once' + (twice.length ? ': ' + twice.join(' ') : ''));

    // ask a page that loaded only the engine, and a blank one, whether each name exists there
    const frameWith = (html)=> new Promise((done)=>
    {
        const frame = document.createElement('iframe');
        frame.style.display = 'none';
        frame.onload = ()=> done(frame);
        frame.srcdoc = html;
        document.body.append(frame);
    });
    const engine = await frameWith('<script src="../vendor/littlejs/littlejs.js"></script>');
    const blank = await frameWith('');
    const exists = (frame, name)=> frame.contentWindow.eval(`typeof ${name}`) !== 'undefined';
    jtCheck(exists(engine, 'engineInit') && exists(engine, 'drawTile') && !exists(blank, 'engineInit'),
        'the engine-only page has the engine');
    const clashes = [...names.keys()].filter((n)=> exists(engine, n) && !exists(blank, n));
    const browser = [...names.keys()].filter((n)=> exists(blank, n));
    jtCheck(!clashes.length,
        `${names.size} names, none declared by the engine` + (clashes.length ? ': ' + clashes : ''));
    jtCheck(!browser.length, 'none shadows a browser global' + (browser.length ? ': ' + browser : ''));
    engine.remove();
    blank.remove();
});

jtTest('E12. review fixes: hold + tap turns step a row, no reverse or walk into a solid, standoff, dizzy grace, ' +
    'BONK only ahead, the dive hits a hare in a tuft, the hawk glide-in, PERFECT only when it escapes, taps', ()=>
{
    // hold Right and tap Down for a few frames just before a centre: one row down and on right, the dash misses
    for (const tap of [2, 5, 8])
    {
        const {s, h} = jtDuel(0, [10, 8, 1], [4, 8, 1]);
        Input.inject(1, true);
        jtStepUntil(()=> Director.attacks.length > 0 && jtNear(h.pos.x - floor(h.pos.x), .1, 1e-6), 60);
        Input.inject(2, true);
        engineStep(tap);
        Input.injectHold(1); // Down let go, Right still down
        jtStepUntil(()=> jtLog('resolve') || s.state !== 'play', 120);
        jtCheck(s.state === 'play' && jtLog('jink') && jtNear(h.pos.y, 7.5, 1e-9) && h.dir === 1,
            `hold right, tap down ${tap} frames: a step to row 7 and on right, escaped (${s.state}, ${h.pos})`);
        Input.inject(-1);
    }

    // a reverse right after a buffered turn, on a centre with the fence behind, is ignored; it never enters it
    let s = jtStage(0, {bench: true}), h = s.hare;
    jtPlaceHare(10, 1, 1);
    Input.inject(1, true);
    jtStepUntil(()=> jtNear(h.pos.x, 11.3, 1e-6), 30);
    Input.inject(0, true);
    jtStepUntil(()=> h.dir === 0, 10);
    Input.inject(2, true);
    engineStep(20);
    let t = h.mover.tile();
    jtCheck(s.field.isWalk('hare', t.x, t.y) && h.pos.y >= 1.5, `no reverse into the fence (${h.pos})`);

    // a bale pushed onto the tile the hare is leaving its centre for: the hare stops on the centre
    jtPlaceHare(22, 7, 3);
    Input.inject(3, true);
    jtStepUntil(()=> jtNear(h.pos.x, 21.5, 1e-9), 30);
    jtCheck(s.baleAt(19, 7).push(1, 1) === 1 && s.field.get(20, 7) === 'H', 'the bale slides onto (20,7)');
    engineStep(14);
    jtCheck(h.pos.x === 21.5 && h.state === 'idle', `the hare stops before the bale (${h.pos}, ${h.state})`);
    Input.inject(-1);

    // the standoff: a fox let loose anywhere 4+ tiles from an idle hare starts a telegraphed attack, it never just
    // walks into the hare
    let lines = 0, walkedIn = 0;
    for (let k = 0; k < 16; ++k)
    {
        const duel = jtDuel(0, [14, 8, 1], [1, 1, 1]), f = duel.f;
        let tx, ty;
        do { tx = randInt(1, 29); ty = randInt(1, 14); }
        while (!duel.s.field.isWalk('pred', tx, ty) || abs(tx - 14) + abs(ty - 8) < 4);
        jtPlaceFox(f, tx, ty, 1);
        jtStepUntil(()=> Director.attacks.length > 0 || duel.s.state !== 'play', 600);
        Director.attacks.length ? ++lines : duel.s.state !== 'play' && ++walkedIn;
    }
    jtCheck(lines === 16 && !walkedIn, `the standoff: ${lines}/16 attacks telegraphed, ${walkedIn} walk-in catches`);

    // a dizzy fox the hare runs through wakes up harmless for dizzyRecover s
    ({s, h} = jtDuel(0, [6, 8, 1], [12, 8, 3]));
    let f = s.predators[0];
    f.cooldownUntil = 1e9;
    f.makeDizzy(100);
    Input.inject(1, true);
    jtStepUntil(()=> h.pos.distance(f.pos) < .6, 120);
    f.dizzyTime = f.stateTime; // wakes up now, with the hare inside it
    jtStepUntil(()=> h.pos.x > 14 || s.state !== 'play', 60);
    jtCheck(s.state === 'play', `running through a fox as it wakes up is safe (${s.state})`);
    Input.inject(-1);

    // a dash never BONKs a predator behind it: Ginger 0.5 u behind Rusty as he dashes at an idle hare
    ({s, h, f} = jtDuel(2, [17, 7, 1], [13, 7, 1]));
    const g = s.predators.find((p)=> p.name === 'Ginger');
    jtPlaceFox(g, 12, 7, 1);
    g.mover.pos.x = g.pos.x = 13; // half a tile behind Rusty, frozen
    g.chooseDir = ()=> -1;
    g.cooldownUntil = 1e9;
    jtStepUntil(()=> jtLog('resolve') || s.state !== 'play', 120);
    jtCheck(!Score.stats.bonks && s.caughtBy === f, `no BONK from behind, the dash catches the hare (${s.state})`);

    // the hawk's dive catches a hare running straight along its lane onto a tuft (cover only stops a new attack)
    s = jtStage(1, {bench: 'foxes'});
    const hk = s.hawk;
    h = s.hare;
    s.stageTime = 8.5;
    Director.nextAllowed = 0;
    hk.setState('idle');
    hk.cooldownUntil = 0;
    jtPlaceHare(1, 5, 1);
    Input.inject(1, true);
    jtStepUntil(()=> s.state !== 'play', 200);
    t = h.mover.tile();
    jtCheck(s.caughtBy === hk && s.field.isTuft(t.x, t.y), `caught by the dive on a tuft at (${t})`);
    Input.inject(-1);

    // a turn while the hawk's shadow glides in is no jink: it re-aims onto the new lane
    const run = jtHawkRun(), ht = run.h.mover.tile(), up = run.s.field.isWalk('hare', ht.x, ht.y + 1) ? 0 : 2;
    Input.inject(up, true);
    jtStepUntil(()=> run.h.dir === up, 20);
    engineStep(1);
    jtCheck(run.a && !run.a.jinked && run.a.axis === 0 && !run.a.committed && time - run.a.start < TUNE.hawkGlideIn,
        'a turn in the glide-in: no jink, the shadow takes the new lane');
    Input.inject(-1);

    // PERFECT needs a time to contact the hare can still escape at
    for (const [press, perfect, escapes] of [[.07, false, false], [.1, true, true]])
    {
        ({s, h} = jtDuel(0, [12, 8, 1], [7, 8, 1]));
        jtStepUntil(()=> Director.attacks.length && Director.attacks[0].timeToContact(h.pos) - JT_FRAME <= press, 120);
        Input.inject(0, true);
        jtStepUntil(()=> jtLog('resolve') || s.state !== 'play', 120);
        const jink = jtLog('jink');
        jtCheck(jink && jink.perfect === perfect && (s.state === 'play') === escapes,
            `a jink at time to contact ${jtFix(jink?.ttc)}: PERFECT ${jink?.perfect}, ${s.state}`);
        Input.inject(-1);
    }

    // the results and game over screens by a tap: RETRY button, anywhere else NEXT; any tap retries a game over
    for (const [where, stage] of [['retry', 0], ['next', 1]])
    {
        s = jtStage(0, {bench: true});
        jtWait(.5);
        s.stageClear();
        jtStepUntil(()=> s.state === 'results', 300);
        jtWait(.7);
        const b = s.resultsButtons()[0];
        Input.injectAction('tap', where === 'retry' ? vec2(b.x + 4, b.y + 4) : vec2(100, 100));
        engineStep(1);
        jtCheck(s.state === 'intro' && s.stageIndex === stage,
            `a tap on ${where}: stage ${s.stageIndex + 1} (${s.state})`);
    }
    s = jtStage(0, {bench: true});
    s.setState('gameover');
    jtWait(.6);
    Input.injectAction('tap', vec2(240, 135));
    engineStep(1);
    jtCheck(s.state === 'intro', `a tap on the game over card retries (${s.state})`);
});

/** Runs inside a frame holding the real game page (not headless), so every render path draws: each stage through
 *  its intro, ready keycaps, play with turning (trail, danger lines, callouts, catches), a forced clear and the
 *  results with the gold route; then the game over card and the title; returns the state each stage ended in */
function jtRenderDrive()
{
    setEngineManualStep(true);
    const step = (n)=> { for (let i = 0; i < n; ++i) engineStep(1); };
    const ended = [];
    for (let n = 0; n < STAGES.length; ++n)
    {
        PlayScene.stageIndex = n;
        setScene(PlayScene);
        step(70);
        for (let k = 0, d = 0; k < 40; ++k)
        {
            d = (d + (k % 3 ? 1 : 3)) % 4;
            Input.inject(d, true);
            step(15);
        }
        Input.inject(-1);
        step(30); // settle first: a catch here would skip the forced clear, so the wait below comes after it
        for (let i = 0; i < 400 && PlayScene.state !== 'play'; ++i)
        {
            PlayScene.state === 'gameover' && setScene(PlayScene);
            PlayScene.state === 'ready' && Input.inject(0);
            step(1);
        }
        PlayScene.state === 'play' && PlayScene.stageClear();
        step(60 * 4);
        ended.push(PlayScene.state);
    }
    PlayScene.stageIndex = 0;
    setScene(PlayScene);
    step(70);
    Input.inject(0);
    step(5);
    PlayScene.setState('gameover');
    step(60);
    setScene(TitleScene);
    step(30);
    return ended;
}

jtTest('E11. render smoke: the game page itself draws every stage, the results, game over and the title ' +
    'without an error', async ()=>
{
    // the real index.html in a frame, with an error hook ahead of the engine; its script and link URLs are made
    // absolute first, as a srcdoc frame fetches relative ones against /tests/ before the <base> applies (a 404 each)
    const root = new URL('../', location.href).href;
    const page = (await (await fetch('../index.html', {cache: 'no-store'})).text())
        .replace(/(<(?:script|link)\b[^>]*?\s(?:src|href)=")(?![a-z]+:|\/)/gi, '$1' + root);
    const hook = `<base href="${root}"><script>window.JINK_TEST = true; window.jtErrors = [];` +
        'addEventListener("error", (e)=> jtErrors.push(String(e.message)));' +
        'addEventListener("unhandledrejection", (e)=> jtErrors.push(String(e.reason)));' +
        'const jtConsoleError = console.error; console.error = (...a)=> { jtErrors.push(a.join(" ")); ' +
        'jtConsoleError(...a); };</script>';
    const frame = document.createElement('iframe');
    frame.style.cssText = 'position:absolute; left:-2000px; top:0; width:480px; height:270px; border:0';
    const loaded = new Promise((done)=> frame.onload = done);
    frame.srcdoc = page.replace(/<head>/i, '<head>' + hook);
    document.body.append(frame);
    await loaded;
    try
    {
        const w = frame.contentWindow;
        await w.eval('engineInitDone');
        jtCheck(w.eval('getScene() === TitleScene && !headlessMode && !!SPR.hare_side.tile.textureInfo.image'),
            'the game boots to the title, not headless, sprites drawn');
        let ended;
        try { ended = w.eval('(' + jtRenderDrive + ')()'); }
        catch (error) { w.jtErrors.push('thrown: ' + (error.stack || error)); }
        jtCheck(ended && ended.every((state)=> state === 'results'),
            `every stage reached its results screen (${ended})`);
        const errors = w.jtErrors;
        jtCheck(!errors.length,
            'no errors while drawing' + (errors.length ? ': ' + errors.slice(0, 3).join(' | ') : ''));
    }
    finally { frame.remove(); }
});

// ---------------------------------------------------------------------------------------------------------------
// M2: the boar, THUMP, pause and restart, the save

/** A boar duel on stage 4: everyone benched, the boar and the hare placed on a row, the clock past its first attack */
function jtBoarDuel(hare, boar)
{
    const s = jtStage(3, {bench: true});
    s.stageTime = TUNE.boarFirst + 1;
    Director.nextAllowed = 0;
    const b = s.predators.find((p)=> p instanceof Boar);
    const h = jtPlaceHare(...hare);
    jtPlaceFox(b, ...boar);
    return {s, h, b};
}

jtTest('E13. the boar: a thick 0.9 s line, it charges to the wall without a skid, crashes dizzy 1.6 s, bowls a ' +
    'fox over and pushes a bale 2 tiles', ()=>
{
    jtCheck(jtStage(5, {bench: true}).predators.some((p)=> p instanceof Boar), 'stage 6 has the boar too');

    // the charge: the hare jinks off the line from rest, the boar runs on to the fence
    let {s, h, b} = jtBoarDuel([14, 13, 3], [2, 13, 1]);
    jtCheck(!!b, 'stage 4 has the boar');
    jtStepUntil(()=> Director.attacks.length > 0, 60);
    const a = Director.attacks[0];
    if (!jtCheck(a && a.pred === b, 'the boar is granted the attack')) return;
    jtCheck(a.thick && jtNear(a.telegraph, TUNE.boarTelegraph), 'a thick line for 0.9 s');
    Input.inject(2, true);
    jtStepUntil(()=> a.jinked, 30);
    jtCheck(a.jinked, 'the hare jinks off it from rest');
    Input.inject(-1);
    const seen = new Set();
    jtStepUntil(()=> { seen.add(b.state); return b.state === 'crash' || s.state !== 'play'; }, 300);
    jtCheck(!seen.has('skid') && b.state === 'crash', `it never skids and crashes at the end (${[...seen]})`);
    jtCheck(b.pos.x > 27.9, `at the fence (x ${jtFix(b.pos.x)})`);
    jtStepUntil(()=> b.state === 'dizzy', 60);
    jtCheck(jtNear(b.dizzyTime, TUNE.boarDizzy), `dizzy ${TUNE.boarDizzy} s`);
    jtCheck(s.state === 'play' && Score.stats.catches === 0, 'the hare was never caught');

    // a fox in the way is bowled over and the charge goes on
    ({s, h, b} = jtBoarDuel([14, 13, 3], [2, 13, 1]));
    const f = jtPlaceFox(s.predators.find((p)=> p instanceof Fox), 8, 13, 3);
    f.cooldownUntil = 1e9; // it only stands in the way
    jtStepUntil(()=> Director.attacks.length > 0, 60);
    Input.inject(2, true);
    jtStepUntil(()=> f.state === 'bowled' || s.state !== 'play', 300);
    jtCheck(f.state === 'bowled', `the fox is bowled over (${f.state})`);
    jtCheck(b.state === 'strike', 'the charge goes on');
    jtCheck(Score.stats.bonks === 1 && Score.pts.bonk === TUNE.bowledBonus, `+${TUNE.bowledBonus} BOWLED`);
    jtStepUntil(()=> f.state === 'dizzy', 120);
    jtCheck(f.state === 'dizzy' && jtNear(f.dizzyTime, TUNE.dizzyBowled), `then the fox is dizzy ${TUNE.dizzyBowled} s`);
    Input.inject(-1);

    // a bale at the end of the charge is pushed 2 tiles
    ({s, h, b} = jtBoarDuel([10, 9, 3], [3, 9, 1]));
    const bale = s.baleAt(14, 9);
    jtCheck(!!bale, 'the bale stands at (14,9)');
    jtStepUntil(()=> Director.attacks.length > 0, 60);
    Input.inject(2, true);
    jtStepUntil(()=> b.state === 'crash' || s.state !== 'play', 300);
    Input.inject(-1);
    jtWait(.5);
    jtCheck(bale && bale.tile.x === 16 && bale.tile.y === 9, `it slides to (16,9) (${bale && bale.tile})`);
});

jtTest('E14. THUMP: from stage 2, +1 a jink and +2 a PERFECT up to 3; a full THUMP stops a dash in range and ' +
    'stuns, leaves one out of range, and startles a telegraphing hawk', ()=>
{
    let s = jtStage(0, {bench: true});
    Thump.add(3);
    jtCheck(!Thump.enabled() && Thump.pips === 0, 'stage 1 has no THUMP');

    s = jtStage(1, {bench: true});
    jtCheck(Thump.enabled() && Thump.pips === 0, 'stage 2 starts with an empty meter');
    Score.onJink(1, 1, s.hare.pos, false);
    jtCheck(Thump.pips === 1, '+1 for a jink');
    Score.onJink(-1, .2, s.hare.pos, true);
    jtCheck(Thump.pips === 3 && Thump.ready(), '+2 for a PERFECT, full at 3');
    Score.onJink(1, 1, s.hare.pos, false);
    jtCheck(Thump.pips === 3, 'it stays at 3');
    jtWait(1); // let the slow motion go by

    // a dash coming at the hare stops dead inside the ring
    const {f} = jtDuel(1, [14, 1, 3], [8, 1, 1]);
    jtStepUntil(()=> Director.attacks[0]?.phase === 'strike', 90);
    jtStepUntil(()=> f.pos.distance(PlayScene.hare.pos) < 3, 30);
    Thump.pips = TUNE.thumpPips;
    Input.injectAction('thump');
    engineStep(1);
    const r = Director.log.find((e)=> e.ev === 'resolve');
    jtCheck(r && r.outcome === 'thump', `the dash resolves as THUMPed (${r?.outcome})`);
    jtCheck(f.state === 'dizzy' && jtNear(f.dizzyTime, TUNE.thumpStun), `the fox is dizzy ${TUNE.thumpStun} s`);
    jtCheck(Thump.pips === 0, 'the meter empties');
    jtWait(.5);
    jtCheck(PlayScene.state === 'play' && Score.stats.catches === 0, 'the hare is safe');

    // one out of range is not touched
    const far = jtDuel(1, [24, 1, 3], [4, 1, 1]);
    far.f.cooldownUntil = 1e9;
    Thump.pips = TUNE.thumpPips;
    Input.injectAction('thump');
    engineStep(1);
    jtCheck(far.f.state === 'stalk' && Thump.pips === 0, 'a fox 20 tiles off keeps stalking');

    // the hawk telegraphing near the hare startles and flaps off
    const {hk, h} = jtHawkRun();
    jtCheck(hk.state === 'telegraph', 'the hawk telegraphs');
    // its shadow leads the running hare; wait until it is within the startle radius
    jtStepUntil(()=> hk.state !== 'telegraph' || hk.pos.distance(h.pos) <= TUNE.thumpHawkRadius - .5, 60);
    jtCheck(hk.state === 'telegraph', `the shadow closes to ${jtFix(hk.pos.distance(h.pos))} u, still telegraphing`);
    Thump.pips = TUNE.thumpPips;
    Input.injectAction('thump');
    engineStep(1);
    jtCheck(hk.state === 'takeoff' && !Director.attacks.length, `it startles and flies off (${hk.state})`);
});

jtTest('E15. pause stops the stage clock and the animals, P resumes; holding R restarts once, not again until ' +
    'it is let go', ()=>
{
    const s = jtStage(0);
    jtWait(.5);
    Input.injectAction('pause');
    engineStep(1);
    jtCheck(s.isPaused && paused, 'P pauses');
    const t = s.stageTime, at = s.hare.pos.copy();
    engineStep(60);
    jtCheck(s.stageTime === t && s.hare.pos.distance(at) === 0, 'the clock and the hare stand still');
    Input.injectAction('pause');
    engineStep(1);
    jtCheck(!s.isPaused && !paused, 'P resumes');
    engineStep(10);
    jtCheck(s.stageTime > t, 'the clock runs again');

    let restarts = 0;
    const restart = PlayScene.restart;
    PlayScene.restart = function() { ++restarts; return restart.call(this); };
    try
    {
        for (let i = 0; i < 40; ++i) { Input.injectAction('restart'); engineStep(1); }
        jtCheck(restarts === 1, `holding R 0.66 s restarts once (${restarts})`);
        // R stays held through the new intro and on into play
        for (let i = 0; i < 120 && PlayScene.state !== 'ready'; ++i) { Input.injectAction('restart'); engineStep(1); }
        Input.inject(0);
        for (let i = 0; i < 60; ++i) { Input.injectAction('restart'); engineStep(1); }
        jtCheck(restarts === 1, 'still held: no second restart');
        engineStep(2);
        for (let i = 0; i < 30; ++i) { Input.injectAction('restart'); engineStep(1); }
        jtCheck(restarts === 2, 'let go and held again: restarts again');
    }
    finally { PlayScene.restart = restart; }
});

jtTest('E16. save rules: stage 1 open on a new save, a clear opens the next and rates carrots, two game overs ' +
    'open the next, PLAY continues at the first open uncleared stage, nothing is written headless', ()=>
{
    const stored = localStorage.getItem(SAVE_NAME);
    Save.load();
    try
    {
        jtCheck(Save.unlocked(0) && !Save.unlocked(1), 'a new save opens stage 1 only');
        const r = Save.recordClear(0, TUNE.goldScore[0], false);
        jtCheck(r.carrots === 3 && r.newBest, `gold and never caught: 3 carrots, a new best (${r.carrots})`);
        jtCheck(Save.unlocked(1) && !Save.unlocked(2), 'the clear opens stage 2');
        const again = Save.recordClear(0, 10, true);
        jtCheck(again.carrots === 1 && !again.newBest && Save.data.stages[0].best === TUNE.goldScore[0] &&
            Save.data.stages[0].carrots === 3, 'a worse clear keeps the best and the carrots');
        jtCheck(Save.continueStage() === 1, 'PLAY continues at stage 2');
        jtCheck(!Save.recordFail(1) && Save.recordFail(1) && Save.unlocked(2), 'the second game over opens stage 3');
        Save.data.unlockAll = true;
        jtCheck(STAGES.every((st, i)=> Save.unlocked(i)), 'unlock all opens every stage');
        jtCheck(localStorage.getItem(SAVE_NAME) === stored, 'nothing was written to localStorage');
    }
    finally { Save.load(); }
});

jtTest('E17. tutorial: the first fox telegraph freezes 0.25 s in, a press along the line is ignored, one off it ' +
    'resumes and is the jink; it never shows again on that save; a way into the fence is not offered', ()=>
{
    Save.load();
    Tutorial.enabledInHeadless = true;
    try
    {
        const {s, h, f} = jtDuel(0, [12, 8, 1], [6, 8, 1]);
        jtStepUntil(()=> Director.attacks.length > 0, 30);
        const a = Director.attacks[0];
        jtStepUntil(()=> !!Tutorial.active || a.phase !== 'telegraph', 60);
        jtCheck(!!Tutorial.active && timeScale === 0, 'the game freezes for the prompt');
        const waited = time - a.start;
        jtCheck(waited >= .25 - 1e-6 && waited < .25 + 2 / 60, `${jtFix(waited)} s into the telegraph`);
        const frozenAt = time;
        engineStep(20);
        jtCheck(time === frozenAt && Tutorial.active, 'it waits, the clock stopped');
        // the HUD pause button (mouse, touch) works in the freeze too, and resuming goes back to the prompt
        const shown = hudPauseButtonShown;
        hudPauseButtonShown = ()=> true;
        try { Input.injectAction('tap', vec2(308, 10)); engineStep(1); }
        finally { hudPauseButtonShown = shown; }
        jtCheck(s.isPaused, 'the HUD pause button pauses in the freeze');
        Input.injectAction('pause');
        engineStep(2);
        jtCheck(!s.isPaused && Tutorial.active && timeScale === 0, 'resuming goes back to the prompt');
        Input.inject(3);
        engineStep(2);
        jtCheck(Tutorial.active && timeScale === 0, 'a press along the line is ignored');
        Input.inject(0, true);
        engineStep(2);
        jtCheck(!Tutorial.active, 'a press off the line ends it');
        jtStepUntil(()=> a.jinked || a.phase !== 'telegraph', 60);
        jtCheck(a.jinked, 'and the hare jinks');
        jtCheck(Save.data.tutorial.fox, 'the fox lesson is marked seen');
        Input.inject(-1);

        const again = jtDuel(0, [12, 8, 1], [6, 8, 1]);
        jtStepUntil(()=> Director.attacks.length > 0, 30);
        jtWait(.4);
        jtCheck(!Tutorial.active, 'the next fox telegraph runs on, no prompt');
        Input.inject(-1);

        // on the top row the fence rules out up: that press is dropped, down is the jink
        Save.data.tutorial.fox = false;
        jtDuel(0, [12, 13, 1], [6, 13, 1]);
        jtStepUntil(()=> !!Tutorial.active, 60);
        const top = Director.attacks[0];
        jtCheck(!!Tutorial.active && Tutorial.ways(PlayScene, top).join() === '2', 'top row: only down is offered');
        Input.inject(0);
        engineStep(2);
        jtCheck(Tutorial.active, 'a press into the fence is ignored');
        Input.inject(2, true);
        engineStep(2);
        jtStepUntil(()=> top.jinked || top.phase !== 'telegraph', 60);
        jtCheck(!Tutorial.active && top.jinked, 'down ends it and the hare jinks');
    }
    finally
    {
        Tutorial.enabledInHeadless = false;
        Tutorial.reset();
        Save.load();
    }
});

jtTest('E18. Endless Moonlight: 3 leverets hidden on the stage 6 map, a bank of 3 raises the level and 3 more ' +
    'hide, the stalk speed and attack gap follow the level, a game over keeps the best', ()=>
{
    Save.load();
    PlayScene.endless = true;
    try
    {
        const s = jtStage(5, {bench: true});
        jtCheck(s.endless && s.stageIndex === 5 && s.stage.name === 'ENDLESS MOONLIGHT', 'the stage 6 map, as Endless');
        const hidden = ()=> s.leverets.filter((l)=> l.state === 'hidden').length;
        jtCheck(hidden() === 3 && s.leveretTotal === 3, `three leverets hidden (${hidden()})`);
        jtCheck(s.predators.length === 4, `every predator: two foxes, the owl, the boar (${s.predators.length})`);
        // bring all three home in one pass
        for (const l of [...s.leverets]) { l.pop(); s.line.push(l); }
        for (const l of [...s.line]) s.bankOne(l);
        s.closeBank();
        jtCheck(s.endlessLevel === 1 && s.endlessHome === 3, `a bank of 3: level 2, 3 home (lv ${s.endlessLevel + 1})`);
        jtCheck(hidden() === 3, `three more hide (${hidden()})`);
        jtCheck(s.state === 'play', 'no stage clear');
        const base = TUNE.foxStalk[5];
        jtCheck(jtNear(s.endlessStalk(base), base + .004) && jtNear(s.endlessGap(TUNE.attackGap[5]), TUNE.attackGap[5] - .05),
            'stalking .004 faster, the gap .05 s shorter');
        s.endlessLevel = 99;
        jtCheck(jtNear(s.endlessStalk(base), .10) && jtNear(s.endlessGap(TUNE.attackGap[5]), .5), 'capped at .10 and .5 s');
        s.endlessLevel = 1;
        // a game over records the best
        Score.total = 12345;
        s.lives = 1;
        s.onCaught(s.predators[0]);
        jtStepUntil(()=> s.state === 'gameover', 200);
        jtCheck(s.state === 'gameover' && Save.data.endlessBest === 12345, `game over, best ${Save.data.endlessBest}`);
    }
    finally
    {
        PlayScene.endless = false;
        Save.load();
    }
});

jtTest('E19. the title\'s attract demo plays stage 1 under the bot for 40 s without leaving the title, and the ' +
    'player\'s keys move the menu, not the demo hare', ()=>
{
    setScene(TitleScene);
    const demo = TitleScene.demo;
    jtCheck(demo && demo.isDemo && getScene() === TitleScene, 'the title runs a demo stage');
    engineStep(60);
    const at = demo.hare.pos.copy(), menuAt = TitleScene.menu.index;
    Input.inject(2);
    engineStep(1);
    jtCheck(TitleScene.menu.index === menuAt + 1, 'a press moves the menu');
    jtCheck(!demo.hare.control, 'the demo hare takes no input');
    let found = 0, jinks = 0, maxStage = 0;
    for (let i = 0; i < 60 * 40; ++i)
    {
        engineStep(1);
        const d = TitleScene.demo;
        found = max(found, d.line.length + d.banked);
        jinks = max(jinks, Score.stats.jinks);
        maxStage = max(maxStage, d.stageTime);
    }
    jtCheck(getScene() === TitleScene, 'still on the title');
    jtCheck(demo.hare.pos.distance(at) > 0 || TitleScene.demo !== demo, 'the demo hare runs');
    jtCheck(found >= 1, `the bot finds leverets (${found})`);
    jtCheck(jinks >= 1, `and jinks (${jinks})`);
});

jtTest('E20. medals: the first jink, a PERFECT, a five-jink zigzag chain, BONK, BOWLED, a bank of six, a clear ' +
    'with no catch and the last stage each unlock theirs; none from the demo', ()=>
{
    const got = [], live = medalsLive, unlock = medalUnlock;
    medalUnlock = (a)=> got.push(a);
    try
    {
        const s = jtStage(0, {bench: true});
        Score.onJink(1, 1, s.hare.pos, false);
        Score.onJink(-1, .2, s.hare.pos, true);
        for (let i = 0; i < 4; ++i) Score.onJink(i % 2 ? -1 : 1, 1, s.hare.pos, false);
        Score.onBonk(s.hare.pos);
        Score.onBowled(s.hare.pos);
        Score.onBank(6, s.hare.pos);
        jtCheck(['ACH_01_FIRST_JINK', 'ACH_02_PERFECT', 'ACH_03_ZIGZAG5', 'ACH_04_BONK', 'ACH_05_BOWLED',
            'ACH_06_FULL_HOUSE'].every((a)=> got.includes(a)), `jink, PERFECT, zigzag x5, BONK, BOWLED, six (${got})`);
        got.length = 0;
        s.stageClear();
        jtCheck(got.includes('ACH_07_UNTOUCHABLE') && !got.includes('ACH_08_HOME'), 'a clean clear of stage 1');
        got.length = 0;
        jtStage(5, {bench: true}).stageClear();
        jtCheck(got.includes('ACH_08_HOME'), 'clearing stage 6');
        jtCheck(MEDAL_DEFS.every(([id, a])=> MEDAL[a] && MEDAL[a].achievement === a), 'all 8 are WavedashMedals');
    }
    finally { medalUnlock = unlock; }
    // the real gate: never live in the demo or headless
    setScene(TitleScene);
    jtCheck(!live(), 'medals never count headless or in the demo');
});

// ---------------------------------------------------------------------------------------------------------------
// the runner

/** Show one finished test on the page and in the console */
function jtReport(r)
{
    const ok = !r.error && r.checks.length && r.checks.every((c)=> c.ok);
    r.ok = ok;
    const row = document.createElement('div');
    const head = document.createElement('div');
    head.className = ok ? 'pass' : 'fail';
    head.textContent = `${ok ? 'PASS' : 'FAIL'}  ${r.name}  (${r.ms} ms)`;
    row.append(head);
    const lines = r.checks.map((c)=> ({ok: c.ok, text: (c.ok ? '  ok    ' : '  FAIL  ') + c.message}));
    r.error && lines.push({ok: false, text: '  ERROR ' + (r.error.stack || r.error)});
    r.checks.length || r.error || lines.push({ok: false, text: '  FAIL  no checks ran'});
    for (const l of lines)
    {
        const d = document.createElement('div');
        d.className = 'detail' + (l.ok ? '' : ' fail');
        d.textContent = l.text;
        row.append(d);
    }
    document.getElementById('results').append(row);
    const text = `${ok ? 'PASS' : 'FAIL'} ${r.name}\n` + lines.map((l)=> l.text).join('\n');
    ok ? console.log(text) : console.error(text);
}

async function jtRun()
{
    await engineInitDone;
    const results = [];
    const only = new URLSearchParams(location.search).get('only'); // ?only=E2 runs the tests whose name starts so
    for (const t of JT_TESTS)
    {
        if (only && !t.name.startsWith(only)) continue;
        jtCurrent = {name: t.name, checks: [], error: undefined};
        jtSeed(t.seed);
        const start = performance.now();
        try { await t.fn(); }
        catch (error) { jtCurrent.error = error; }
        Input.inject(-1);
        jtCurrent.ms = Math.round(performance.now() - start);
        results.push(jtCurrent);
        jtReport(jtCurrent);
        await new Promise((done)=> setTimeout(done)); // let the page show it
    }
    setScene(TitleScene);
    const passed = results.filter((r)=> r.ok).length, failed = results.length - passed;
    const summary = document.getElementById('summary');
    summary.className = failed ? 'fail' : 'pass';
    summary.textContent = `${failed ? 'FAIL' : 'PASS'}: ${passed}/${results.length} tests passed` +
        (failed ? ', failed: ' + results.filter((r)=> !r.ok).map((r)=> r.name.split(' ')[0]).join(' ') : '');
    document.title = `${failed ? 'FAIL' : 'PASS'} ${passed}/${results.length} - JINK! tests`;
    (failed ? console.error : console.log)(summary.textContent);
    window.jtSummary = {passed, failed, total: results.length, results};
}

jtRun();
