/*
    Predator: the base state machine walking predators share (design 3.3, 3.5, 3.8, 10.3, 10.6)
    - States: enter (hidden until its time, then bursts out of its spawn and hops) -> stalk -> telegraph -> strike
      -> (skid | crash) -> dizzy -> stalk; watch freezes it while another predator's attack is live
    - Stalk: grid movement through a GridMover at the stage's stalk speed; at each tile centre it steps to the
      neighbour with the smallest distance in a BFS flow field from its target tile, recomputed every flowRecompute
      s; ties keep the current direction, then up, left, down, right; it reverses only at a centre and at most once
      every reverseMinGap s
    - Standoff: a stalker never steps onto the hare's tile or a tile next to it; held back, it lines up on the hare's
      row or column two tiles away (where an attack can start) or waits on its centre, so the catches come from
      telegraphed attacks or from the hare running into it, not from a fox walking into the hare (a deviation from
      design 3.5, where a stalking fox could walk into the hare)
    - Attacks: at a centre (or stopped) tryAttack() checks alignment, range and lane and asks the Director for the
      token; the telegraph snaps it to the centre; the strike travels the line until it catches the hare, skids
      past the point the hare left the line, crashes into the first solid tile, or BONKs another predator
    - Contact: touching a predator that is not dizzy catches the hare (contactRadius); the strike uses catchRadius;
      for dizzyRecover s after a dizzy ends it is still harmless (its stars blink and it sways faster before), so a
      hare running through a dizzy fox is not caught by the frame it wakes up
    - BONK: only a predator ahead of the strike on its way, not one behind it or already overlapping it when the
      strike began
    - Subclasses give: name, priority, firstAttackTime(), stalkSpeed(), targetTile(), tryAttack(), and drawing
    - leave(): the stage is clear, it puffs away; the Hawk (src/game/raptor.js) extends this class for the shared
      attack, dizzy and BONK plumbing but runs its own update off the grid
*/

'use strict';

class Predator extends EngineObject
{
    /** @param {Object} scene - the PlayScene
     *  @param {{tx:number, ty:number}} spawn */
    constructor(scene, spawn)
    {
        const field = scene.field;
        super(field.center(spawn.tx, spawn.ty), vec2(1));
        this.scene = scene;
        this.field = field;
        this.spawn = vec2(spawn.tx, spawn.ty);
        this.mover = new GridMover(field, 'pred', this.spawn, .07);
        this.mover.turnBuffer = 1e9; // a direction chosen at a centre is never dropped
        this.mover.onCenter = (tx, ty)=> this.onCenter(tx, ty);
        this.name = 'pred';
        this.priority = 1;
        this.state = 'enter';
        this.stateTime = 0;
        this.entered = false;
        this.attack = undefined;
        this.cooldownUntil = 0;
        this.dizzyTime = 0;
        this.recoverUntil = 0;  // game time, harmless until then after a dizzy
        this.lastReverse = -1e9;
        this.flow = undefined;
        this.flowTarget = undefined;
        this.flowTime = -1e9;
        this.stars = new StarOrbit();
        this.squashStart = -1e9;
        this.squashFrom = vec2(1);
        this.squashTime = .1;
        this.squashEase = Ease.OUT(Ease.BACK);
        this.moveFrom = undefined; // skid and knockback tween start
        this.moveDist = 0;
        this.renderOrder = -this.pos.y * 10;
    }

    get dir() { return this.mover.dir; }

    /** Is it on the field and solid (seen, can catch, can be bonked)? */
    isOut() { return this.entered; }

    /** Dizzy predators are harmless, the hare runs through them, and for dizzyRecover s after */
    isHarmful()
    {
        return this.entered && this.state !== 'dizzy' && this.state !== 'crash' && this.state !== 'enter' &&
            this.state !== 'bowled' && time >= this.recoverUntil;
    }

    /** In the last dizzyRecover s of a dizzy: about to wake up (the stars blink) */
    dizzyEnding() { return this.state === 'dizzy' && this.stateTime >= this.dizzyTime - TUNE.dizzyRecover; }

    // subclass hooks
    firstAttackTime() { return 0; }
    stalkSpeed() { return .07; }
    enterTime() { return 0; }
    targetTile() { return this.scene.hare.mover.tile(); }
    tryAttack() { return false; }
    telegraphTime() { return .6; }
    cooldownTime() { return 2.5; }
    skids() { return true; }                     // the boar never skids, it charges on to the wall
    crashDizzy() { return TUNE.dizzyCrash; }

    setState(state)
    {
        this.state = state;
        this.stateTime = 0;
    }

    update()
    {
        // no super.update(): it moves itself, the physics solver never sees it (design 10.3)
        const scene = this.scene;
        if (scene.state !== 'play')
            return; // frozen while the hare is caught, before the first input and after game over
        this.stateTime += timeDelta;
        switch (this.state)
        {
            case 'enter':     this.updateEnter(); break;
            case 'stalk':     this.updateStalk(); break;
            case 'watch':     this.updateWatch(); break;
            case 'telegraph': this.updateTelegraph(); break;
            case 'strike':    this.updateStrike(); break;
            case 'skid':      this.updateSkid(); break;
            case 'crash':     this.updateCrash(); break;
            case 'dizzy':     this.updateDizzy(); break;
            case 'bowled':    this.updateBowled(); break;
        }
        if (this.state !== 'strike')
            this.checkContact(TUNE.contactRadius);
        this.renderOrder = -this.pos.y * 10;
    }

    // ---------------------------------------------------------------------------------------------------------
    // enter

    updateEnter()
    {
        if (!this.entered)
        {
            if (this.scene.stageTime < this.enterTime()) return;
            this.entered = true;
            this.stateTime = 0;
            this.onEnter();
        }
        if (this.stateTime >= .4)
            this.setState('stalk');
    }

    onEnter() {}

    // ---------------------------------------------------------------------------------------------------------
    // stalk and watch

    updateStalk()
    {
        if (Director.watching(this))
            return this.setState('watch');
        const m = this.mover;
        m.speed = m.cornerSpeed = this.stalkSpeed();
        this.updateFlow();
        if (!m.moving)
        {
            // stopped on a centre: attack from here, or set off again
            if (this.tryAttack()) return;
            const d = this.chooseDir(m.tile());
            d >= 0 && this.setOff(d);
        }
        m.step();
        if (this.state === 'stalk')
            this.pos.setFrom(m.pos);
    }

    updateWatch()
    {
        // frozen in place, ears up, until the live attack resolves
        if (!Director.watching(this))
            this.setState('stalk');
    }

    // start moving from rest in a direction, counting a reversal
    setOff(d)
    {
        const m = this.mover;
        if (d === dirOpposite(m.dir)) this.lastReverse = time;
        m.request(d);
    }

    // the mover reached a tile centre while stalking: attack, or pick the next step
    onCenter(tx, ty)
    {
        if (this.state !== 'stalk') return;
        const m = this.mover;
        this.pos.setFrom(m.pos);
        if (this.tryAttack())
            return void (m.moving = false);
        this.updateFlow();
        const d = this.chooseDir(vec2(tx, ty));
        if (d < 0) return void (m.moving = false); // wait here (the standoff, or nowhere to go)
        if (d === m.dir) return; // straight on
        if (d === dirOpposite(m.dir))
        {
            this.lastReverse = time;
            m.turnTo(d, 'reverse');
        }
        else
            m.want = d; // the mover turns here
    }

    /** Recompute the flow field toward the target every flowRecompute s, or when the target tile changes */
    updateFlow()
    {
        let target = this.targetTile();
        target = this.field.nearestWalkable(target, 'pred');
        const same = this.flowTarget && this.flowTarget.x === target.x && this.flowTarget.y === target.y;
        if (same && time - this.flowTime < TUNE.flowRecompute) return;
        this.flow = this.field.bfs(target, 'pred');
        this.flowTarget = target;
        this.flowTime = time;
    }

    /** The hare's tile while it is out on the field, for the standoff; undefined while it is home or caught */
    standoffTile()
    {
        const hare = this.scene.hare;
        return hare.state === 'run' || hare.state === 'idle' ? hare.mover.tile() : undefined;
    }

    /** The next step from a tile: the neighbour closest to the target, never onto the hare's tile or one next to it
     *  (the standoff); -1 to wait here
     *  @param {Vector2} t */
    chooseDir(t)
    {
        const m = this.mover, field = this.field, flow = this.flow;
        if (!flow) return DIR_NONE;
        const reverseOk = time - this.lastReverse >= TUNE.reverseMinGap;
        const ht = this.standoffTile();
        let best = DIR_NONE, bestDist = 1e9, held = false;
        const open = [];
        for (const d of [m.dir, 0, 3, 2, 1])
        {
            if (!m.canEnter(t, d)) continue;
            if (d === dirOpposite(m.dir) && !reverseOk) continue;
            const x = t.x + DIR_X[d], y = t.y + DIR_Y[d];
            if (ht && abs(x - ht.x) + abs(y - ht.y) <= 1)
            {
                held = true;
                continue;
            }
            open.push(d);
            const dist = flow[field.index(x, y)];
            if (dist >= 0 && dist < bestDist)
                best = d, bestDist = dist;
        }
        if (!held) return best;

        // held back: still on if that gets closer, else line up on the hare's row or column 2 tiles away, else wait
        const here = flow[field.index(t.x, t.y)];
        if (best >= 0 && (here < 0 || bestDist < here)) return best;
        const spots = [[2, 0], [-2, 0], [0, 2], [0, -2]].map(([dx, dy])=> vec2(ht.x + dx, ht.y + dy))
            .filter((p)=> field.isWalk(this.mover.kind, p.x, p.y));
        if (!spots.length) return DIR_NONE;
        const cost = (x, y)=> min(...spots.map((p)=> abs(p.x - x) + abs(p.y - y)));
        let lineUp = DIR_NONE, lineCost = cost(t.x, t.y);
        for (const d of open)
        {
            const c = cost(t.x + DIR_X[d], t.y + DIR_Y[d]);
            if (c < lineCost)
                lineUp = d, lineCost = c;
        }
        return lineUp;
    }

    // ---------------------------------------------------------------------------------------------------------
    // the attack

    /** Ask the Director for the token and telegraph along dir
     *  @param {number} dir
     *  @param {Object} [o] - extra Attack options (thick) */
    beginAttack(dir, o={})
    {
        const tile = this.mover.tile();
        const endTile = this.field.firstSolid(tile, dir, 'pred');
        const attack = Director.request(this, dir,
            {telegraph: this.telegraphTime(), speed: this.strikeSpeed(), endTile, ...o});
        if (!attack) return false;
        this.attack = attack;
        this.mover.place(tile, dir); // snap to the tile centre, facing the line
        this.pos.setFrom(this.mover.pos);
        attack.lane = dir % 2 ? this.pos.y : this.pos.x;
        this.setState('telegraph');
        this.onTelegraph();
        return true;
    }

    strikeSpeed() { return TUNE.foxDash; }
    onTelegraph() {}
    onStrike() {}

    /** Another predator with a higher priority took the token this frame */
    onPreempted()
    {
        this.attack = undefined;
        this.setState('stalk');
    }

    updateTelegraph()
    {
        if (this.stateTime >= this.attack.telegraph)
        {
            const a = this.attack;
            a.phase = 'strike';
            a.strikeStart = time;
            // a predator already overlapping it as it sets off is no BONK (they stalked on top of each other)
            a.noBonk = this.scene.predators.filter((o)=> o !== this && o.isOut() &&
                o.pos.distance(this.pos) < TUNE.bonkRadius);
            this.setState('strike');
            this.onStrike();
        }
    }

    updateStrike()
    {
        const a = this.attack, d = a.dir, dirv = DIRS[d];
        const stop = a.lastCenter();
        const stopAlong = a.along(stop);
        const hare = this.scene.hare;
        const steps = 3, step = this.strikeSpeed() / steps;
        for (let i = 0; i < steps; ++i)
        {
            const along = a.along(this.pos);
            const move = min(step, stopAlong - along);
            move > 0 && this.pos.setFrom(this.pos.add(dirv.scale(move)));

            // 1. touches the hare: caught
            if (hare.isVulnerable() && hare.pos.distance(this.pos) < TUNE.catchRadius)
                return this.scene.onCaught(this);

            // 4. touches another predator ahead of it on its way: BONK
            const other = this.scene.predators.find((o)=> o !== this && o.isOut() && !a.noBonk?.includes(o) &&
                a.along(o.pos) > a.along(this.pos) && o.pos.distance(this.pos) < TUNE.bonkRadius);
            if (other && this.strikeHits?.(other)) continue; // handled, the strike goes on
            if (other)
                return this.bonk(other);

            // 2. the hare left the line and this has passed that point by foxOvershoot: skid
            if (this.skids() && !a.hareOn && a.exitAlong !== undefined)
            {
                const ice = this.field.isIce(floor(this.pos.x), floor(this.pos.y));
                const overshoot = TUNE.foxOvershoot + (ice ? TUNE.foxIceExtra : 0);
                if (a.along(this.pos) >= a.exitAlong + overshoot)
                    return this.skid();
            }

            // 3. the next tile is solid: crash
            if (a.along(this.pos) >= stopAlong - 1e-6)
                return this.crash();
        }
        this.onStrikeMove?.();
    }

    /** Overshot the hare: skid foxSkid u, slowing over foxSkidTime s, then dizzy */
    skid()
    {
        const a = this.attack;
        this.resolveAttack('skid');
        this.moveFrom = this.pos.copy();
        // never through the solid tile at the end of the line
        this.moveDist = clamp(a.along(a.lastCenter()) - a.along(this.pos), 0, TUNE.foxSkid);
        this.setState('skid');
        this.onSkid();
    }
    onSkid() {}

    updateSkid()
    {
        const p = clamp(this.stateTime / TUNE.foxSkidTime);
        const along = this.moveDist * Ease.OUT(Ease.POWER(2))(p);
        this.pos.setFrom(this.moveFrom.add(DIRS[this.mover.dir].scale(along)));
        if (p >= 1)
            this.makeDizzy(TUNE.dizzySkid);
    }

    /** Hit the solid tile at the end of the line: knock back, then dizzy */
    crash()
    {
        const a = this.attack;
        const jinked = a.jinked;
        this.resolveAttack('crash');
        this.moveFrom = this.pos.copy();
        this.moveDist = TUNE.crashKnockback;
        this.squash(vec2(.7, 1.3), .5, Ease.OUT(Ease.ELASTIC));
        this.setState('crash');
        Score.onCrash(this.pos, jinked);
        this.onCrash(a.endTile);
    }
    onCrash(tile) {}

    updateCrash()
    {
        const p = clamp(this.stateTime / .15);
        const back = this.moveDist * Ease.OUT(Ease.POWER(2))(p);
        this.pos.setFrom(this.moveFrom.subtract(DIRS[this.mover.dir].scale(back)));
        if (p >= 1)
            this.makeDizzy(this.crashDizzy());
    }

    /** Ran into another predator: both dizzy, +500 */
    bonk(other)
    {
        this.resolveAttack('bonk');
        const mid = this.pos.lerp(other.pos, .5);
        for (const p of [this, other])
        {
            if (p.attack) p.resolveAttack('bonk');
            p.squash(vec2(1.3, .7), .3);
            p.makeDizzy(TUNE.dizzyBonk);
        }
        Score.onBonk(mid);
        this.onBonk(mid);
    }
    onBonk(pos) {}

    /** End the attack with the Director, start the cooldown */
    resolveAttack(outcome)
    {
        this.attack && Director.resolve(this.attack, outcome);
        this.attack = undefined;
        this.cooldownUntil = time + this.cooldownTime();
    }

    makeDizzy(seconds)
    {
        this.dizzyTime = seconds;
        this.setState('dizzy');
        sfxPlay('dizzy', {pos: this.pos});
    }

    updateDizzy()
    {
        if (this.stateTime < this.dizzyTime) return;
        this.recoverUntil = time + TUNE.dizzyRecover;
        // back on the grid from wherever it stopped on its lane: the mover runs on to the next centre and decides
        // there, or, already at or past the centre of a tile it can not leave that way, stops on that centre
        const m = this.mover;
        m.pos = this.pos.copy();
        m.clearRequest();
        const t = m.tile();
        if (m.alongOffset() >= -1e-6 && !m.canEnter(t, m.dir))
            m.place(t, m.dir);
        else
            m.moving = true;
        this.pos.setFrom(m.pos);
        this.setState('stalk');
    }

    /** Bowled over by the boar's charge (design 3.7): it tumbles 2 u along the charge, spinning, then dizzy
     *  @param {number} dir - the way the charge goes */
    bowl(dir)
    {
        if (this.attack) this.resolveAttack('bowled');
        // never through a solid tile: tumble at most to the last centre before one
        const t = this.field.tileOf(this.pos);
        const solid = this.field.firstSolid(t, dir, 'pred');
        const room = abs(solid.x - t.x) + abs(solid.y - t.y) - 1 + .4;
        this.bowlDir = dir;
        this.moveFrom = this.pos.copy();
        this.moveDist = clamp(room, 0, TUNE.bowledDist);
        this.setState('bowled');
    }

    updateBowled()
    {
        const p = clamp(this.stateTime / TUNE.bowledTime);
        this.pos.setFrom(this.moveFrom.add(DIRS[this.bowlDir].scale(this.moveDist * Ease.OUT(Ease.POWER(2))(p))));
        this.bowlHop = Math.sin(p * PI) * .6;
        if (p >= 1)
        {
            this.bowlHop = 0;
            this.mover.dir = this.bowlDir;
            this.makeDizzy(TUNE.dizzyBowled);
        }
    }

    /** A THUMP went off at center (design 3.11): inside radius it stops dead and goes dizzy
     *  @return {boolean} true when it was stunned */
    thumped(center, radius, seconds)
    {
        if (!this.isOut() || this.state === 'enter' || this.pos.distance(center) > radius) return false;
        if (this.attack) this.resolveAttack('thump');
        this.squash(vec2(1.3, .7), .25);
        this.makeDizzy(seconds);
        return true;
    }

    // ---------------------------------------------------------------------------------------------------------
    // contact, catch and reset

    checkContact(radius)
    {
        if (!this.isHarmful()) return;
        const hare = this.scene.hare;
        if (hare.isVulnerable() && hare.pos.distance(this.pos) < radius)
            this.scene.onCaught(this);
    }

    /** The hare was caught: drop any attack, freeze */
    onHareCaught()
    {
        this.attack = undefined;
    }

    /** Stage clear: it slinks off in a puff and stays gone (design 6) */
    leave()
    {
        this.entered && particleEffect('smoke', this.pos, {scale: .5, emitTime: .15});
        this.attack = undefined;
        this.entered = false;
        this.setState('enter');
    }

    /** Poof back to the spawn tile (design 3.10) */
    resetToSpawn()
    {
        if (!this.entered) return;
        particleEffect('smoke', this.pos, {scale: .5, emitTime: .15});
        this.mover.place(this.spawn, this.mover.dir);
        this.pos.setFrom(this.mover.pos);
        this.attack = undefined;
        this.recoverUntil = 0;
        this.setState('stalk');
        particleEffect('smoke', this.pos, {scale: .5, emitTime: .15});
    }

    // ---------------------------------------------------------------------------------------------------------
    // drawing helpers

    squash(from, seconds=.1, ease=Ease.OUT(Ease.BACK))
    {
        this.squashStart = time;
        this.squashFrom = from;
        this.squashTime = seconds;
        this.squashEase = ease;
    }

    squashScale()
    {
        const p = clamp((time - this.squashStart) / this.squashTime);
        if (p >= 1) return vec2(1);
        const k = this.squashEase(p);
        return juiceLerpVec(this.squashFrom, vec2(1), k); // springs past 1 (BACK and ELASTIC overshoot)
    }
}
