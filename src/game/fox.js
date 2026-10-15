/*
    Fox: the walking lunger (design 3.5, 9)
    - Rusty ('F', the chaser) targets the hare's tile; Ginger ('G', the ambusher) targets the tile ambushAhead
      ahead of the hare along its heading, the nearest walkable one, and the hare itself once there
    - While the hare is on the burrow the foxes wander to a tile at least 5 tiles from it (design 3.9)
    - Enters at foxEnterTime s of stage time: leaves, a yip and a hop out of its spawn
    - Attack trigger: aligned with the hare (alignTol), the lane clear, the hare running along that axis or idle,
      in range (chasing from behind foxRangeChase, head-on foxRangeHeadOn, idle foxRangeIdle), not dizzy, the
      cooldown over and the Director's token
    - Telegraph foxTelegraph s: crouch, rear wiggle +-1 px at 20 Hz, "!", yip, the danger line;
      dash foxDash u/f; skid, crash or BONK as the Predator base resolves it; cooldown foxCooldown
*/

'use strict';

class Fox extends Predator
{
    /** @param {Object} scene
     *  @param {{tx:number, ty:number}} spawn
     *  @param {string} kind - 'F' Rusty or 'G' Ginger */
    constructor(scene, spawn, kind)
    {
        super(scene, spawn);
        this.kind = kind;
        this.name = kind === 'G' ? 'Ginger' : 'Rusty';
        this.priority = 1;
        this.mover.dir = spawn.tx < scene.field.w / 2 ? 1 : 3; // facing into the field
        this.wanderTile = undefined;
        this.flashUntil = 0;
        this.dustTime = 0;
    }

    stage() { return this.scene.stageIndex; }
    firstAttackTime() { return TUNE.firstAttack[this.stage()]; }
    enterTime() { return TUNE.foxEnterTime; }
    telegraphTime() { return TUNE.foxTelegraph * (Director.assist ? TUNE.assistTell : 1); }
    cooldownTime() { return TUNE.foxCooldown[this.stage()]; }
    strikeSpeed() { return TUNE.foxDash; }

    stalkSpeed()
    {
        const i = this.stage();
        if (i === 0 && this.scene.stageTime < TUNE.foxStalkIntroTime)
            return TUNE.foxStalkIntro;
        return this.scene.endlessStalk ? this.scene.endlessStalk(TUNE.foxStalk[i]) : TUNE.foxStalk[i];
    }

    targetTile()
    {
        const hare = this.scene.hare, field = this.field;
        if (hare.onBurrow())
        {
            // the hare is home: wander somewhere at least 5 tiles from the burrow
            const b = field.burrow;
            for (let i = 0; !this.wanderTile && i < 60; ++i)
            {
                const t = vec2(randInt(1, field.w - 1), randInt(1, field.h - 1));
                if (field.isWalk('pred', t.x, t.y) && abs(t.x - b.tx) + abs(t.y - b.ty) >= 5)
                    this.wanderTile = t;
            }
            if (this.wanderTile) return this.wanderTile;
        }
        this.wanderTile = undefined;
        const t = hare.mover.tile();
        if (this.kind !== 'G') return t;

        // Ginger: ambushAhead tiles ahead of the hare along its heading
        const ahead = field.nearestWalkable(t.add(DIRS[hare.dir].scale(TUNE.ambushAhead)), 'pred');
        const me = this.mover.tile();
        return abs(me.x - ahead.x) + abs(me.y - ahead.y) <= 1 ? t : ahead;
    }

    tryAttack()
    {
        if (time < this.cooldownUntil) return false;
        if (!Director.canGrant(this)) return false;
        const hare = this.scene.hare, fp = this.mover.pos, hp = hare.pos;

        // aligned on a row or a column
        let dir;
        if (abs(hp.y - fp.y) <= TUNE.alignTol && abs(hp.x - fp.x) > TUNE.alignTol)
            dir = hp.x > fp.x ? 1 : 3;
        else if (abs(hp.x - fp.x) <= TUNE.alignTol && abs(hp.y - fp.y) > TUNE.alignTol)
            dir = hp.y > fp.y ? 0 : 2;
        else
            return false;
        const distance = dir % 2 ? abs(hp.x - fp.x) : abs(hp.y - fp.y);

        // the hare runs along that axis (away is a chase, toward is head-on) or is idle; crossing is ignored
        let range;
        if (!hare.moving) range = TUNE.foxRangeIdle;
        else if (hare.dir === dir) range = TUNE.foxRangeChase;
        else if (hare.dir === dirOpposite(dir)) range = TUNE.foxRangeHeadOn;
        else return false;
        if (distance < range[0] || distance > range[1]) return false;

        // nothing solid for predators in between
        if (!this.field.laneClear(this.mover.tile(), hare.mover.tile(), 'pred')) return false;
        return this.beginAttack(dir);
    }

    onEnter()
    {
        particleEffect('leaves', this.pos, {scale: .6, hue: juiceHue('leaves', .25), emitTime: .25});
        sfxPlay('hedgeBurst', {pos: this.pos});
        sfxLater('foxYip', .1);
    }

    onTelegraph()
    {
        sfxPlay('foxYip', {pos: this.pos});
    }

    onStrike()
    {
        sfxPlay('lungeWhoosh', {pos: this.pos});
        this.dustTime = 0;
    }

    onStrikeMove()
    {
        // a dust trail behind the dash
        if ((this.dustTime += timeDelta) >= .05)
        {
            this.dustTime = 0;
            particleEffect('dust', this.pos.subtract(DIRS[this.mover.dir].scale(.5)).add(vec2(0, -.3)), {scale: .3});
        }
    }

    onSkid()
    {
        sfxPlay('skid', {pos: this.pos});
        Juice.shake(.15);
        particleEffect('dust', this.pos.add(vec2(0, -.3)), {scale: .5});
    }

    onCrash(tile)
    {
        sfxPlay('crash', {pos: this.pos});
        Juice.shake(.35);
        Juice.hitStop(TUNE.hitStopCrash);
        this.flashUntil = time + .08;
        const face = this.pos.add(DIRS[this.mover.dir].scale(.5));
        particleEffect('dust', face, {scale: .6});
        const straw = this.field.get(tile.x, tile.y) === 'H';
        particleEffect('debris', face, {scale: .5, hue: juiceHue('debris', straw ? .12 : .08)});
        // a hay bale is pushed a tile, or wobbles when it can not move (design 3.13)
        this.scene.baleAt?.(tile.x, tile.y)?.push(this.mover.dir, 1);
    }

    onBonk(pos)
    {
        sfxPlay('bonk', {pos});
        Juice.shake(.7);
        Juice.hitStop(TUNE.hitStopBonk);
        Juice.flash(PALC.w.withAlpha(.6), 1 / 60);
        particleEffect('hit', pos, {hue: .12, scale: .8});
        particleEffect('hit', pos.add(vec2(0, .3)), {hue: .12, scale: .6});
    }

    render()
    {
        if (!this.entered) return;
        const d = this.mover.dir, side = d % 2 === 1;
        let name = side ? 'fox_side' : d === 0 ? 'fox_up' : 'fox_down';
        let frame = 'walk1', mirror = d === 3, angle = 0;
        let scale = this.squashScale();
        const offset = vec2();
        const wiggle = (time * 20 | 0) % 2 ? 1 : -1;

        switch (this.state)
        {
            case 'enter':
                frame = (this.stateTime * 8 | 0) % 2 ? 'walk2' : 'walk1';
                offset.y = round(Math.sin(clamp(this.stateTime / .4) * PI) * 8);
                break;
            case 'stalk':
                frame = (this.mover.distance * 3 | 0) % 2 ? 'walk2' : 'walk1';
                break;
            case 'telegraph':
                // crouch, wiggling the rear
                if (side)
                {
                    frame = wiggle > 0 ? 'crouch2' : 'crouch1';
                    offset.x = wiggle;
                }
                else
                {
                    scale = scale.multiply(vec2(1.1, .85));
                    offset.x = wiggle;
                }
                break;
            case 'strike':
                frame = 'dash';
                scale = scale.multiply(side ? vec2(1.3, .8) : vec2(.8, 1.3));
                break;
            case 'skid':
                frame = side ? 'skid' : 'dash';
                offset.x = (time * 30 | 0) % 2 ? 1 : -1;
                offset.y = (time * 24 | 0) % 2 ? 1 : 0;
                break;
            case 'crash':
                frame = side ? 'skid' : 'walk1';
                break;
            case 'bowled':
                // tumbling along the boar's charge: two turns and a hop
                name = 'fox_side';
                frame = 'dizzy';
                angle = this.stateTime / TUNE.bowledTime * PI * 4;
                offset.y = round((this.bowlHop || 0) * 16);
                break;
            case 'dizzy':
                // it sways twice as fast just before it wakes up
                name = 'fox_side';
                frame = 'dizzy';
                mirror = d === 3;
                angle = Math.sin(time * PI * 2 * (this.dizzyEnding() ? 8 : 4)) * .15;
                break;
        }

        let additive;
        if (time < this.flashUntil) additive = rgb(1, 1, 1, 0);
        else if (this.kind === 'G') additive = rgb(.12, .1, 0, 0); // Ginger reads lighter
        drawSprite(name, frame, this.pos, {mirror, scale, offset, angle, additive});

        if (this.state === 'telegraph')
            drawSprite('bang', 0, this.pos.add(vec2(0, side ? .95 : 1.1)), {offset: vec2(0, (time * 8 | 0) % 2)});
        // the stars blink just before it wakes up
        if (this.state === 'dizzy' && !(this.dizzyEnding() && (time * 15 | 0) % 2))
            this.stars.render(this.pos.add(vec2(0, .75)));
    }
}
