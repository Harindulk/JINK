/*
    Boar: the charger (design 3.7, 9), stages 4 and 6
    - Walks slowly (boarWalk u/f) between random reachable tiles in its half of the map, snuffling dust
    - Attack trigger: the fox's alignment rule (aligned, the lane clear, the hare running along that axis or idle),
      range boarRange whatever the hare does, first attack at boarFirst s, cooldown boarCooldown s
    - Telegraph boarTelegraph s: paws the ground (dust every 0.15 s, two snorts, a head bob), a THICK danger line
    - Charge boarCharge u/f to the first solid tile: it never skids, it always runs to the wall; a fox in its way is
      BOWLED over (+500, it tumbles 2 u spinning, dizzy dizzyBowled s) and the charge goes on; a hawk on the ground
      is BONKed (both dizzy); a hay bale at the wall is pushed up to 2 tiles; then it crashes, dizzy boarDizzy s
    - Leverets in the line duck under the charge (the play scene ducks them near any strike)
    - Priority 0 with the Director: it takes the token over a fox or the hawk asking in the same frame
*/

'use strict';

class Boar extends Predator
{
    /** @param {Object} scene
     *  @param {{tx:number, ty:number}} spawn */
    constructor(scene, spawn)
    {
        super(scene, spawn);
        this.name = 'Boar';
        this.priority = 0;
        this.mover.dir = spawn.tx < scene.field.w / 2 ? 1 : 3;
        this.wanderTile = undefined;
        this.leftHalf = spawn.tx < scene.field.w / 2;
        this.flashUntil = 0;
        this.dustTime = 0;
        this.snorts = 0;
    }

    firstAttackTime() { return TUNE.boarFirst; }
    enterTime() { return TUNE.boarEnterTime; }
    telegraphTime() { return TUNE.boarTelegraph * (Director.assist ? TUNE.assistTell : 1); }
    cooldownTime() { return TUNE.boarCooldown; }
    strikeSpeed() { return TUNE.boarCharge; }
    stalkSpeed() { return TUNE.boarWalk; }
    skids() { return false; }
    crashDizzy() { return TUNE.boarDizzy; }

    /** A random reachable tile in its half of the map, kept until it gets there */
    targetTile()
    {
        const field = this.field, me = this.mover.tile();
        if (this.wanderTile && abs(me.x - this.wanderTile.x) + abs(me.y - this.wanderTile.y) <= 1)
            this.wanderTile = undefined;
        const reach = field.bfs(me, 'pred');
        for (let i = 0; !this.wanderTile && i < 80; ++i)
        {
            const half = field.w / 2, m = TUNE.boarHalfMargin;
            const x = this.leftHalf ? randInt(1, half + m) : randInt(half - m, field.w - 1);
            const t = vec2(x, randInt(1, field.h - 1));
            if (field.isWalk('pred', t.x, t.y) && reach[field.index(t.x, t.y)] >= 3)
                this.wanderTile = t;
        }
        return this.wanderTile || me;
    }

    /** The standoff is the fox's habit; the boar wanders and charges from range, so it ignores the hare's tile */
    standoffTile() { return undefined; }

    tryAttack()
    {
        if (time < this.cooldownUntil) return false;
        if (!Director.canGrant(this)) return false;
        const hare = this.scene.hare, bp = this.mover.pos, hp = hare.pos;
        let dir;
        if (abs(hp.y - bp.y) <= TUNE.alignTol && abs(hp.x - bp.x) > TUNE.alignTol)
            dir = hp.x > bp.x ? 1 : 3;
        else if (abs(hp.x - bp.x) <= TUNE.alignTol && abs(hp.y - bp.y) > TUNE.alignTol)
            dir = hp.y > bp.y ? 0 : 2;
        else
            return false;
        // the hare runs along that axis or is idle; crossing the lane is ignored
        if (hare.moving && hare.dir % 2 !== dir % 2) return false;
        const distance = dir % 2 ? abs(hp.x - bp.x) : abs(hp.y - bp.y);
        if (distance < TUNE.boarRange[0] || distance > TUNE.boarRange[1]) return false;
        if (!this.field.laneClear(this.mover.tile(), hare.mover.tile(), 'pred')) return false;
        return this.beginAttack(dir, {thick: true});
    }

    onEnter()
    {
        particleEffect('dust', this.pos, {scale: .8, emitTime: .25});
        sfxPlay('boarSnort', {pos: this.pos});
    }

    onTelegraph()
    {
        this.snorts = 0;
        this.dustTime = 0;
        sfxPlay('boarSnort', {pos: this.pos});
    }

    updateTelegraph()
    {
        // paws the ground: dust every 0.15 s, a second snort half way, a pulsing shake
        if ((this.dustTime += timeDelta) >= .15)
        {
            this.dustTime = 0;
            particleEffect('dust', this.pos.subtract(DIRS[this.mover.dir].scale(.4)).add(vec2(0, -.35)), {scale: .3});
            Juice.shake(.03);
        }
        if (!this.snorts && this.stateTime >= this.attack.telegraph / 2)
        {
            this.snorts = 1;
            sfxPlay('boarSnort', {pos: this.pos});
        }
        super.updateTelegraph();
    }

    onStrike()
    {
        sfxPlay('boarCharge', {pos: this.pos});
        this.dustTime = 0;
    }

    onStrikeMove()
    {
        if ((this.dustTime += timeDelta) >= .05)
        {
            this.dustTime = 0;
            particleEffect('dust', this.pos.subtract(DIRS[this.mover.dir].scale(.5)).add(vec2(0, -.3)), {scale: .4});
        }
    }

    /** Another predator in the charge's way: a fox is bowled over and the charge goes on (true); anything else is a
     *  BONK (false, the base resolves it) */
    strikeHits(other)
    {
        if (!(other instanceof Fox)) return false;
        const a = this.attack;
        (a.noBonk ||= []).push(other);
        other.bowl(a.dir);
        Score.onBowled(other.pos);
        sfxPlay('bonk', {pos: other.pos});
        sfxLater('crash', .05);
        Juice.shake(.6);
        Juice.hitStop(TUNE.hitStopBonk);
        particleEffect('dust', other.pos, {scale: .7});
        return true;
    }

    onCrash(tile)
    {
        sfxPlay('crash', {pos: this.pos});
        Juice.shake(.6);
        Juice.hitStop(.08);
        Juice.flash(PALC.w.withAlpha(.35), .08);
        this.flashUntil = time + .08;
        this.squash(vec2(.75, 1.25), .5, Ease.OUT(Ease.ELASTIC));
        const face = this.pos.add(DIRS[this.mover.dir].scale(.5));
        particleEffect('debris', face, {scale: .7, hue: juiceHue('debris', .08)});
        particleEffect('dust', face, {scale: .8});
        this.scene.baleAt?.(tile.x, tile.y)?.push(this.mover.dir, 2);
    }

    onBonk(pos)
    {
        sfxPlay('bonk', {pos});
        Juice.shake(.7);
        Juice.hitStop(TUNE.hitStopBonk);
        Juice.flash(PALC.w.withAlpha(.6), 1 / 60);
        particleEffect('hit', pos, {hue: .12, scale: .8});
    }

    update()
    {
        super.update();
        // snuffles as it walks
        if (this.state === 'stalk' && this.mover.moving && (this.dustTime += timeDelta) >= .6)
        {
            this.dustTime = 0;
            particleEffect('dust', this.pos.add(vec2(DIR_X[this.mover.dir] * .4, -.35)), {scale: .2});
        }
    }

    render()
    {
        if (!this.entered) return;
        const d = this.mover.dir, side = d % 2 === 1;
        let name = side ? 'boar_side' : d === 0 ? 'boar_up' : 'boar_down';
        let frame = side ? 'walk1' : 'charge1';
        let mirror = d === 3 || (!side && this.leftFacing), angle = 0;
        side && (this.leftFacing = d === 3);
        let scale = this.squashScale();
        const offset = vec2();
        switch (this.state)
        {
            case 'enter':
                offset.y = round(Math.sin(clamp(this.stateTime / .4) * PI) * 6);
                break;
            case 'stalk':
                frame = side ? ((this.mover.distance * 2 | 0) % 2 ? 'walk2' : 'walk1') :
                    ((this.mover.distance * 2 | 0) % 2 ? 'charge2' : 'charge1');
                break;
            case 'telegraph':
                // paws: the paw frame and a head bob, shaking a pixel
                frame = side ? ((time * 6 | 0) % 2 ? 'paw' : 'walk1') : 'charge1';
                offset.x = (time * 20 | 0) % 2 ? 1 : -1;
                offset.y = (time * 6 | 0) % 2;
                break;
            case 'strike':
                frame = side ? ((time * 12 | 0) % 2 ? 'charge2' : 'charge1') : ((time * 12 | 0) % 2 ? 'charge2' : 'charge1');
                scale = scale.multiply(side ? vec2(1.15, .9) : vec2(.9, 1.15));
                offset.y = (time * 12 | 0) % 2;
                break;
            case 'dizzy':
                name = 'boar_side';
                frame = 'dizzy';
                mirror = !!this.leftFacing;
                angle = Math.sin(time * PI * 2 * (this.dizzyEnding() ? 8 : 4)) * .15;
                break;
        }
        const additive = time < this.flashUntil ? rgb(1, 1, 1, 0) : undefined;
        drawSprite(name, frame, this.pos, {mirror, scale, offset, angle, additive});
        if (this.state === 'telegraph')
            drawSprite('bang', 0, this.pos.add(vec2(0, 1)), {offset: vec2(0, (time * 8 | 0) % 2)});
        if (this.state === 'dizzy' && !(this.dizzyEnding() && (time * 15 | 0) % 2))
            this.stars.render(this.pos.add(vec2(0, .75)));
    }
}
