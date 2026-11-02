/*
    Save: bests, carrots, unlocks, options and stats in localStorage (design 10.5)
    - readSaveData merges one level deep only, so load() merges options, tutorial and stats and maps the stages
    - Headless runs (the tests) read the defaults and never write, so they never touch a player's save
    - Carrots per stage (design 5.6): 1 cleared, 2 cleared without being caught, 3 at or above the gold score
    - Unlocks: clearing stage N unlocks N+1, and so do 2 game overs on N (the mercy unlock, design 5.2)
    - Assist runs count locally like any other run (design 5.6)
*/

'use strict';

const DEFAULT_SAVE = {
    version: 1,
    stages: [0, 1, 2, 3, 4, 5].map(()=> ({best: 0, carrots: 0, cleared: false, fails: 0, played: false})),
    unlockAll: false,
    endlessUnlocked: false,
    endlessBest: 0,
    options: {music: .7, sfx: .8, assist: false, shake: 1, muted: false, tv: false, touchPad: false},
    tutorial: {fox: false, hawk: false, boar: false, thump: false},
    stats: {jinks: 0, perfects: 0, bonks: 0, banked: 0, catches: 0},
};

const Save =
{
    data: undefined,

    /** Read the save, filling anything missing from the defaults */
    load()
    {
        const fresh = JSON.parse(JSON.stringify(DEFAULT_SAVE));
        const raw = headlessMode ? fresh : readSaveData(SAVE_NAME, fresh);
        const data = {...fresh, ...raw};
        for (const key of ['options', 'tutorial', 'stats'])
            data[key] = {...fresh[key], ...(raw[key] || {})};
        data.stages = fresh.stages.map((s, i)=> ({...s, ...((raw.stages || [])[i] || {})}));
        this.data = data;
        this.apply();
        return data;
    },

    write()
    {
        // headless tests and the render smoke test's frame (window.JINK_TEST) never touch a player's save
        headlessMode || window.JINK_TEST || writeSaveData(SAVE_NAME, this.data);
    },

    /** Push the options into the systems that use them */
    apply()
    {
        const o = this.data.options;
        musicVolume = o.music;
        sfxVolume = o.sfx;
        Director.assist = !!o.assist;
        Juice.shakeScale = o.shake;
        setSoundVolume(o.muted ? 0 : SAVE_MASTER_VOLUME);
        musicSetVolume(o.music);
        ambienceApplyFilter();
        // the on screen d-pad (touch devices, Options): an 8-way pad on the left, one button (THUMP) on the right
        setTouchGamepadEnable(!!o.touchPad && isTouchDevice);
        setTouchGamepadAnalog(false);
        setTouchGamepadButtonCount(1);
        setTouchGamepadPassthrough(true); // taps off the pad still reach menus, the pause button and the results
    },

    /** Is stage i open to play? */
    unlocked(i)
    {
        const s = this.data.stages;
        return i === 0 || this.data.unlockAll || s[i - 1].cleared || s[i - 1].fails >= 2 || s[i].played;
    },

    /** The stage PLAY continues at: the first unlocked stage not yet cleared, or stage 1 */
    continueStage()
    {
        const s = this.data.stages;
        for (let i = 0; i < s.length; ++i)
            if (!s[i].cleared && this.unlocked(i)) return i;
        return 0;
    },

    /** Carrots for a clear (design 5.6) */
    carrotsFor(i, score, caught)
    {
        return 1 + (caught ? 0 : 1) + (score >= TUNE.goldScore[i] ? 1 : 0);
    },

    /** A stage was cleared; returns {newBest, carrots} */
    recordClear(i, score, caught)
    {
        const s = this.data.stages[i];
        const carrots = this.carrotsFor(i, score, caught);
        const newBest = score > s.best;
        s.best = max(s.best, score);
        s.carrots = max(s.carrots, carrots);
        s.cleared = s.played = true;
        this.write();
        return {newBest, carrots};
    },

    /** A game over on stage i; returns true when it just unlocked the next stage (the mercy unlock) */
    recordFail(i)
    {
        const s = this.data.stages[i];
        const wasOpen = i + 1 < this.data.stages.length && this.unlocked(i + 1);
        ++s.fails;
        s.played = true;
        this.write();
        return i + 1 < this.data.stages.length && !wasOpen && this.unlocked(i + 1);
    },

    /** Stage i was started */
    recordPlay(i)
    {
        if (this.data.stages[i].played) return;
        this.data.stages[i].played = true;
        this.write();
    },

    /** Add a run's stats to the totals */
    recordStats(stats)
    {
        const t = this.data.stats;
        for (const key in t)
            t[key] += stats[key] || 0;
    },

    totalBest() { return this.data.stages.reduce((sum, s)=> sum + s.best, 0); },
    totalCarrots() { return this.data.stages.reduce((sum, s)=> sum + s.carrots, 0); },

    /** Forget everything but the options */
    reset()
    {
        const options = this.data.options;
        this.data = JSON.parse(JSON.stringify(DEFAULT_SAVE));
        this.data.options = options;
        this.write();
    },
};

const SAVE_MASTER_VOLUME = .3; // the engine's soundVolume default, restored when unmuting
