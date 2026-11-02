/*
    TitleScene (design 6): the stage 1 meadow behind the logo and the main menu
    - PLAY continues at the first unlocked stage not yet cleared (stage 1 on a new save); STAGES opens the stage
      select; OPTIONS and CREDITS open over the title
    - The first key, click, tap or button also starts the audio (the engine resumes it on that input)
    - The logo uses the Tiny Ski bitmap letters (CC0); the footer shows the total best and the carrots
    - Behind it all the live attract demo: stage 1 played by the BotController (src/game/bot.js) at a quarter volume
*/

'use strict';

const TitleScene =
{
    enter()
    {
        tweenStopAll();
        Juice.reset();
        Input.reset();
        setPaused(false);
        ambienceOff();
        setCameraScale(TUNE.cameraScale);
        setCameraPos(vec2(...TUNE.cameraPos));
        this.startDemo();
        this.time = 0;
        this.panel = undefined; // 'options' or 'credits' over the menu
        // Endless opens with the last stage cleared, also when the ending was skipped (Esc on the results)
        const endless = ()=> Save.data.endlessUnlocked || Save.data.unlockAll ||
            !!(Save.data.stages[STAGES.length - 1] || {}).cleared;
        this.menu = new Menu([
            {label: 'PLAY', action: ()=> this.play(Save.continueStage())},
            {label: 'STAGES', action: ()=> setScene(StageSelectScene)},
            {label: ()=> endless() ? 'ENDLESS' : 'ENDLESS (LOCKED)',
                disabled: ()=> !endless(),
                action: ()=> this.play(ENDLESS_STAGE_INDEX, true)},
            {label: 'OPTIONS', action: ()=> this.openOptions()},
            {label: 'CREDITS', action: ()=> this.panel = 'credits'},
        ], {y: 124, width: 150});
    },

    /** The attract demo: stage 1 played by the bot behind the menu, quietly; a new run when one ends */
    startDemo()
    {
        engineObjectsDestroy();
        const demo = this.demo = Object.create(PlayScene);
        demo.isDemo = true;
        demo.endless = false;
        demo.demoOver = false;
        demo.stageIndex = 0;
        demo.enter();
        demo.bot = new BotController(demo);
        Input.pointerRef = undefined; // the mouse steers the menu, not the demo hare
        sfxQuiet = true;
    },

    leave()
    {
        sfxQuiet = false;
        Director.reset(undefined);
    },

    play(stageIndex, endless=false)
    {
        PlayScene.endless = endless;
        PlayScene.stageIndex = stageIndex;
        setScene(PlayScene);
    },

    openOptions()
    {
        this.panel = 'options';
        this.options = makeOptionsMenu(()=> this.panel = undefined, 70);
    },

    update()
    {
        this.time += timeDelta;
        musicPlay('title'); // here, not in enter: in enter it runs inside gameInit and the boot waits for the loop
        this.demo.update();
        this.demo.demoOver && this.startDemo();
    },

    updatePost()
    {
        this.demo.updatePost();
        if (this.time < .2) return;
        if (this.panel === 'options')
            return this.options.update();
        if (this.panel === 'credits')
        {
            if (Input.back || Input.confirm || Input.tap)
            {
                sfxPlay('menuBack');
                this.panel = undefined;
            }
            return;
        }
        this.menu.update();
    },

    render() {},

    renderPost()
    {
        hudRect(0, 0, 480, 270, PALC.p.withAlpha(.55).toString());
        if (this.panel === 'credits') return drawCredits();
        if (this.panel === 'options') return this.options.render();

        // the logo in the Tiny Ski letters at 4x, each letter hopping in turn
        const letters = ['J', 'I', 'N', 'K', '!'], size = 64, gap = 2;
        const left = 240 - (letters.length * size + (letters.length - 1) * gap) / 2;
        letters.forEach((ch, i)=>
        {
            const hop = (this.time * 3 | 0) % letters.length === i ? 4 : 0;
            hudSprite('logo', ch, left + i * (size + gap), 22 - hop, 4);
        });
        hudText('A ZIGZAG HARE ARCADE', 240, 96, {scale: 2, color: PALC.u});

        // the hare and the fox face off either side of the menu
        const bob = (this.time * 4 | 0) % 2;
        hudSprite('hare_side', 'idle', 74, 134 - bob, 3);
        hudSprite('fox_down', 'walk1', 358, 134 - (1 - bob), 3);
        this.menu.render();

        const s = Save.data;
        if (s.stages.some((st)=> st.best))
        {
            hudText('BEST ' + String(Save.totalBest()).padStart(6, '0'), 196, 222, {color: PALC.u});
            hudSprite('carrot', 'full', 252, 216, 1);
            hudText(Save.totalCarrots() + '/' + STAGES.length * 3, 270, 222, {align: 'left', color: PALC.c});
        }
        hudRect(0, 234, 480, 33, PALC.k.withAlpha(.7).toString()); // a backing over the demo's bottom fence
        hudText(isTouchDevice ? 'SWIPE TO TURN - TAP TO PICK' : 'ARROWS/WASD/PAD - M MUTE - P PAUSE', 240, 238,
            {color: PALC.i});
        hudText('LITTLEJS JAM 3 - ART KENNEY & CLINT BELLANGER - MUSIC JUHANI JUNKALA', 240, 254, {color: PALC.t});
    },
};
