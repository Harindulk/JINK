/*
    Hare: the player (design 3.2, 10.3)
    - A GridMover with the ice rule, driven by the Input intents while control is on; stopped with the pointer's
      way walled off, it takes the other way toward the pointer (Input.heldAlt)
    - States: sit (on the burrow until the first direction input), run, idle (stopped at a wall),
      caught (tumbling, no control), hidden (in the burrow before a respawn)
    - Safe on the burrow tile; invulnerable (blinking) after a respawn, and for burrowGrace s after leaving the
      burrow (design 3.9, 3.10); isTargetable() says if an attack may start, isVulnerable() if a touch catches
    - Squash on every turn (design 9), sprite facing from the run direction, mirrored for left
    - Feeds its Trail (src/game/trail.js) every update and at every turn: the path the leveret line follows
      (pathAt(d) is the position d u back along it), the fading stripe and prints, and the route for the results
    - cheer(): the stage is clear, it stops and does binkies (jump-twists) until the results
    - Callbacks the scene sets: onStart() on the first move, onTurnHook(oldDir, newDir, type) for the jink check
*/

'use strict';

class Hare extends EngineObject
{
    /** @param {Field} field
     *  @param {Vector2} tile - the burrow
     *  @param {CanvasLayer} [stampLayer] - the ground layer, to stamp prints into the snow for good (winter) */
    constructor(field, tile, stampLayer)
    {
        super(field.center(tile.x, tile.y), vec2(1));
        this.field = field;
        this.mover = new GridMover(field, 'hare', tile, TUNE.hareSpeed);
        this.mover.iceSpeed = TUNE.hareIceSpeed;
        this.mover.onTurn = (a, b, type)=> this.onTurn(a, b, type);
        this.mover.onCenter = ()=> this.onCenter();
        this.state = 'sit';
        this.control = false;
        this.face = 1;            // last horizontal facing, 1 right or 3 left, for the side sprite
        this.squashStart = -1e9;  // time of the last turn
        this.squashFrom = vec2(1);
        this.centers = 0;
        this.trail = new Trail(this.pos, stampLayer);
        this.cheerStart = 0;
        this.onStart = undefined;
        this.onTurnHook = undefined;
        this.burrowTile = tile.copy();
        this.invulnUntil = 0;    // game time, respawn invulnerability (blinks)
        this.graceUntil = 0;     // game time, burrow exit grace
        this.leanUntil = 0;      // game time, the jink lean frame
        this.leanSign = 0;
        this.flashUntil = 0;     // real time, the PERFECT flash
        this.sparkleTime = 0;
        this.wasOnBurrow = true;
        this.renderOrder = -this.pos.y * 10;
    }

    /** Is the hare on the burrow tile? */
    onBurrow()
    {
        const t = this.mover.tile();
        return t.x === this.burrowTile.x && t.y === this.burrowTile.y;
    }

    /** May an attack start on the hare? Out in the open, not invulnerable */
    isTargetable()
    {
        return (this.state === 'run' || this.state === 'idle') && !this.onBurrow() &&
            time >= this.invulnUntil && time >= this.graceUntil;
    }

    /** Does a touch catch the hare? */
    isVulnerable() { return this.isTargetable(); }

    /** Caught: tumble, no control */
    catch()
    {
        this.state = 'caught';
        this.control = false;
        this.mover.moving = false;
        this.mover.clearRequest();
    }

    /** Gone into the burrow until the respawn */
    hide() { this.state = 'hidden'; }

    /** Pop out of the burrow and sit on it, blinking and invulnerable for seconds (design 3.10) */
    respawn(seconds)
    {
        this.mover.place(this.burrowTile, this.mover.dir);
        this.pos.setFrom(this.mover.pos);
        this.trail.restart(this.pos);
        this.state = 'sit';
        this.control = true;
        this.invulnUntil = time + seconds;
        this.wasOnBurrow = true;
        this.squashStart = time;
        this.squashFrom = vec2(.8, 1.25);
    }

    /** A jink was scored: lean into it for 0.15 s, a white flash for a PERFECT (design 9)
     *  @param {number} sign - -1 ZIG (a left turn), 1 ZAG (a right turn)
     *  @param {boolean} [perfect] */
    onJink(sign, perfect)
    {
        this.trail.markJink(this.pos, perfect);
        this.leanUntil = time + .15;
        this.leanSign = sign;
        perfect && (this.flashUntil = timeReal + .12);
    }

    /** The stage is clear: stop and do binkies (design 6) */
    cheer()
    {
        this.state = 'cheer';
        this.control = false;
        this.mover.moving = false;
        this.mover.clearRequest();
        this.cheerStart = time;
    }

    get dir() { return this.mover.dir; }
    get moving() { return this.mover.moving; }

    update()
    {
        // no super.update(): the hare moves itself and never collides through the physics solver (design 10.3)
        this.trail.update();
        if (this.state === 'caught' || this.state === 'hidden' || this.state === 'cheer') return;
        const m = this.mover;
        if (this.control)
        {
            if (Input.press >= 0)
                m.request(Input.press);
            else if (Input.held >= 0 && (Input.held !== m.dir || !m.moving))
                m.request(Input.held); // holding keeps asking, and starts the hare from rest
            // steering by pointer and stopped with that way walled off: the other way toward the pointer
            if (!m.moving && Input.heldAlt >= 0 && Input.held >= 0 && !m.canEnter(m.tile(), Input.held))
                m.request(Input.heldAlt);
        }
        m.step();

        if (m.moving)
        {
            if (this.state === 'sit')
            {
                this.state = 'run';
                this.onStart?.();
            }
            this.state = 'run';
        }
        else if (this.state === 'run')
            this.state = 'idle';

        this.pos.setFrom(m.pos);
        if (m.dir % 2) this.face = m.dir;
        // a quiet hiss while it slides on ice (design 8.1)
        if (m.moving && m.onIce() && (this.hissTime = (this.hissTime || 0) + timeDelta) >= .3)
        {
            this.hissTime = 0;
            sfxPlay('iceHiss', {vol: .7});
        }
        // a chain of 3 or more leaves gold sparkles every 0.1 s (design 9)
        if (m.moving && Score.chain >= 3 && (this.sparkleTime += timeDelta) >= .1)
        {
            this.sparkleTime = 0;
            particleEffect('sparkle', this.pos, {scale: .3, emitTime: .05});
        }
        // leaving the burrow starts the exit grace
        const home = this.onBurrow();
        if (this.wasOnBurrow && !home)
            this.graceUntil = time + TUNE.burrowGrace;
        this.wasOnBurrow = home;
        this.trail.record(this.mover.pos);
        this.renderOrder = -this.pos.y * 10;
    }

    onTurn(oldDir, newDir, type)
    {
        if (type !== 'start')
        {
            // squash along the old axis, springing back (design 9: 1.25 x 0.8, 0.1 s, OUT(BACK))
            this.squashStart = time;
            this.squashFrom = oldDir % 2 ? vec2(1.25, .8) : vec2(.8, 1.25);
            particleEffect('dust', this.pos.add(vec2(0, -.35)), {scale: .3});
            sfxPlay('step');
        }
        this.trail.record(this.mover.pos, true);
        this.onTurnHook?.(oldDir, newDir, type);
    }

    /** THUMP: the hind feet stomp, a tall squash springing back */
    stomp()
    {
        this.squashStart = time;
        this.squashFrom = vec2(.8, 1.2);
    }

    onCenter()
    {
        // a soft footstep every 2 tiles (design 8.1)
        ++this.centers % 2 || sfxPlay('step');
    }

    /** Where the hare was d u back along its path (the Trail's), the oldest point when the path is shorter */
    pathAt(d) { return this.trail.pathAt(d); }

    /** The current squash scale, 1 when settled */
    squashScale()
    {
        const p = clamp((time - this.squashStart) / .1);
        if (p >= 1) return vec2(1);
        const k = Ease.OUT(Ease.BACK)(p);
        return juiceLerpVec(this.squashFrom, vec2(1), k); // springs past 1 (OUT(BACK) overshoots)
    }

    render()
    {
        if (this.state === 'hidden') return;
        // blink at 10 Hz while invulnerable after a respawn
        if (time < this.invulnUntil && (time * 20 | 0) % 2) return;
        const m = this.mover, d = m.dir;
        let name = 'hare_side', frame = 'idle', mirror = this.face === 3;
        let offset = this.state === 'sit' ? vec2(0, 5) : undefined;
        let angle = this.state === 'run' && time < this.leanUntil && d % 2 === 0 ? this.leanSign * .25 : 0;
        if (this.state === 'caught')
            frame = 'tumble';
        else if (this.state === 'cheer')
        {
            // a binky every 0.7 s: a 9 px hop with a twist (it flips facing at the top)
            const t = (time - this.cheerStart) % .7 / .45;
            if (t < 1)
            {
                offset = vec2(0, round(Math.sin(t * PI) * 9));
                angle = Math.sin(t * PI * 2) * .3;
                mirror = (t > .5) !== (this.face === 3);
            }
        }
        else if (this.state === 'run' && time < this.leanUntil && d % 2)
            frame = 'lean';
        else if (this.state === 'run')
        {
            if (d === 0)
                name = 'hare_up', frame = (m.distance * 4 | 0) % 2;
            else if (d === 2)
                name = 'hare_down', frame = (m.distance * 4 | 0) % 2;
            else
                frame = 1 + (m.distance * 3 | 0) % 3; // three frames a tile, the stride on the eighth note
        }
        else if (this.state === 'idle')
        {
            if (d === 0) name = 'hare_up', frame = 0;
            else if (d === 2) name = 'hare_down', frame = 0;
        }
        // sitting in the burrow it perches on the mound, so the hole shows under it (offset above); the up and
        // down sprites have no lean frame, they tilt into the jink instead (angle above)
        const additive = timeReal < this.flashUntil ? rgb(1, 1, 1, 0) : undefined;
        drawSprite(name, frame, this.pos, {mirror, scale: this.squashScale(), offset, angle, additive});
    }
}
