/*
    THUMP: the hare's one extra ability, from stage 2 (design 3.11)
    - Real hares thump their hind feet; here it works like a power pellet
    - Meter: thumpPips pips, +1 per JINK, +2 per PERFECT; it stays full when full, survives a lost life and resets
      each stage
    - Use (Space, X, K, gamepad A or X, right click, the touch THUMP button) with a full meter while playing:
      a shockwave ring thumpRadius u across; every predator inside is dizzy thumpStun s (thumpStunAssist with
      Assist), a dash or charge in progress stops dead; a hawk telegraphing with its shadow within thumpHawkRadius
      of the hare startles and flaps off, its cooldown starting again
    - The first time the meter fills (once per save) the THUMP key glyph pulses next to the pips for 3 s
*/

'use strict';

const Thump =
{
    scene: undefined,
    pips: 0,
    ringStart: -1e9,  // game time of the last THUMP, for the ring
    ringPos: undefined,
    hintUntil: 0,     // real time the first-fill hint shows until
    fullTime: -1e9,   // real time the meter last filled, for the flash

    reset(scene)
    {
        this.scene = scene;
        this.pips = 0;
        this.ringStart = -1e9;
        this.ringPos = undefined;
        this.hintUntil = 0;
        this.fullTime = -1e9;
    },

    /** Is THUMP part of this stage? */
    enabled() { return !!this.scene && this.scene.stageIndex >= TUNE.thumpFromStage - 1; },

    ready() { return this.enabled() && this.pips >= TUNE.thumpPips; },

    /** Fill the meter by n pips */
    add(n)
    {
        if (!this.enabled()) return;
        const was = this.pips;
        this.pips = min(TUNE.thumpPips, this.pips + n);
        if (was < TUNE.thumpPips && this.pips >= TUNE.thumpPips)
        {
            this.fullTime = timeReal;
            [0, 4, 7, 12].forEach((semi, i)=> sfxLater('jinkZig', .06 * i, {semi}));
            if (Save.data && !Save.data.tutorial.thump)
            {
                Save.data.tutorial.thump = true;
                Save.write();
                this.hintUntil = timeReal + 3;
            }
        }
    },

    /** THUMP if the meter is full and the hare is out playing; returns true when it went off */
    tryUse()
    {
        const scene = this.scene;
        if (!this.ready() || !scene || scene.state !== 'play') return false;
        const hare = scene.hare;
        if (hare.state !== 'run' && hare.state !== 'idle') return false;
        this.use();
        return true;
    },

    use()
    {
        const scene = this.scene, hare = scene.hare, center = hare.pos.copy();
        this.pips = 0;
        this.ringStart = time;
        this.ringPos = center;
        const stun = Director.assist ? TUNE.thumpStunAssist : TUNE.thumpStun;
        let hits = 0;
        for (const p of scene.predators)
            p.thumped(center, TUNE.thumpRadius, stun, hare) && ++hits;
        hare.stomp();
        sfxPlay('thump');
        Juice.shake(.4);
        Juice.hitStop(.05);
        particleEffect('dust', center.add(vec2(0, -.3)), {scale: 1.4, emitTime: .1});
        fxCallout('THUMP!', center.add(vec2(0, 1.2)), {color: PALC.c});
        Director.log.push({t: time, ev: 'thump', hits});
    },

    /** The shockwave ring, drawn in world space over the sprites */
    renderWorld()
    {
        const age = time - this.ringStart, life = .25;
        if (!this.ringPos || age < 0 || age > life + .15) return;
        const p = clamp(age / life);
        const size = TUNE.thumpRadius * 2 * Ease.OUT(Ease.POWER(2))(p);
        const alpha = 1 - clamp((age - life * .5) / (life * .5 + .15));
        drawCircle(this.ringPos, size, CLEAR_WHITE, .15, PALC.w.withAlpha(alpha));
    },
};
