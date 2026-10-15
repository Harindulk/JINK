/*
    Director: attack fairness and the jink rule (design 3.3, 3.4, 3.8)
    - One attack at a time: a predator holds the single attack token from its telegraph until the attack resolves;
      while an attack is live every other predator stops and watches (watching(pred))
    - Gaps: after an attack resolves the next token waits the stage's attackGap (+ assistGapAdd with Assist), plus
      jinkGrace when the hare jinked it; after a respawn no token for respawnNoAttack s (block)
    - No token before the stage's firstAttack time, or while the hare is not a target (burrow, invulnerable, caught)
    - Priority when several ask in the same frame: boar (0), then fox (1), then hawk (2); a higher priority request
      in the frame a lower one was granted takes the token over
    - attacks: the live attack records the jink check and the DangerOverlay read
    - checkJink(oldDir, newDir, type) is the hare's turn hook, the exact rule of 3.3-3.4:
      the hare is on a live line (telegraph or strike) and its movement becomes perpendicular to it, from moving
      along the line or from rest; at most one jink per attack; a reversal (180) never counts; PERFECT also needs
      the time to contact to be at least the attack's minEscape(), a jink that can still get clear
*/

'use strict';

class Attack
{
    /** @param {Predator} pred
     *  @param {number} dir - the way the attack travels, toward the hare
     *  @param {Object} o - {telegraph (s), speed (u/f of the strike), endTile (first solid tile), thick} */
    constructor(pred, dir, o)
    {
        this.pred = pred;
        this.dir = dir;
        this.axis = dir % 2;        // 1: the line is a row (lane is y), 0: a column (lane is x)
        const p = pred.pos;
        this.lane = this.axis ? p.y : p.x;
        this.telegraph = o.telegraph;
        this.speed = o.speed;
        this.endTile = o.endTile;
        this.thick = !!o.thick;
        this.phase = 'telegraph';
        this.start = time;
        this.strikeStart = 0;
        this.grantFrame = frame;
        this.jinked = false;
        this.perfect = false;
        this.hareOn = true;         // the hare is on the line now
        this.exitAlong = undefined; // along() where the hare last left the line
    }

    /** Signed distance of a position along the attack direction */
    along(pos) { return pos.x * DIR_X[this.dir] + pos.y * DIR_Y[this.dir]; }

    /** Distance of a position off the lane */
    perp(pos) { return abs((this.axis ? pos.y : pos.x) - this.lane); }

    /** The face of the solid tile the line ends at */
    endFace() { return vec2(this.endTile.x + .5, this.endTile.y + .5).subtract(DIRS[this.dir].scale(.5)); }

    /** The centre of the last tile before the solid one, where a strike stops */
    lastCenter() { return vec2(this.endTile.x + .5, this.endTile.y + .5).subtract(DIRS[this.dir]); }

    lineStart() { return this.axis ? vec2(this.pred.pos.x, this.lane) : vec2(this.lane, this.pred.pos.y); }

    lineEnd() { return this.endFace(); }

    /** Seconds of telegraph left, 0 once it strikes */
    telegraphLeft() { return this.phase === 'telegraph' ? max(0, this.telegraph - (time - this.start)) : 0; }

    /** Is a position on the live line: on the lane, ahead of the attacker, before the end? */
    onLine(pos)
    {
        if (this.perp(pos) > TUNE.alignTol) return false;
        const s = this.along(pos);
        return s >= this.along(this.pred.pos) - .3 && s <= this.along(this.endFace()) + .3;
    }

    /** Time to contact for a hare at pos (design 3.4): telegraph left + distance along the line / strike speed */
    timeToContact(pos)
    {
        const distance = max(0, this.along(pos) - this.along(this.pred.pos));
        return this.telegraphLeft() + distance / (this.speed * 60);
    }

    /** Can a turn now count as a jink? (the hawk's attack says no while its shadow glides in) */
    jinkOpen() { return true; }

    /** The least time to contact a jink can still get away at: the hare needs that long to run catchRadius off the
     *  line; a jink later than that is still a jink, but no PERFECT (no slow motion showcase of a catch) */
    minEscape() { return TUNE.catchRadius / (TUNE.hareSpeed * 60); }
}

const Director =
{
    attacks: [],
    nextAllowed: 0,
    scene: undefined,
    assist: false,
    log: [],     // recent events, for tests and the debug console

    /** A new stage attempt */
    reset(scene)
    {
        this.scene = scene;
        this.attacks.length = 0;
        this.nextAllowed = 0;
        this.log.length = 0;
    },

    stageIndex() { return this.scene ? this.scene.stageIndex : 0; },

    /** No new token for seconds of game time (after a respawn) */
    block(seconds) { this.nextAllowed = max(this.nextAllowed, time + seconds); },

    /** Is an attack live that pred does not own? Then pred stops and watches */
    watching(pred) { return this.attacks.some((a)=> a.pred !== pred); },

    /** Could pred be granted the token now (before alignment and range, which the predator checks)? */
    canGrant(pred)
    {
        const scene = this.scene;
        if (!scene || scene.state !== 'play') return false;
        if (time < this.nextAllowed) return false;
        if (scene.stageTime < pred.firstAttackTime()) return false;
        if (!scene.hare.isTargetable()) return false;
        const live = this.attacks[0];
        return !live || (live.grantFrame === frame && pred.priority < live.pred.priority && live.phase === 'telegraph');
    },

    /** Ask for the token; returns the new live attack, or undefined
     *  @param {Predator} pred
     *  @param {number} dir
     *  @param {Object} o - Attack options; o.attackClass makes a subclass of Attack (the hawk's) */
    request(pred, dir, o)
    {
        if (!this.canGrant(pred)) return;
        const live = this.attacks[0];
        if (live)
        {
            // a higher priority predator asked in the same frame: it takes the token
            this.attacks.length = 0;
            live.pred.onPreempted?.(live);
        }
        const attack = new (o.attackClass || Attack)(pred, dir, o);
        this.attacks.push(attack);
        this.log.push({t: time, ev: 'grant', pred: pred.name, dir});
        return attack;
    },

    /** An attack ended: skid, crash, bonk or caught */
    resolve(attack, outcome)
    {
        const i = this.attacks.indexOf(attack);
        if (i < 0) return;
        this.attacks.splice(i, 1);
        let gap = TUNE.attackGap[this.stageIndex()];
        if (this.scene && this.scene.endlessGap) gap = this.scene.endlessGap(gap);
        gap += this.assist ? TUNE.assistGapAdd : 0;
        this.nextAllowed = max(this.nextAllowed, time + gap + (attack.jinked ? TUNE.jinkGrace : 0));
        this.log.push({t: time, ev: 'resolve', pred: attack.pred.name, outcome, jinked: attack.jinked});
    },

    /** Drop every live attack without a gap (the hare was caught, everything resets) */
    clear()
    {
        this.attacks.length = 0;
    },

    /** Each update, first in the scene: track where the hare leaves each line, for the strike's skid rule */
    update()
    {
        const hare = this.scene && this.scene.hare;
        if (!hare) return;
        for (const a of this.attacks)
        {
            const on = a.perp(hare.pos) <= TUNE.alignTol;
            if (a.hareOn && !on)
                a.exitAlong = a.along(hare.pos);
            a.hareOn = on;
        }
    },

    /** The hare turned; is it a jink? (design 3.3, 3.4)
     *  @param {number} oldDir - facing before the turn
     *  @param {number} newDir
     *  @param {string} type - GridMover turn type: 'start' (from rest), 'turn', 'late' or 'reverse'
     *  @return {boolean} */
    checkJink(oldDir, newDir, type)
    {
        if (type === 'reverse' || newDir === dirOpposite(oldDir) && type !== 'start') return false; // 180 never counts
        const hare = this.scene && this.scene.hare;
        if (!hare) return false;
        for (const a of this.attacks)
        {
            if (a.jinked) continue;                                    // one jink per attack
            if (!a.jinkOpen()) continue;                               // the hawk's glide-in: it only re-aims
            if (newDir % 2 === a.axis) continue;                       // the new movement must leave the line
            if (type !== 'start' && oldDir % 2 !== a.axis) continue;   // from running along it, or from rest
            if (!a.onLine(hare.pos)) continue;                         // on the live line
            a.jinked = true;
            const ttc = a.timeToContact(hare.pos);
            a.perfect = ttc <= TUNE.perfectWindow && ttc >= a.minEscape();
            // ZIG / ZAG relative to the facing before the turn; from rest facing across the line, relative to the
            // way the attack travels, as if the hare were fleeing along it
            const sign = dirTurnSign(oldDir, newDir) || dirTurnSign(a.dir, newDir);
            const result = Score.onJink(sign, ttc, hare.pos, a.perfect, newDir);
            hare.onJink?.(sign, result.perfect);
            this.log.push({t: time, ev: 'jink', pred: a.pred.name, sign, ttc, ...result});
            return true;
        }
        return false;
    },
};
