/*
    Hawk: the diver from the sky (design 3.6, 9); the owl of stage 6 is the same bird with the hoot
    - Not on the grid: this.pos is its shadow on the field (and its landing point)
    - away -> arrive (stage time hawkArrive s: a screech, the shadow sweeps in from the top edge over hawkSweepIn s)
      -> idle (the shadow drifts in a slow lissajous loop at hawkIdleSpeed u/f, plum, alpha .25, 1.4 x 0.8 u)
      -> telegraph -> dive -> ground -> takeoff -> idle; a BONK on the ground makes it dizzy, then it takes off
    - Attack: from hawkFirst s of stage time, hawkCooldown s after its last landing, with the Director's token
      (priority 2, after the boar and the foxes); never while the hare is in a tuft (cover), on the burrow, on ice
      or invulnerable
    - Telegraph hawkTelegraph s: a screech; the shadow targets the predicted position, the hare's lane position +
      heading x hare speed x time to impact (telegraph left + dive), clamped to the last tile centre the hare can
      reach; for the first hawkGlideIn s it glides there (25% a frame), following the hare onto any lane it turns
      onto meanwhile (no commit and no jink yet: an ordinary turn as the attack starts is not a free JINK), then it
      re-aims every frame while the hare stays on its lane, so a reversal flips it to the other side and the
      prediction converges on the hare;
      the shadow grows to 1.8 x 1.0 u and darkens to alpha .6, a red ring pulses on it and a red dashed line runs
      from it to the hare along the lane (HawkAttack.render, drawn by the DangerOverlay)
    - Commit: the moment the hare leaves the lane (a jink) after the glide-in, the shadow stops where it is, the line
      goes, the ring stays
    - Dive hawkDive s: the hawk drops onto the shadow from 3 u up with a whoosh; it catches a vulnerable hare within
      hawkStrike u, in a tuft or not (cover only stops an attack from starting, design 3.3, 3.6); a miss throws dust
      and feathers (shake .3); leverets near it duck
    - Ground hawkGround s (a dash or charge can BONK it: isOut), then a hawkTakeoff s takeoff
*/

'use strict';

/** The hawk's live attack: the hare's lane is the line, the shadow is the attacker (design 3.6, 3.8) */
class HawkAttack extends Attack
{
    /** @param {Hawk} pred
     *  @param {number} dir - the hare's heading, along its lane
     *  @param {Object} o - Attack options plus {hare} */
    constructor(pred, dir, o)
    {
        super(pred, dir, o);
        const hare = o.hare, t = hare.mover.tile();
        this.hare = hare;
        this.lane = this.axis ? t.y + .5 : t.x + .5;
        this.dive = TUNE.hawkDive;
        this.committed = false;
    }

    /** Seconds of the dive left, all of it until the telegraph ends */
    diveLeft()
    {
        if (this.phase === 'telegraph') return this.dive;
        return max(0, this.dive - (time - this.strikeStart));
    }

    /** Time to contact (design 3.4): telegraph left + the dive */
    timeToContact() { return this.telegraphLeft() + this.diveLeft(); }

    /** The whole lane is the line */
    onLine(pos) { return this.perp(pos) <= TUNE.alignTol; }

    /** A point projected onto the lane */
    onLane(pos) { return this.axis ? vec2(pos.x, this.lane) : vec2(this.lane, pos.y); }

    lineStart() { return this.onLane(this.pred.pos); }

    lineEnd() { return this.onLane(this.hare.pos); }

    /** While the shadow glides in: follow the hare onto its current lane and heading */
    aim()
    {
        const hare = this.hare, t = hare.mover.tile();
        this.dir = hare.dir;
        this.axis = this.dir % 2;
        this.lane = this.axis ? t.y + .5 : t.x + .5;
    }

    /** A turn counts as a jink only once the shadow has glided in (until then it just re-aims) */
    jinkOpen() { return time - this.start >= TUNE.hawkGlideIn; }

    /** The hare needs this long to run out of the strike radius */
    minEscape() { return TUNE.hawkStrike / (TUNE.hareSpeed * 60); }

    /** The tell: a pulsing red ring on the shadow, and the dashed line to the hare until it commits */
    render()
    {
        const pulse = .5 + .5 * Math.sin(timeReal * PI * 2 * 4);
        const p = this.pred.pos;
        const at = vec2(round(p.x * 16) / 16, round(p.y * 16) / 16);
        drawEllipse(at, vec2(1.5 + .2 * pulse, .9 + .12 * pulse), CLEAR_WHITE, 0, 2 / 16,
            PALC.r.withAlpha(.7 + .3 * pulse));
        this.committed || fxDangerLine(this.lineStart(), this.lineEnd(), 2);
    }
}

class Hawk extends Predator
{
    /** @param {Object} scene - the PlayScene
     *  @param {boolean} [owl] - stage 6's owl: the same rules, a hoot for the screech */
    constructor(scene, owl=false)
    {
        // not on the grid: the base's mover is never stepped
        super(scene, {tx: floor(TUNE.mapW / 2), ty: floor(TUNE.mapH / 2)});
        this.owl = owl;
        this.name = owl ? 'Owl' : 'Hawk';
        this.priority = 2;
        this.state = 'away';
        this.theta = (scene.stage.seed % 628) / 100; // where on its loop it arrives
        this.pos.setFrom(this.idlePoint());
        this.from = this.pos.copy();
        this.renderOrder = 1100;
    }

    stage() { return this.scene.stageIndex; }
    firstAttackTime() { return TUNE.hawkFirst; }
    telegraphTime() { return TUNE.hawkTelegraph * (Director.assist ? TUNE.assistTell : 1); }
    cooldownTime() { return TUNE.hawkCooldown[this.stage()] || 5; }

    /** On the field (landed, dizzy): seen, and a dash or charge can BONK it */
    isOut() { return this.state === 'ground' || this.state === 'dizzy'; }

    /** Touching it never catches the hare, only the dive does */
    isHarmful() { return false; }

    // the idle loop, a lissajous figure over the field
    idlePoint(theta=this.theta)
    {
        return vec2(TUNE.mapW / 2 + 11 * Math.sin(theta), TUNE.mapH / 2 + 4.5 * Math.sin(2 * theta + .6));
    }

    // move along the loop at hawkIdleSpeed u/f
    advanceLoop()
    {
        const d = hypot(11 * Math.cos(this.theta), 9 * Math.cos(2 * this.theta + .6));
        this.theta += TUNE.hawkIdleSpeed / max(d, 1);
    }

    update()
    {
        // no super.update(): it is not on the grid
        const scene = this.scene;
        if (scene.state !== 'play') return;
        this.stateTime += timeDelta;
        switch (this.state)
        {
            case 'away':
                if (scene.stageTime >= TUNE.hawkArrive)
                {
                    // it arrives: a screech, the shadow sweeps in from the top edge
                    this.advanceLoop();
                    this.from = vec2(this.idlePoint().x, TUNE.mapH + 2);
                    this.pos.setFrom(this.from);
                    this.setState('arrive');
                    this.cry();
                }
                break;
            case 'arrive':
            {
                this.advanceLoop();
                const p = clamp(this.stateTime / TUNE.hawkSweepIn);
                this.pos.setFrom(this.from.lerp(this.idlePoint(), smoothStep(p)));
                p >= 1 && this.setState('idle');
                break;
            }
            case 'idle':
                // drift on the loop, easing back onto it after a takeoff or a reset
                this.advanceLoop();
                this.pos.setFrom(this.pos.lerp(this.idlePoint(), .06));
                this.tryAttack();
                break;
            case 'telegraph':
                this.track();
                if (this.stateTime >= this.attack.telegraph)
                {
                    this.attack.phase = 'strike';
                    this.attack.strikeStart = time;
                    this.setState('dive');
                    sfxPlay('hawkDive', {pos: this.pos});
                }
                break;
            case 'dive':
                this.track();
                this.stateTime >= TUNE.hawkDive && this.land();
                break;
            case 'ground':
                this.stateTime >= TUNE.hawkGround && this.takeoff();
                break;
            case 'dizzy':
                this.stateTime >= this.dizzyTime && this.takeoff();
                break;
            case 'takeoff':
                this.advanceLoop();
                this.stateTime >= TUNE.hawkTakeoff && this.setState('idle');
                break;
        }
    }

    cry() { sfxPlay(this.owl ? 'owlHoot' : 'hawkScreech'); }

    /** Start an attack when everything allows it (design 3.6) */
    tryAttack()
    {
        if (time < this.cooldownUntil) return false;
        if (!Director.canGrant(this)) return false;
        const hare = this.scene.hare, field = this.field, t = hare.mover.tile();
        // cover: never at a hare in a tuft or on ice (the burrow and invulnerability fail canGrant)
        if (field.isTuft(t.x, t.y) || field.isIce(t.x, t.y)) return false;
        // the hare is on its lane
        const c = field.center(t.x, t.y);
        if (abs(hare.dir % 2 ? hare.pos.y - c.y : hare.pos.x - c.x) > TUNE.alignTol) return false;
        const attack = Director.request(this, hare.dir,
            {telegraph: this.telegraphTime(), speed: TUNE.hareSpeed, attackClass: HawkAttack, hare});
        if (!attack) return false;
        this.attack = attack;
        this.setState('telegraph');
        this.cry();
        return true;
    }

    /** Where the hare will be at impact: on its lane, ahead by its speed x the time left, up to the last tile
     *  centre it can reach that way */
    predict()
    {
        const a = this.attack, hare = this.scene.hare, m = hare.mover, d = hare.dir;
        const hp = a.onLane(hare.pos);
        if (!hare.moving || d % 2 !== a.axis) return hp;
        const speed = (m.onIce() ? m.iceSpeed : m.speed) * 60;
        const solid = this.field.firstSolid(m.tile(), d, 'hare');
        const last = this.field.center(solid.x - DIR_X[d], solid.y - DIR_Y[d]);
        const room = max(0, (last.x - hp.x) * DIR_X[d] + (last.y - hp.y) * DIR_Y[d]);
        return hp.add(DIRS[d].scale(min(speed * a.timeToContact(), room)));
    }

    /** Glide in following the hare's lane, then re-aim the shadow every frame until the hare leaves its lane, then
     *  stay (commit) */
    track()
    {
        const a = this.attack, hare = this.scene.hare;
        if (this.state === 'telegraph' && !a.jinkOpen())
        {
            a.aim();
            this.pos.setFrom(this.pos.lerp(this.predict(), .25));
            return;
        }
        if (!a.committed && (a.jinked || a.perp(hare.pos) > TUNE.alignTol || hare.moving && hare.dir % 2 !== a.axis))
            a.committed = true;
        if (a.committed) return;
        this.pos.setFrom(this.predict());
    }

    /** The dive lands on the shadow: a catch, or a miss in dust and feathers */
    land()
    {
        const scene = this.scene, hare = scene.hare;
        const hit = hare.isVulnerable() && hare.pos.distance(this.pos) < TUNE.hawkStrike;
        this.setState('ground');
        this.squash(vec2(1.2, .8), .15);
        sfxPlay('hawkLand', {pos: this.pos});
        particleEffect('debris', this.pos.add(vec2(0, .2)), {scale: .5, hue: juiceHue('debris', .55), saturation: .3});
        scene.duckLeverets?.(this.pos, TUNE.hawkStrike + .3);
        if (hit)
        {
            Juice.shake(.1); // caught by the hawk: a little more than the base catch
            scene.onCaught(this);
            return;
        }
        this.resolveAttack('miss'); // the cooldown runs from the landing
        Juice.shake(.3);
        particleEffect('dust', this.pos.add(vec2(0, -.2)), {scale: .6});
    }

    takeoff()
    {
        this.setState('takeoff');
        this.from = this.pos.copy();
        sfxPlay('hawkDive', {pos: this.pos, vol: .5});
    }

    /** A THUMP (design 3.11): telegraphing or diving with its shadow near the hare it startles and flaps off, its
     *  cooldown starting again; on the ground inside the ring it goes dizzy like the others */
    thumped(center, radius, seconds, hare)
    {
        if ((this.state === 'telegraph' || this.state === 'dive') && hare &&
            this.pos.distance(hare.pos) <= TUNE.thumpHawkRadius)
        {
            this.resolveAttack('thump');
            this.takeoff();
            this.cry();
            particleEffect('debris', this.pos, {scale: .4, hue: juiceHue('debris', .55), saturation: .3});
            return true;
        }
        return super.thumped(center, radius, seconds);
    }

    /** Another predator with a higher priority took the token this frame */
    onPreempted()
    {
        this.attack = undefined;
        this.setState('idle');
    }

    /** The hare was caught: drop the attack; it will fly off when the predators reset */
    onHareCaught()
    {
        if (this.attack)
            this.cooldownUntil = time + this.cooldownTime();
        this.attack = undefined;
        if (this.state === 'telegraph' || this.state === 'dive')
            this.setState('idle');
    }

    /** Back to the sky (design 3.10: every predator poofs back) */
    resetToSpawn()
    {
        this.attack = undefined;
        if (this.state === 'away' || this.state === 'gone') return;
        if (this.isOut())
            particleEffect('smoke', this.pos, {scale: .5, emitTime: .15});
        this.pos.setFrom(this.idlePoint());
        this.setState('idle');
    }

    /** Stage clear: it leaves */
    leave()
    {
        this.isOut() && particleEffect('smoke', this.pos, {scale: .5, emitTime: .15});
        this.attack = undefined;
        this.setState('gone');
    }

    // the shadow, drawn in the scene's under-sprite pass (not renderShadow: that is the engine's shadow-pass hook)
    drawGroundShadow()
    {
        const s = this.state;
        if (s === 'away' || s === 'gone') return;
        const idle = vec2(...TUNE.hawkShadowIdle), tele = vec2(...TUNE.hawkShadowTele);
        const [alphaIdle, alphaTele] = TUNE.hawkShadowAlpha;
        const perched = vec2(1.2, .35);
        let size = idle, alpha = alphaIdle;
        if (s === 'telegraph')
        {
            const p = clamp(this.stateTime / this.attack.telegraph);
            size = idle.lerp(tele, p);
            alpha = lerp(alphaIdle, alphaTele, p);
        }
        else if (s === 'dive')
            size = tele, alpha = alphaTele;
        else if (s === 'ground' || s === 'dizzy')
            size = perched, alpha = .3;
        else if (s === 'takeoff')
        {
            const p = clamp(this.stateTime / TUNE.hawkTakeoff);
            size = perched.lerp(idle, p);
            alpha = lerp(.3, alphaIdle, p);
        }
        const at = vec2(round(this.pos.x * 16) / 16, round(this.pos.y * 16) / 16);
        drawEllipse(at, size, PALC.p.withAlpha(alpha));
    }

    render()
    {
        const s = this.state;
        if (s === 'dive')
        {
            // drops from 3 u up onto the shadow
            const p = clamp(this.stateTime / TUNE.hawkDive);
            this.renderOrder = 1100;
            drawSprite(this.owl ? 'owl_dive' : 'hawk_dive', p < .4 ? 'up' : 'tucked', this.pos.add(vec2(0, .35 + 3 * (1 - p))));
        }
        else if (s === 'ground' || s === 'dizzy')
        {
            this.renderOrder = -this.pos.y * 10;
            const angle = s === 'dizzy' ? Math.sin(time * PI * 2 * 4) * .15 : 0;
            drawSprite(this.owl ? 'owl_ground' : 'hawk_ground', 'perched', this.pos.add(vec2(0, .45)), {scale: this.squashScale(), angle});
            s === 'dizzy' && this.stars.render(this.pos.add(vec2(0, 1.2)));
        }
        else if (s === 'takeoff')
        {
            // flaps up and away, fading
            const p = clamp(this.stateTime / TUNE.hawkTakeoff);
            this.renderOrder = 1100;
            const frame = (this.stateTime * 12 | 0) % 2 ? 'flap' : 'perched';
            drawSprite(this.owl ? 'owl_ground' : 'hawk_ground', frame, this.pos.add(vec2(0, .45 + 3 * p * p)),
                {color: WHITE.withAlpha(clamp((1 - p) / .3))});
        }
    }
}
