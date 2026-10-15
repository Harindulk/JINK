/*
    Leveret: a baby hare (design 3.9, 9)
    - States: hidden (in a tuft, which rustles) -> pop (found: a 0.5 u hop over popTime s, a "!", a chirp, sparkles)
      -> follow (in the line) -> bank (dives into the burrow, scaling to 0 over bankDive s) -> home;
      scatter (a hop along an arc over scatterTime s to a free tuft) -> hidden again
    - The line is driven by the scene (PlayScene.updateLine) after every object has moved: each leveret keeps how
      far back along the hare's path it sits (behind); it grows by however far the hare moved, so a leveret stands
      still until it is leveretSpacing x k back, and shrinks at leveretCatchUp u/f while it is too far back, so
      the line closes up and bunches (leveretBunch x k) while the hare is stopped, and comes all the way home
      while it is stopped on the burrow; its position is
      hare.pathAt(behind), exact on corners, so the line replays the zigzag
    - Ducks (ears flat, a squeak) for leveretDuck s under a dash, a charge or a dive
    - Its own update only runs the timers of pop, scatter and bank, which go on while the hare is caught
*/

'use strict';

class Leveret extends EngineObject
{
    /** @param {Object} scene - the PlayScene
     *  @param {Tuft} tuft - the tuft it hides in */
    constructor(scene, tuft)
    {
        super(tuft.pos.copy(), vec2(10 / 16));
        this.scene = scene;
        this.tuft = tuft;
        this.state = 'hidden';
        this.stateTime = 0;
        this.behind = 0;       // u back along the hare's path, in the line
        this.face = 1;         // 1 right, 3 left; vertical uses the front frame
        this.vertical = false;
        this.hopDist = 0;      // distance moved, for the hop frames
        this.duckUntil = 0;
        this.from = this.pos.copy();
        this.to = this.pos.copy();
        this.arc = .5;
        this.renderOrder = tuft.renderOrder - .01;
    }

    setState(state)
    {
        this.state = state;
        this.stateTime = 0;
    }

    /** Is it in the line (popping out to join it, or following)? */
    inLine() { return this.state === 'pop' || this.state === 'follow'; }

    /** The hare found its tuft: hop out, chirp, and join the end of the line */
    pop()
    {
        const field = this.scene.field, t = this.tuft;
        t.leveret = false;
        field.get(t.tile.x, t.tile.y) === 'L' && field.set(t.tile.x, t.tile.y, '"');
        this.tuft = undefined;
        this.behind = 0; // it sits where the hare is, then waits there until the line has room
        this.setState('pop');
        sfxPlay('leveretFound', {pos: this.pos});
        particleEffect('sparkle', this.pos.add(vec2(0, .3)), {scale: .4, emitTime: .15});
    }

    /** Scattered: hop off to a tuft and hide again (design 3.9); the tuft is taken at once
     *  @param {Tuft} tuft
     *  @param {number} [delay] - seconds before the chirp, staggering a whole line */
    scatter(tuft, delay=0)
    {
        const field = this.scene.field;
        this.tuft = tuft;
        tuft.leveret = true;
        field.set(tuft.tile.x, tuft.tile.y, 'L');
        this.from = this.pos.copy();
        this.to = tuft.pos.copy();
        this.arc = .5 + this.from.distance(this.to) * .12;
        this.setState('scatter');
        sfxLater('leveretChirp', delay, {semi: 5, pos: this.pos});
    }

    /** Reached the burrow tile on the path: dive in */
    dive()
    {
        this.setState('bank');
        this.pos.setFrom(this.scene.field.center(this.scene.field.burrow.tx, this.scene.field.burrow.ty)
            .lerp(this.pos, .5));
        particleEffect('splash', this.pos, {hue: juiceHue('splash', .08), scale: .3});
    }

    /** Ears flat for a moment under an attack */
    duck()
    {
        if (time >= this.duckUntil)
            sfxPlay('leveretChirp', {semi: -7, vol: .5, pos: this.pos});
        this.duckUntil = time + TUNE.leveretDuck;
    }

    /** Place it in the line (from the scene's line update) */
    follow(pos)
    {
        const dx = pos.x - this.pos.x, dy = pos.y - this.pos.y, moved = hypot(dx, dy);
        if (moved > 1e-4)
        {
            this.vertical = abs(dy) > abs(dx);
            if (!this.vertical) this.face = dx > 0 ? 1 : 3;
            this.hopDist += moved;
        }
        this.pos.setFrom(pos);
        this.renderOrder = -this.pos.y * 10;
    }

    update()
    {
        this.stateTime += timeDelta;
        if (this.state === 'pop' && this.stateTime >= TUNE.popTime)
            this.setState('follow');
        else if (this.state === 'scatter')
        {
            const p = clamp(this.stateTime / TUNE.scatterTime);
            this.pos.setFrom(this.from.lerp(this.to, p));
            this.renderOrder = -this.pos.y * 10 + 1;
            if (this.to.x !== this.from.x) this.face = this.to.x > this.from.x ? 1 : 3;
            if (p >= 1)
            {
                // hidden in the tuft again, rustling
                this.setState('hidden');
                this.renderOrder = this.tuft.renderOrder - .01;
                this.tuft.rustle();
            }
        }
        else if (this.state === 'bank' && this.stateTime >= TUNE.bankDive)
            this.setState('home');
    }

    render()
    {
        const s = this.state;
        if (s === 'home') return;
        if (s === 'hidden')
        {
            // it peeks out over the grass while its tuft rustles
            this.tuft && time < this.tuft.shakeUntil && drawSprite('leveret', 'peek', this.pos, {offset: vec2(0, 6)});
            return;
        }
        let frame = 'hop1', mirror = this.face === 3, offset = vec2(0, 2), scale = 1;
        if (s === 'pop')
        {
            const p = clamp(this.stateTime / TUNE.popTime);
            frame = 'front';
            offset.y += round(Math.sin(p * PI) * 8); // a 0.5 u hop
        }
        else if (s === 'scatter')
        {
            const p = clamp(this.stateTime / TUNE.scatterTime);
            frame = 'hop2';
            offset.y += round(Math.sin(p * PI) * this.arc * 16);
        }
        else if (s === 'bank')
        {
            scale = 1 - clamp(this.stateTime / TUNE.bankDive);
            frame = 'front';
        }
        else if (time < this.duckUntil)
            frame = 'duck';
        else
        {
            // two hop frames with a 1 px bob, the front frame running up or down
            const hop = (this.hopDist * 4 | 0) % 2;
            frame = this.vertical ? 'front' : hop ? 'hop2' : 'hop1';
            offset.y += this.vertical ? hop : 0;
        }
        drawSprite('leveret', frame, this.pos, {mirror, offset, scale});
        // the "!" over a leveret that was just found
        s === 'pop' && drawSprite('bang', 0, this.pos.add(vec2(0, .95)));
    }
}
