/*
    PlayScene: one stage (design 3.10, 6, 10.4)
    - Start or restart: PlayScene.stageIndex = n; setScene(PlayScene)
    - state: intro (banner and camera iris, introTime s) -> ready (the hare sits until the first direction input,
      the stage timer starts on it) -> play <-> caught (respawnDelay s) -> gameover (R, Enter, Space, A, a click
      or a tap retries) | clear (clearTime s: predators slink off, binkies, confetti, a jingle) -> results (the
      dimmed field, the gold route drawing in, the score lines; N, Enter, Space, A, or a click or tap anywhere but
      the RETRY button goes on to the next stage; R or the RETRY button retries)
    - Frame order (design 10.4): the scene's update runs the Director and the score timers before the objects
      (hare, predators) update; the jink check is the hare's turn hook into the Director
    - Caught (design 3.10): hit-stop, fur poof, CAUGHT!, a life pops off the HUD, every predator poofs back to its
      spawn, then after respawnDelay s the hare pops out of the burrow blinking (invuln s) and the Director blocks
      attacks for respawnNoAttack s; at 0 lives the stage is over
    - Leverets (design 3.9): the line runs in updatePost, after every object moved this tick (updateLine): the hare
      finds a hiding leveret by running over its tuft, the line follows the hare's path, a stalking predator touching
      leveret k scatters k and every one behind it, a strike or a dive makes the ones near it duck, and a leveret
      reaching the burrow tile dives in; the dives of one pass are a group, banked as 100 x n(n+1)/2; when every
      leveret is home the stage is clear
    - Stage 1 (design 5.3): a gold chevron over the first tuft until the first find, then over the burrow until the
      first bank
*/

'use strict';

// Endless Moonlight (design 5.7): the stage 6 map with every predator, 3 leverets always hidden, a new one hiding as
// each is banked; every bank of 3 or more raises the level (faster stalking, shorter gaps); no clear, 3 lives
const ENDLESS_STAGE_INDEX = 5;

const PlayScene =
{
    stageIndex: 0,
    endless: false, // set with stageIndex before setScene: an Endless Moonlight run

    enter()
    {
        tweenStopAll();
        Juice.reset();
        Input.reset();

        if (this.endless) this.stageIndex = ENDLESS_STAGE_INDEX;
        const stage = this.stage = this.endless ?
            {...STAGES[ENDLESS_STAGE_INDEX], name: 'ENDLESS MOONLIGHT'} : STAGES[this.stageIndex];
        this.endlessLevel = 0;
        this.endlessHome = 0;
        const field = this.field = new Field(stage.map);
        this.ground = buildGround(stage, field);
        new SceneUnderlay(()=> this.renderUnder());
        this.tufts = field.tufts.map((t)=> new Tuft(field, t));
        this.bales = field.bales.map((b)=> new Bale(field, b, this));
        for (let ty = 0; ty < field.h; ++ty)
        for (let tx = 0; tx < field.w; ++tx)
            field.get(tx, ty) === 'T' && new Canopy(field, tx, ty, this);

        const burrow = vec2(field.burrow.tx, field.burrow.ty);
        this.hare = new Hare(field, burrow, stage.season === 'winter' ? this.ground : undefined);
        this.hare.onStart = ()=> this.state === 'ready' && this.setState('play');
        this.hare.onTurnHook = (oldDir, newDir, type)=> Director.checkJink(oldDir, newDir, type);
        Input.pointerRef = this.hare.pos;

        Score.reset(stage);
        Director.reset(this);
        Thump.reset(this);
        Tutorial.reset();
        this.endless || this.isDemo || Save.recordPlay(this.stageIndex);
        this.isPaused = false;
        this.overlay = undefined;  // the pause menu, or the options over it
        this.saveResult = undefined;
        this.mercy = false;
        this.predators = stage.foxes.filter((k)=> field.spawns[k]).map((k)=> new Fox(this, field.spawns[k], k));
        stage.boar && field.spawns.O && this.predators.push(new Boar(this, field.spawns.O));
        this.hawk = stage.hawk ? new Hawk(this, stage.owl) : undefined;
        this.hawk && this.predators.push(this.hawk);
        new DangerOverlay();
        new SceneUnderlay(()=> this.renderOver(), 1500);
        ambienceStage(this);

        // the leverets hide in the L tufts (design 3.9)
        this.leverets = this.tufts.filter((t)=> t.leveret).map((t)=> new Leveret(this, t));
        if (this.endless)
        {
            // three stay hidden, the rest of the stage's leverets are not there
            const keep = new Set([...this.leverets].sort(()=> rand() - .5).slice(0, 3));
            for (const l of this.leverets)
                if (!keep.has(l))
                {
                    l.tuft.leveret = false;
                    field.get(l.tuft.tile.x, l.tuft.tile.y) === 'L' && field.set(l.tuft.tile.x, l.tuft.tile.y, '"');
                    l.destroy();
                }
            this.leverets = [...keep];
        }
        this.line = [];
        this.lineOdo = this.hare.trail.odo;
        this.lineFrame = -1;
        this.bankGroup = undefined;
        this.foundAny = false;
        this.bankedAny = false;
        this.results = undefined;

        this.lives = Director.assist ? TUNE.livesAssist : TUNE.lives;
        this.lifeLostTime = -1e9;  // real time a life icon popped off the HUD
        this.banked = 0;
        this.leveretTotal = this.endless ? 3 : field.tufts.filter((t)=> t.leveret).length;
        this.stageTime = 0;
        this.caughtBy = undefined;
        this.caughtReset = false;
        this.setState('intro');
        this.updateCamera();
    },

    leave()
    {
        Input.pointerRef = undefined;
        Tutorial.reset();
        Juice.reset();
        this.isPaused && this.resume();
    },

    // -------------------------------------------------------------------------------------------------------------
    // pause (design 6): P, Esc or Start; the menu, the options over it; music ducked; auto-pause on losing focus

    canPause() { return ['intro', 'ready', 'play', 'caught'].includes(this.state); },

    pause()
    {
        if (this.isPaused || !this.canPause()) return;
        this.isPaused = true;
        setPaused(true);
        musicDuck(true);
        sfxPlay('menuSelect');
        this.overlay = this.pauseMenu = new Menu([
            {label: 'RESUME', action: ()=> this.resume()},
            {label: 'RESTART STAGE', action: ()=> this.restart()},
            {label: 'OPTIONS', action: ()=> this.overlay = makeOptionsMenu(()=> this.overlay = this.pauseMenu)},
            {label: 'STAGES', action: ()=> setScene(StageSelectScene)},
            {label: 'QUIT TO TITLE', action: ()=> setScene(TitleScene)},
        ], {title: 'PAUSED', y: 86, width: 160, onBack: ()=> this.resume()});
    },

    resume()
    {
        if (!this.isPaused) return;
        this.isPaused = false;
        this.overlay = this.pauseMenu = undefined;
        setPaused(false);
        musicDuck(false);
        Input.frozenPress = DIR_NONE; // a menu press is not a turn
    },

    /** Losing focus (another tab, another window) pauses a live stage */
    autoPause()
    {
        if (headlessMode || window.JINK_TEST || getScene() !== this) return;
        this.pause();
    },

    restart()
    {
        sfxPlay('menuSelect');
        Input.restartLatch = true;
        setScene(PlayScene);
    },

    /** The score shown on the HUD, rolling up */
    get score() { return Score.shown; },

    setState(state)
    {
        this.state = state;
        this.stateTime = 0;
        this.resultsCue = 0;
        if (state === 'intro' && !this.isDemo)
            musicPlay(musicForStage(this.stage));
        if (state === 'clear' && !this.isDemo)
            musicJingle('clear');
        if (state === 'gameover' && !this.isDemo)
            musicJingle('over');
        if (state === 'ready')
            this.hare.control = !this.isDemo; // the demo's bot steers the mover itself
        if (state === 'play' && !this.caughtBy)
            sfxPlay('go');
    },

    /** The bale on a tile, if any */
    baleAt(tx, ty) { return this.bales.find((b)=> b.tile.x === tx && b.tile.y === ty); },

    /** The title's attract demo (design 6): the stage runs under the bot with no input, saving or music; it ends a
     *  while after a clear or a game over (demoOver), and the title starts a new one */
    updateDemo()
    {
        this.stateTime += timeDelta;
        if (this.state === 'intro' && this.stateTime >= TUNE.introTime)
            this.setState('ready');
        if (this.state === 'play')
        {
            this.stageTime += timeDelta;
            Director.update();
        }
        if (this.state === 'caught')
            this.updateCaught();
        if (this.state === 'clear' && this.stateTime > 2.5 || this.state === 'gameover' && this.stateTime > 1.5 ||
            this.stageTime > 150)
            this.demoOver = true;
        this.bot.update();
        Score.update();
        this.updateCamera();
    },

    update()
    {
        if (this.isDemo) return this.updateDemo();
        if (this.isPaused) return;
        this.stateTime += timeDelta;
        // hold R (Y) to restart while playing (design 4), a ring fills over restartHold s
        if (['ready', 'play', 'caught'].includes(this.state) && Input.restartHeld >= TUNE.restartHold)
            return this.restart();
        // THUMP (design 3.11): the keys, a right click, or the touch button
        if (this.state === 'play' && (Input.thump || Input.tap && this.thumpButtonHit(Input.tapPos)))
            Thump.tryUse();
        if (this.state === 'intro' && this.stateTime >= TUNE.introTime)
            this.setState('ready');
        if (this.state === 'play')
        {
            this.stageTime += timeDelta;
            Director.update();
            this.updateHeartbeat();
        }
        if (this.state === 'caught')
            this.updateCaught();
        const stagesTap = Input.tap && hudPauseButtonShown() && this.gameoverStagesHit(Input.tapPos);
        const retry = Input.restartHeld > 0 || Input.confirm || Input.tap && !stagesTap;
        if (this.state === 'gameover' && this.stateTime > .5 && (Input.back || stagesTap))
        {
            sfxPlay('menuBack');
            setScene(StageSelectScene);
            return;
        }
        if (this.state === 'gameover' && this.stateTime > .5 && retry)
        {
            sfxPlay('menuSelect');
            setScene(PlayScene);
            return;
        }
        if (this.state === 'clear' && this.stateTime >= TUNE.clearTime)
            this.setState('results');
        this.state === 'results' && this.resultsSounds();
        if (this.state === 'results' && this.stateTime > .6 && Input.back)
        {
            sfxPlay('menuBack');
            StageSelectScene.focus = min(this.stageIndex + 1, STAGES.length - 1);
            setScene(StageSelectScene);
            return;
        }
        if (this.state === 'results' && this.stateTime > .6)
        {
            const retryTap = Input.tap && this.resultsButtons()[0].hit(Input.tapPos);
            if (Input.restartHeld > 0 || retryTap)
            {
                sfxPlay('menuSelect');
                setScene(PlayScene);
                return;
            }
            if (Input.next || Input.confirm || Input.tap)
            {
                // the next stage; after the last one, back to the title (the ending comes later)
                sfxPlay('menuSelect');
                if (this.stageIndex + 1 < STAGES.length)
                {
                    PlayScene.stageIndex = this.stageIndex + 1;
                    setScene(PlayScene);
                }
                else
                    setScene(EndingScene);
                return;
            }
        }
        Score.update();
        this.updateCamera();
    },

    updatePost()
    {
        if (this.isDemo) return this.updateLine();
        if (this.isPaused)
        {
            // P, Start or Esc resumes from the pause menu itself; the options handle their own back
            if (this.overlay === this.pauseMenu && Input.pause)
                return this.resume();
            return this.overlay && this.overlay.update();
        }
        // P, Esc, Start, or the HUD's pause button for touch and the mouse (design 7.5); here, not in update, so it
        // works while frozen too (the tutorial prompt, hit-stop)
        if (this.canPause() && (Input.pause || Input.tap && hudPauseButtonHit(Input.tapPos)))
            return this.pause();
        Tutorial.update(this);
        this.updateLine();
    },

    /** The heartbeat (design 8.2): a low lub-dub every 0.6 s while an attack is live or a predator that can catch
     *  is within 3 tiles of the hare */
    updateHeartbeat()
    {
        const hare = this.hare;
        const danger = Director.attacks.length > 0 || this.predators.some((p)=> p.isOut() && p.isHarmful() &&
            p.pos.distance(hare.pos) < 3);
        if (!danger) return void (this.heartTime = .45);
        if ((this.heartTime = (this.heartTime || 0) + timeDelta) < .6) return;
        this.heartTime = 0;
        sfxPlay('heart');
        sfxLater('heart', .14, {vol: .7});
    },

    /** The touch THUMP button (design 7.5): a 36 px circle at the bottom right, shown on touch devices */
    thumpButtonHit(p) { return isTouchDevice && !hudTouchPadOn() && Thump.enabled() && p.distance(vec2(450, 240)) < 20; },

    // ---------------------------------------------------------------------------------------------------------
    // leverets (design 3.9)

    /** Once per tick that ran the objects: finds, the line, touches, banking */
    updateLine()
    {
        if (this.state !== 'play' || frame === this.lineFrame) return;
        this.lineFrame = frame;
        const hare = this.hare, trail = hare.trail, field = this.field;
        const moved = trail.odo - this.lineOdo;
        this.lineOdo = trail.odo;

        // the hare runs over a hiding leveret's tuft: it pops out and joins the end of the line
        if (hare.state === 'run' || hare.state === 'idle')
            for (const l of this.leverets)
                if (l.state === 'hidden' && this.line.length < TUNE.lineMax && hare.pos.distance(l.pos) <= .15)
                {
                    l.pop();
                    this.line.push(l);
                    this.foundAny = true;
                }

        // the line: each one stands still until it is spacing x k back, and hops to catch up when too far back;
        // with the hare stopped on the burrow they all hop home
        const spacing = hare.moving ? TUNE.leveretSpacing : hare.onBurrow() ? 0 : TUNE.leveretBunch;
        const burrow = field.burrow;
        let k = 0;
        for (const l of [...this.line])
        {
            l.behind += moved;
            if (l.state !== 'follow')
            {
                ++k;
                continue;
            }
            const target = spacing * (k + 1);
            if (l.behind > target)
                l.behind = max(target, l.behind - TUNE.leveretCatchUp);
            l.follow(trail.pathAt(l.behind));
            if (floor(l.pos.x) === burrow.tx && floor(l.pos.y) === burrow.ty)
                this.bankOne(l);
            else
                ++k;
        }

        // predators: a stalking one touching the line scatters from there back, a strike makes them duck
        for (const p of this.predators)
        {
            if (p.state === 'stalk' && p.isOut())
            {
                const i = this.line.findIndex((l)=> l.state === 'follow' && l.pos.distance(p.pos) < TUNE.leveretTouch);
                i >= 0 && this.scatterLine(i);
            }
            else if (p.state === 'strike' || p.state === 'skid')
                this.duckLeverets(p.pos, .8);
        }

        // a bank group ends when no one dived for bankGroupGap s, or the line is empty
        const g = this.bankGroup;
        if (g && (time - g.last > TUNE.bankGroupGap || !this.line.some((l)=> l.state === 'follow')))
            this.closeBank();
    },

    /** A leveret dived into the burrow: one more in this pass's group, a pop on a rising arpeggio */
    bankOne(leveret)
    {
        this.line.splice(this.line.indexOf(leveret), 1);
        leveret.dive();
        ++this.banked;
        const g = this.bankGroup ||= {n: 0, last: 0};
        ++g.n;
        g.last = time;
        const arpeggio = [0, 4, 7, 12, 16, 19];
        sfxPlay('bankPop', {semi: arpeggio[min(g.n, arpeggio.length) - 1]});
    },

    /** Score the open bank group; the stage is clear when everyone is home */
    closeBank()
    {
        const g = this.bankGroup;
        this.bankGroup = undefined;
        if (!g) return;
        const b = this.field.burrow;
        Score.onBank(g.n, this.field.center(b.tx, b.ty));
        Juice.shake(.1);
        this.bankedAny = true;
        if (this.endless)
            return this.endlessBanked(g.n);
        if (this.state === 'play' && this.banked >= this.leveretTotal)
            this.stageClear();
    },

    /** Endless: a bank of 3 or more raises the level; new leverets hide so three are always out there */
    endlessBanked(n)
    {
        this.endlessHome += n;
        if (n >= 3)
        {
            ++this.endlessLevel;
            const b = this.field.burrow;
            fxCallout('FASTER!', this.field.center(b.tx, b.ty).add(vec2(0, 2.2)), {color: PALC.r, delay: .3});
        }
        this.banked = 0;
        const out = this.leverets.filter((l)=> l.state !== 'home' && l.state !== 'bank').length;
        for (let k = out; k < 3; ++k)
            this.hideNewLeveret();
        this.leverets = this.leverets.filter((l)=> l.state !== 'home');
    },

    /** Endless: a new leveret hides in a random free tuft away from the hare */
    hideNewLeveret()
    {
        const field = this.field, ht = this.hare.mover.tile();
        const free = this.tufts.filter((t)=> !t.leveret && !t.covered() &&
            abs(t.tile.x - ht.x) + abs(t.tile.y - ht.y) > 3 && !this.leverets.some((l)=> l.tuft === t));
        if (!free.length) return;
        const tuft = free[randInt(free.length)];
        tuft.leveret = true;
        field.set(tuft.tile.x, tuft.tile.y, 'L');
        this.leverets.push(new Leveret(this, tuft));
    },

    /** Endless: the stalk speed and attack gap for the level (faster, shorter, capped) */
    endlessStalk(base) { return this.endless ? min(.10, base + .004 * this.endlessLevel) : base; },
    endlessGap(base) { return this.endless ? max(.5, base - .05 * this.endlessLevel) : base; },

    /** Scatter leveret i of the line and every one behind it to the nearest free tufts */
    scatterLine(i)
    {
        const out = this.line.splice(i);
        out.forEach((l, n)=> l.scatter(this.freeTuft(l), .05 * n));
    },

    /** The nearest free tuft by the hare's BFS distance (design 3.9), never the one the hare is on if it can help,
     *  and never one the hare can not reach from the burrow (a bale may have shut it in) if it can help */
    freeTuft(leveret)
    {
        // the BFS starts on a walkable tile: the leveret's own, or the nearest one if it stands on a solid one
        const field = this.field, t = field.nearestWalkable(field.tileOf(leveret.pos), 'hare');
        const dist = field.bfs(t, 'hare'), home = field.bfs(vec2(field.burrow.tx, field.burrow.ty), 'hare');
        const ht = this.hare.mover.tile();
        let best, bestDist = 1e9, fallback;
        for (const tuft of this.tufts)
        {
            if (tuft.leveret || tuft.covered()) continue;
            fallback ||= tuft;
            if (tuft.tile.x === ht.x && tuft.tile.y === ht.y) continue;
            if (home[field.index(tuft.tile.x, tuft.tile.y)] < 0) continue;
            const d = dist[field.index(tuft.tile.x, tuft.tile.y)];
            const score = d >= 0 ? d : 1e3 + abs(tuft.tile.x - t.x) + abs(tuft.tile.y - t.y);
            if (score < bestDist)
                best = tuft, bestDist = score;
        }
        return best || fallback || this.tufts[0];
    },

    /** Leverets in the line near pos duck (a dash, a charge, a dive) */
    duckLeverets(pos, radius)
    {
        for (const l of this.line)
            l.state === 'follow' && l.pos.distance(pos) < radius && l.duck();
    },

    /** Is a tile taken by an animal (the bale push check)? An animal in it or partly in it, or the hare's path
     *  that the leveret line still has to follow through it (an animal leaving a centre toward a tile that turns
     *  solid stops on that centre, GridMover) */
    tileOccupied(tx, ty)
    {
        const near = (p)=> abs(p.x - tx - .5) < .95 && abs(p.y - ty - .5) < .95;
        if (near(this.hare.pos)) return true;
        if (this.leverets.some((l)=> (l.inLine() || l.state === 'scatter') && near(l.pos))) return true;
        if (this.predators.some((p)=> p.isOut() && near(p.pos))) return true;
        const back = max(0, ...this.line.map((l)=> l.behind));
        for (let d = 0; d < back; d += .25)
        {
            const p = this.hare.trail.pathAt(d);
            if (floor(p.x) === tx && floor(p.y) === ty) return true;
        }
        return false;
    },

    /** Every leveret is home (design 6): predators slink off, binkies, confetti, the jingle, then the results */
    stageClear()
    {
        const hare = this.hare;
        this.setState('clear');
        Director.clear();
        this.predators.forEach((p)=> p.leave());
        hare.cheer();
        this.results = Score.onClear(this.stageTime, this.stageIndex, this.banked + '/' + this.leveretTotal);
        if (!this.isDemo)
        {
            this.saveResult = Save.recordClear(this.stageIndex, Score.total, Score.stats.catches > 0);
            Save.recordStats(Score.stats);
            Score.stats.catches || medalUnlock('ACH_07_UNTOUCHABLE');
            this.stageIndex === STAGES.length - 1 && medalUnlock('ACH_08_HOME');
            platformPostStage(this.stageIndex, Score.total);
        }
        Juice.shake(.2);
        particleEffect('confetti', hare.pos.add(vec2(0, .6)));
        fxCallout('MEADOW CLEAR!', hare.pos.add(vec2(0, 2.4)), {color: PALC.u, life: 1.6, delay: .35}); // after the bank's points
        // the clear arpeggio in the stage song's key and mode, like the jink notes
        const [key, mode] = SFX_KEYS[this.stage.song] || SFX_KEYS.spring, third = mode === 'minor' ? 3 : 4;
        [0, third, 7, 12, 12 + third].forEach((semi, i)=> sfxLater('jinkZig', .1 * i, {semi: semi + key}));
        sfxLater('perfect', .55);
    },

    /** A predator caught the hare (design 3.10) */
    onCaught(pred)
    {
        if (this.state !== 'play') return;
        // a bank group still open is scored first, and it may have been the last leveret home
        if (this.bankGroup)
        {
            this.closeBank();
            if (this.state !== 'play') return;
        }
        const hare = this.hare;
        hare.catch();
        this.caughtBy = pred;
        this.caughtReset = false;
        ++Score.stats.catches;

        // the predator pounces onto the hare
        pred.pos.setFrom(pred.pos.lerp(hare.pos, .6));
        Director.clear();
        this.predators.forEach((p)=> p.onHareCaught());
        this.scatterLine(0); // the whole line scatters (design 3.10)

        --this.lives;
        this.lifeLostTime = timeReal;
        this.setState('caught');

        Juice.hitStop(TUNE.hitStopCaught);
        Juice.shake(.8);
        Juice.vignette(PALC.r.withAlpha(.7), .5);
        particleEffect('hit', hare.pos, {hue: .08, saturation: .5, scale: .8});
        fxCallout('CAUGHT!', hare.pos.add(vec2(0, 1)), {color: PALC.r, life: 1.2});
        sfxCaught();
        if (!this.isDemo)
        {
            gamepadVibrate(undefined, 120);
            navigator.userActivation?.hasBeenActive && vibrate(60); // without a tap first the browser complains
        }
    },

    updateCaught()
    {
        // after the hit-stop the hare ducks into the burrow and the predators poof back home
        if (!this.caughtReset && this.stateTime >= .4)
        {
            this.caughtReset = true;
            particleEffect('smoke', this.hare.pos, {scale: .5, emitTime: .15});
            this.hare.hide();
            this.predators.forEach((p)=> p.resetToSpawn());
        }
        if (this.stateTime < TUNE.respawnDelay) return;
        if (this.lives <= 0 && this.isDemo)
            return this.setState('gameover');
        if (this.lives <= 0)
        {
            if (this.endless)
            {
                this.endlessNewBest = Score.total > Save.data.endlessBest;
                Save.data.endlessBest = max(Save.data.endlessBest, Score.total);
                Save.write();
                platformPostEndless(Score.total);
            }
            else
                this.mercy = Save.recordFail(this.stageIndex);
            Save.recordStats(Score.stats);
            return this.setState('gameover');
        }

        // pop out of the burrow, blinking
        this.hare.respawn(Director.assist ? TUNE.invulnAssist : TUNE.invuln);
        particleEffect('splash', this.hare.pos, {hue: juiceHue('splash', .08), scale: .3});
        sfxPlay('bankPop', {semi: 12});
        Director.block(TUNE.respawnNoAttack);
        this.setState('play');
        this.caughtBy = undefined;
    },

    // the intro irises in from introZoom x on the burrow to 1x on the field; Juice adds the shake
    updateCamera()
    {
        const home = vec2(...TUNE.cameraPos);
        let p = 1;
        if (this.state === 'intro')
            p = smoothStep(this.stateTime / TUNE.introTime);
        const burrow = this.field.center(this.field.burrow.tx, this.field.burrow.ty);
        const scale = lerp(TUNE.cameraScale * TUNE.introZoom, TUNE.cameraScale, p);
        setCameraScale(scale);
        const room = mainCanvasSize.scale(.5 / TUNE.cameraScale - .5 / scale); // how far the zoomed view can slide
        const at = burrow.lerp(home, p);
        Juice.cameraBase = p >= 1 ? home :
            vec2(clamp(at.x, home.x - room.x, home.x + room.x), clamp(at.y, home.y - room.y, home.y + room.y));
        setCameraPos(Juice.cameraBase);
    },

    // between the ground and the sprites: the trail, then soft plum shadows under the animals (design 7.4)
    renderUnder()
    {
        this.hare.trail.render();
        const shadow = PALC.p.withAlpha(.3);
        const h = this.hare;
        h.state === 'sit' || h.state === 'hidden' || drawEllipse(h.pos.add(vec2(0, -.4)), vec2(.8, .3), shadow);
        for (const l of this.leverets)
            (l.inLine() || l.state === 'scatter') && drawEllipse(l.pos.add(vec2(0, -.22)), vec2(.5, .2), shadow);
        // a predator with a shadow of its own draws it (the hawk's on the ground); never test for an engine method
        // name here, every EngineObject has renderShadow (the light system's shadow pass)
        for (const p of this.predators)
        {
            if (p.drawGroundShadow)
                p.drawGroundShadow();
            else if (p.isOut())
                drawEllipse(p.pos.add(vec2(0, -.42)), vec2(p.mover.dir % 2 ? 1.2 : .8, .32), shadow);
        }
    },

    // over the sprites: the results' dimmed field and the gold route drawing in (design 6, 7.4)
    renderOver()
    {
        Thump.renderWorld();
        if (this.state !== 'results') return;
        const a = min(1, this.stateTime / .3);
        drawRect(vec2(TUNE.mapW / 2, TUNE.mapH / 2), vec2(TUNE.mapW, TUNE.mapH), PALC.p.withAlpha(.5 * a));
        this.hare.trail.renderRoute(this.stateTime / TUNE.routeDrawTime);
    },

    render() {},

    renderPost()
    {
        Juice.renderPost();
        this.state === 'results' ? hudBand() : hudDraw(this); // the HUD steps aside for the results, its band stays
        this.renderChevrons();

        // stage banner, slides in during the intro and out after it
        const goal = this.stageIndex === 0 && !this.endless; // stage 1 says what to do, and keeps saying it until a key
        let t = this.state === 'intro' ? this.stateTime : this.state === 'ready' ? TUNE.introTime + this.stateTime : 9;
        const show = TUNE.introTime + 1.2;
        if (goal && this.state === 'ready') t = min(t, show - .3);
        if (t < show)
        {
            const slide = min(t / .25, 1, (show - t) / .25);
            const x = lerp(-200, 240, smoothStep(slide));
            // the middle band, unless the hare and its keycaps sit there; then above or below them
            const hy = worldToScreen(this.hare.pos).y, by = abs(hy - 126) < 48 ? (hy > 126 ? 52 : 200) : 112;
            hudRect(0, by, 480, goal ? 40 : 28, PALC.p.withAlpha(.85 * slide).toString());
            hudText((this.endless ? '' : (this.stageIndex + 1) + ' - ') + this.stage.name, x, by + 6, {scale: 2, color: PALC.c});
            goal && hudText('FIND THE LEVERETS IN THE TALL GRASS - BRING THEM HOME', x, by + 27, {color: PALC.u});
        }

        // four pulsing direction keycaps around the sitting hare (design 5.3)
        if (this.state === 'ready')
        {
            const pulse = (time * 3 | 0) % 2;
            const c = worldToScreen(this.hare.pos);
            const r = 18 + pulse;
            const caps = [[0, -r, '^'], [r, 0, '>'], [0, r, 'V'], [-r, 0, '<']];
            for (const [dx, dy, glyph] of caps)
            {
                const x = clamp(round(c.x + dx), 8, 472), y = clamp(round(c.y + dy), 40, 260); // on screen at the fence
                hudRect(x - 6, y - 6, 12, 12, PAL.k);
                hudRect(x - 5, y - 5, 10, 10, PAL.c);
                hudText(glyph, x, y - 4, {color: PALC.k, shadow: false});
            }
        }

        this.state === 'results' && this.renderResults();
        this.renderRestartRing();

        // game over card (design 6): the score is shown, not saved
        if (this.state === 'gameover')
        {
            const a = min(1, this.stateTime / .3);
            hudRect(0, 0, 480, 270, PALC.p.withAlpha(.55 * a).toString());
            const buttons = hudPauseButtonShown();
            hudRect(120, 80, 240, buttons ? 126 : 110, PALC.p.withAlpha(.95 * a).toString());
            hudText('CAUGHT!', 240, 92, {scale: 3, color: PALC.r, alpha: a});
            hudText('SCORE ' + String(Score.total).padStart(6, '0'), 240, 130, {scale: 2, color: PALC.u, alpha: a});
            if (this.endless)
                hudText((this.endlessNewBest ? 'NEW BEST! ' : 'BEST ') + String(Save.data.endlessBest).padStart(6, '0') +
                    '  -  ' + this.endlessHome + ' HOME', 240, 150, {color: this.endlessNewBest ? PALC.l : PALC.c, alpha: a});
            const prompt = isTouchDevice ? 'TAP TO RETRY' : usingMouseInput() ? 'CLICK OR R TO RETRY' : 'R RETRY - ESC STAGES';
            (timeReal * 2 | 0) % 2 || hudText(prompt, 240, 166, {color: PALC.c, alpha: a});
            this.mercy && hudText('STAGE ' + (this.stageIndex + 2) + ' IS OPEN - OR TRY ASSIST', 240, 178,
                {color: PALC.l, alpha: a});
            if (buttons)
            {
                hudRect(200, 188, 80, 14, PAL.k);
                hudRect(201, 189, 78, 12, PAL.P);
                hudText('< STAGES', 240, 192, {color: PALC.c, alpha: a});
            }
        }

        Tutorial.render(this);
        if (this.isPaused)
        {
            hudRect(0, 0, 480, 270, PALC.p.withAlpha(.5).toString());
            this.overlay && this.overlay.render();
        }
    },

    // hold R: a ring of 12 dots fills around the hare over restartHold s (design 4)
    renderRestartRing()
    {
        const held = Input.restartHeld;
        if (held <= 0 || this.isPaused || !['ready', 'play', 'caught'].includes(this.state)) return;
        const c = worldToScreen(this.hare.pos), p = clamp(held / TUNE.restartHold);
        for (let k = 0; k < 12; ++k)
        {
            const angle = k / 12 * PI * 2, lit = k / 12 < p;
            hudRect(round(c.x + Math.sin(angle) * 14) - 1, round(c.y - Math.cos(angle) * 14) - 1, 3, 3,
                lit ? PAL.u : PALC.k.withAlpha(.5).toString());
        }
        hudText('R', round(c.x), round(c.y) - 22, {color: PALC.u});
    },

    // stage 1 (design 5.3): a bouncing gold chevron over the first tuft until the first find, then over the burrow
    // until the first bank
    renderChevrons()
    {
        if (this.stageIndex || (this.state !== 'play' && this.state !== 'ready')) return;
        let at;
        const c = this.stage.intro.chevron;
        if (!this.foundAny && c)
            at = this.field.center(c[0], c[1]);
        else if (this.foundAny && !this.bankedAny && this.line.length)
            at = this.field.center(this.field.burrow.tx, this.field.burrow.ty);
        if (!at) return;
        const p = worldToScreen(at.add(vec2(0, 1)));
        const bob = round(Math.abs(Math.sin(timeReal * PI * 2)) * -4);
        hudText('V', round(p.x), round(p.y - 4 + bob), {color: PALC.u});
    },

    // the results panel (design 6, M1): the score lines appear one by one and count up, then the keys
    renderResults()
    {
        const t = this.stateTime, lines = this.results || [];
        const x0 = 262, x1 = 462, slide = Ease.OUT(Ease.POWER(2))(min(1, t / .3));
        const ox = round((1 - slide) * 240);
        hudRect(250 + ox, 36, 224, 214, PALC.p.withAlpha(.85).toString()); // the gold route shows through
        hudRect(250 + ox, 36, 224, 2, PAL.u);
        hudText('MEADOW CLEAR!', 362 + ox, 46, {scale: 2, color: PALC.u});
        hudText((this.stageIndex + 1) + ' - ' + this.stage.name, 362 + ox, 68, {color: PALC.a});
        const lineAt = (i)=> .5 + .3 * i;
        lines.forEach(([label, points], i)=>
        {
            const age = t - lineAt(i);
            if (age < 0) return;
            const y = 88 + i * 16;
            const shown = round(points * min(1, age / .25));
            hudText(label, x0 + ox, y, {align: 'left', color: PALC.c});
            hudText('+' + shown, x1 + ox, y, {align: 'right', color: points ? PALC.u : PALC.P});
        });
        const totalAge = t - lineAt(lines.length);
        if (totalAge >= 0)
        {
            hudRect(x0 + ox, 183, x1 - x0, 1, PAL.P);
            const shown = round(Score.total * min(1, totalAge / .4));
            hudText('TOTAL', x0 + ox, 191, {align: 'left', scale: 2, color: PALC.c});
            hudText(String(shown).padStart(6, '0'), x1 + ox, 191, {align: 'right', scale: 2, color: PALC.u});
            const r = this.saveResult;
            if (r && totalAge > .4)
            {
                for (let k = 0; k < 3; ++k)
                    totalAge > .4 + .15 * k && hudSprite('carrot', k < r.carrots ? 'full' : 'empty', x0 + ox + 62 + k * 17, 187);
                r.newBest && (timeReal * 3 | 0) % 2 && hudText('NEW BEST!', x1 + ox, 210, {align: 'right', color: PALC.l});
            }
        }
        // the two buttons, for the keys and for a click or a tap; the one a key or a tap anywhere picks pulses
        if (t > .6)
            for (const b of this.resultsButtons())
            {
                const lit = b.main && (timeReal * 2 | 0) % 2 === 0;
                hudRect(b.x + ox, b.y, b.w, b.h, PAL.k);
                hudRect(b.x + ox + 1, b.y + 1, b.w - 2, b.h - 2, lit ? PAL.u : PAL.P);
                hudText(b.label, b.x + ox + b.w / 2, b.y + 5, {color: lit ? PALC.k : PALC.c, shadow: !lit});
            }
    },

    gameoverStagesHit(p) { return p.x >= 200 && p.x < 280 && p.y >= 188 && p.y < 202; },

    /** The results' sounds in step with renderResults: a tick per score line, a pop on the total, a note per carrot */
    resultsSounds()
    {
        const lines = this.results || [], r = this.saveResult, at = (i)=> .5 + .3 * i; // renderResults' timing
        const cues = lines.map((l, i)=> [at(i), 'menuMove', i * 2]);
        cues.push([at(lines.length), 'bankPop', 0]);
        for (let k = 0; r && k < r.carrots; ++k)
            cues.push([at(lines.length) + .4 + .15 * k, 'jinkZig', sfxScaleSemi(1 + k * 2, this.stage)]);
        while (this.resultsCue < cues.length && this.stateTime >= cues[this.resultsCue][0])
        {
            const [, name, semi] = cues[this.resultsCue++];
            sfxPlay(name, {semi});
        }
    },

    /** The results' buttons in screen pixels: RETRY, then NEXT (the default for a key or a tap elsewhere) */
    resultsButtons()
    {
        const last = this.stageIndex + 1 >= STAGES.length, keys = !isTouchDevice;
        const button = (x, label, main)=> ({x, y: 220, w: 92, h: 18, label, main,
            hit: (p)=> p.x >= x && p.x < x + 92 && p.y >= 220 && p.y < 238});
        return [
            button(264, (keys ? 'R ' : '') + 'RETRY', false),
            button(368, (keys ? 'N ' : '') + (last ? 'TITLE' : 'NEXT'), true),
        ];
    },
};

// losing focus pauses a live stage (design 4)
addEventListener('blur', ()=> PlayScene.autoPause());
document.addEventListener('visibilitychange', ()=> document.hidden && PlayScene.autoPause());
