/*
    Score: points, the jink chain and the callouts (design 3.4, 5.5, 9)
    - JINK: 50 x chain, x2 when its turn direction is the opposite of the previous jink in the chain (ZIGZAG!)
    - The chain grows while jinks come within chainWindow s of each other, the HUD shows it with a timer bar
    - PERFECT: time-to-contact at the turn <= perfectWindow s (and late enough to still get clear, the Director
      checks that): +150, slow motion, gold callout
    - ZIG is a counter-clockwise turn (left), ZAG clockwise (right), relative to the facing before the turn
    - CRASH (an attacker hits a solid after the hare jinked it) +100, BONK +500, banks 100 x n(n+1)/2
    - Stage clear (design 5.5): +clearBonus, a time bonus of timeBonusPerSec x (par - seconds), a no-catch bonus;
      onClear adds them and returns the results' score lines
    - pts keeps the points by kind for the results; points are never taken back; game time drives the chain,
      real time drives the callouts
*/

'use strict';

const Score =
{
    total: 0,
    shown: 0,          // the HUD roll-up
    chain: 0,
    lastJinkTime: -1e9,
    lastTurnSign: 0,
    showcaseDone: false, // the first jink of the session gets a slow motion showcase (design 5.3)
    stats: {jinks: 0, perfects: 0, zigzags: 0, crashes: 0, bonks: 0, banked: 0, catches: 0},
    pts: {jink: 0, crash: 0, bonk: 0, bank: 0, clear: 0, time: 0, noCatch: 0},
    stage: undefined,

    /** A new stage attempt */
    reset(stage)
    {
        this.zigStreak = 0;  // jinks in the current chain that each turned the other way (the ZIGZAG5 medal)
        this.total = this.shown = 0;
        this.chain = 0;
        this.lastJinkTime = -1e9;
        this.lastTurnSign = 0;
        this.stage = stage;
        for (const key in this.stats)
            this.stats[key] = 0;
        for (const key in this.pts)
            this.pts[key] = 0;
    },

    /** Add points, with an optional callout */
    add(points, pos, label, color=PALC.c)
    {
        this.total += points;
        label && pos && fxCallout(label, pos, {color, scale: 1, delay: .15});
    },

    /** Seconds left on the chain timer, 0 when no chain */
    chainLeft() { return this.chain ? max(0, TUNE.chainWindow - (time - this.lastJinkTime)) : 0; },

    /** Every update, ends the chain when its window runs out */
    update()
    {
        if (this.chain && time - this.lastJinkTime > TUNE.chainWindow)
        {
            this.chain = 0;
            this.lastTurnSign = 0;
        }
        // roll the HUD score up at 2000/s
        this.shown = min(this.total, this.shown + 2000 * timeDelta);
    },

    /** A jink was made (the Director checked the rule)
     *  @param {number} turnSign - -1 ZIG (counter-clockwise), 1 ZAG (clockwise)
     *  @param {number} ttc - time to contact at the turn, seconds
     *  @param {Vector2} pos - the hare
     *  @param {boolean} [perfect] - a PERFECT, by the time to contact alone when not given
     *  @param {number} [dir] - the way the hare jinked, the callouts go on the other side so it never runs into them */
    onJink(turnSign, ttc, pos, perfect=ttc <= TUNE.perfectWindow, dir=DIR_NONE)
    {
        const chained = this.chain && time - this.lastJinkTime <= TUNE.chainWindow;
        this.chain = chained ? this.chain + 1 : 1;
        const zigzag = !!chained && turnSign === -this.lastTurnSign;
        this.lastTurnSign = turnSign;
        this.lastJinkTime = time;
        ++this.stats.jinks;

        const zig = turnSign < 0;
        const points = TUNE.jinkBase * this.chain * (zigzag ? 2 : 1);
        this.total += points + (perfect ? TUNE.perfectBonus : 0);
        this.pts.jink += points + (perfect ? TUNE.perfectBonus : 0);

        // callouts stacked a line (1.3 u) apart on the side away from where the hare is heading (over it, or under it
        // when it jinked up or is near the top): JINK!, then ZIG! to the left or ZAG! to the right, then the bonus
        // words; the points on the other side
        let side = dir === 0 ? -1 : dir === 2 ? 1 : pos.y > TUNE.mapH - 5 ? -1 : 1;
        if (side > 0 && pos.y > TUNE.mapH - 4.5) side = -1; // no room above under the HUD
        if (side < 0 && pos.y < 4.5) side = 1;              // nor below near the bottom fence
        const at = (line, dx=0)=> pos.add(vec2(dx, side * (.3 + 1.3 * line)));
        fxCallout('JINK!', at(1), {color: PALC.c});
        fxCallout(zig ? 'ZIG!' : 'ZAG!', at(2, zig ? -.75 : .75),
            {color: zig ? PALC.l : PALC.y, delay: .1});
        let line = 3, words = .25;
        if (zigzag)
        {
            ++this.stats.zigzags;
            fxCallout('ZIGZAG!', at(line++), {color: PALC.u, delay: words});
            words += .12;
        }
        if (perfect)
        {
            ++this.stats.perfects;
            fxCallout('PERFECT!', at(line++), {color: PALC.u, delay: words});
        }
        fxCallout('+' + (points + (perfect ? TUNE.perfectBonus : 0)), at(-.9), {scale: 1, color: PALC.u, delay: .15});

        // sound: the pluck on the scale, the other voice too for a ZIGZAG
        sfxJink(zig, this.chain, this.stage, zigzag);
        perfect && sfxLater('perfect', .05);

        // juice
        Juice.shake(perfect ? .2 : zigzag ? .15 : .1);
        particleEffect('dust', pos.add(vec2(0, -.35)), {scale: .4});
        zigzag && particleEffect('sparkle', pos, {scale: .6, emitTime: .2});
        if (perfect)
        {
            particleEffect('sparkle', pos, {scale: .8, hue: juiceHue('sparkle', .14), emitTime: .25});
            particleEffect('magic', pos, {scale: .6, colorStartA: PALC.u, colorStartB: PALC.y, emitTime: .2});
            Juice.hitStop(.05);
            Juice.slowMo(.05 + TUNE.slowMoTime);
        }
        else if (!this.showcaseDone)
            Juice.slowMo(TUNE.slowMoTime); // the first jink ever is shown off in slow motion
        this.showcaseDone = true;
        Thump.add(perfect ? 2 : 1);
        this.zigStreak = zigzag ? this.zigStreak + 1 : 1;
        medalUnlock('ACH_01_FIRST_JINK');
        perfect && medalUnlock('ACH_02_PERFECT');
        this.zigStreak >= 5 && medalUnlock('ACH_03_ZIGZAG5');
        return {points, zigzag, perfect, chain: this.chain};
    },

    /** An attacker crashed into a solid; points only if the hare jinked that attack */
    onCrash(pos, jinked)
    {
        ++this.stats.crashes;
        if (!jinked) return fxCallout('CRASH!', pos.add(vec2(0, 1)), {color: PALC.c, scale: 1});
        this.total += TUNE.crashBonus;
        this.pts.crash += TUNE.crashBonus;
        fxCallout('CRASH!', pos.add(vec2(0, 1.1)), {color: PALC.c});
        fxCallout('+' + TUNE.crashBonus, pos.add(vec2(0, -.9)), {scale: 1, color: PALC.u, delay: .15});
    },

    /** Two predators collided */
    onBonk(pos)
    {
        ++this.stats.bonks;
        this.total += TUNE.bonkBonus;
        this.pts.bonk += TUNE.bonkBonus;
        fxCallout('BONK!', pos.add(vec2(0, 1.1)), {color: PALC.u});
        medalUnlock('ACH_04_BONK');
        fxCallout('+' + TUNE.bonkBonus, pos.add(vec2(0, -.9)), {scale: 1, color: PALC.u, delay: .15});
    },

    /** The boar's charge bowled a fox over (design 3.7); it counts with the BONKs on the results */
    onBowled(pos)
    {
        ++this.stats.bonks;
        this.total += TUNE.bowledBonus;
        this.pts.bonk += TUNE.bowledBonus;
        fxCallout('BOWLED!', pos.add(vec2(0, 1.1)), {color: PALC.u});
        medalUnlock('ACH_05_BOWLED');
        fxCallout('+' + TUNE.bowledBonus, pos.add(vec2(0, -.9)), {scale: 1, color: PALC.u, delay: .15});
    },

    /** A group of n leverets dived into the burrow in one pass */
    onBank(n, pos)
    {
        n >= 6 && medalUnlock('ACH_06_FULL_HOUSE');
        this.stats.banked += n;
        const points = TUNE.bankBase * n * (n + 1) / 2;
        this.total += points;
        this.pts.bank += points;
        fxCallout('+' + points + (n > 1 ? ' X' + n + '!' : ''), pos.add(vec2(0, .8)), {color: PALC.u});
        return points;
    },

    /** Every leveret is home: add the clear, time and no-catch bonuses (design 5.5)
     *  @param {number} seconds - the stage time
     *  @param {number} stageIndex
     *  @param {number} leverets - how many were banked
     *  @return {Array<Array>} - the results' score lines, [label, points] */
    onClear(seconds, stageIndex, leverets)
    {
        const par = TUNE.par[stageIndex], s = this.stats, p = this.pts;
        p.clear = TUNE.clearBonus;
        p.time = round(TUNE.timeBonusPerSec * max(0, par - seconds));
        p.noCatch = s.catches ? 0 : TUNE.noCatchBonus;
        this.total += p.clear + p.time + p.noCatch;
        return [
            ['LEVERETS ' + leverets, p.bank],
            ['JINKS ' + s.jinks + '  PERFECT ' + s.perfects, p.jink],
            ['CRASH ' + s.crashes + '  BONK ' + s.bonks, p.crash + p.bonk],
            ['CLEAR BONUS', p.clear],
            ['TIME ' + formatTime(seconds) + '  PAR ' + formatTime(par), p.time],
            [s.catches ? 'CAUGHT ' + s.catches : 'NO-CATCH BONUS', p.noCatch],
        ];
    },
};
