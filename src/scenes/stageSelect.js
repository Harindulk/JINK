/*
    StageSelectScene (design 6): the meadow map
    - Six stage nodes on a zigzag dirt path; the hare hops between them with left and right (or up and down)
    - The selected stage's own meadow shows behind, dimmed
    - The panel: the stage's name and season, the predators it has, the best score, 3 carrots, NEW! for a stage
      never played, a padlock and how to open it for a locked one
    - Enter, Space or A plays an open stage; Esc, Backspace or B goes back to the title; a click or tap on a node
      selects it, a second one plays it
*/

'use strict';

const StageSelectScene =
{
    index: undefined,
    focus: undefined, // the stage to open on once (the results' next stage), else the one PLAY would continue at

    enter()
    {
        tweenStopAll();
        Juice.reset();
        Input.reset();
        setPaused(false);
        ambienceOff();
        musicPlay('title');
        setCameraScale(TUNE.cameraScale);
        setCameraPos(vec2(...TUNE.cameraPos));
        this.index = clamp(this.focus ?? Save.continueStage(), 0, STAGES.length - 1);
        this.focus = undefined;
        this.time = 0;
        this.hopStart = -1e9;
        this.ground = undefined;
        this.showGround();
    },

    // the selected stage's meadow behind the map
    showGround()
    {
        this.ground && this.ground.destroy();
        const stage = STAGES[this.index];
        this.ground = buildGround(stage, new Field(stage.map));
    },

    nodePos(i) { return vec2(48 + i * 77, i % 2 ? 220 : 180); },

    select(i)
    {
        i = clamp(i, 0, STAGES.length - 1);
        if (i === this.index) return;
        this.index = i;
        this.hopStart = timeReal;
        sfxPlay('menuMove');
        this.showGround();
    },

    play()
    {
        if (!Save.unlocked(this.index))
        {
            sfxPlay('menuBack');
            Juice.shake(.2);
            return;
        }
        sfxPlay('menuSelect');
        PlayScene.endless = false;
        PlayScene.stageIndex = this.index;
        setScene(PlayScene);
    },

    update()
    {
        this.time += timeDelta;
    },

    updatePost()
    {
        if (this.time < .15) return;
        const p = Input.press;
        if (p === 1 || p === 0) this.select(this.index + 1);
        else if (p === 3 || p === 2) this.select(this.index - 1);
        if (Input.tap && hudPauseButtonShown() && this.backButtonHit(Input.tapPos))
        {
            sfxPlay('menuBack');
            setScene(TitleScene);
            return;
        }
        if (Input.tap)
            for (let i = 0; i < STAGES.length; ++i)
                if (Input.tapPos.distance(this.nodePos(i)) < 16)
                    return i === this.index ? this.play() : this.select(i);
        if (Input.confirm)
            this.play();
        else if (Input.back)
        {
            sfxPlay('menuBack');
            setScene(TitleScene);
        }
    },

    render() {},

    renderPost()
    {
        hudRect(0, 0, 480, 270, PALC.p.withAlpha(.6).toString());
        hudText('STAGES', 240, 10, {scale: 3, color: PALC.u});

        // the zigzag dirt path, then the nodes
        for (let i = 0; i + 1 < STAGES.length; ++i)
        {
            const a = this.nodePos(i), b = this.nodePos(i + 1);
            hudLine(a.x, a.y + 1, b.x, b.y + 1, 7, PAL.k);
            hudLine(a.x, a.y, b.x, b.y, 5, '#eaa56c');
        }
        for (let i = 0; i < STAGES.length; ++i)
        {
            const c = this.nodePos(i), s = Save.data.stages[i], open = Save.unlocked(i), on = i === this.index;
            const ring = on ? PAL.u : s.cleared ? PAL.l : PAL.k;
            hudCircle(c.x, c.y, on ? 15 : 13, open ? '#fdd6b4' : '#8b9bb4', ring, on ? 3 : 2);
            if (open)
                hudText(String(i + 1), c.x + 1, c.y - 6, {scale: 2, color: PALC.k, shadow: false});
            else
                hudSprite('ui', 'lock', c.x - 8, c.y - 8);
            // the carrots won under the node
            for (let k = 0; k < 3 && s.cleared; ++k)
                hudSprite('carrot', k < s.carrots ? 'full' : 'empty', c.x - 24 + k * 16, c.y + 14);
        }

        // the hare hops onto the selected node
        const h = this.nodePos(this.index);
        const hop = clamp((timeReal - this.hopStart) / .25);
        const arc = round(Math.sin(hop * PI) * 10) + ((timeReal * 2 | 0) % 2);
        hudSprite('hare_side', 'idle', h.x - 16, h.y - 44 - arc, 2);

        this.renderPanel();
        if (hudPauseButtonShown())
        {
            // a BACK button for touch and mouse players (the keys use Esc)
            hudRect(6, 8, 44, 16, PAL.k);
            hudRect(7, 9, 42, 14, PAL.P);
            hudText('< BACK', 28, 12, {color: PALC.c});
        }
        hudRect(0, 252, 480, 15, PALC.k.withAlpha(.75).toString()); // a backing over the bottom fence
        hudText(isTouchDevice ? 'TAP A STAGE - TAP AGAIN TO PLAY' : 'LEFT/RIGHT CHOOSE - ENTER PLAY - ESC BACK',
            240, 256, {color: PALC.a});
    },

    // the selected stage's details
    backButtonHit(p) { return p.x >= 6 && p.x < 50 && p.y >= 8 && p.y < 24; },

    renderPanel()
    {
        const i = this.index, stage = STAGES[i], s = Save.data.stages[i], open = Save.unlocked(i);
        hudRect(40, 36, 400, 96, PALC.p.withAlpha(.9).toString());
        hudRect(40, 36, 400, 2, PAL.u);
        hudText((i + 1) + ' - ' + stage.name, 240, 44, {scale: 2, color: open ? PALC.c : PALC.a});
        hudText(stage.season.toUpperCase() + (stage.season === 'night' ? '' : ' MEADOW'), 240, 64, {color: PALC.t});

        // the predators, each with its name
        const who = [];
        stage.foxes.forEach((k)=> who.push(['fox_down', 'walk1', k === 'G' ? 'GINGER' : 'RUSTY']));
        stage.hawk && who.push([stage.owl ? 'owl_ground' : 'hawk_ground', 'perched', stage.owl ? 'OWL' : 'HAWK']);
        stage.owl && !stage.hawk && who.push(['owl_ground', 'perched', 'OWL']);
        stage.boar && who.push(['boar_side', 'walk1', 'BOAR']);
        const step = 64, x0 = 240 - (who.length - 1) * step / 2;
        who.forEach(([name, frame, label], k)=>
        {
            hudSprite(name, frame, x0 + k * step - 8, 76);
            hudText(label, x0 + k * step, 96, {color: PALC.a});
        });

        if (!open)
            hudText('CLEAR STAGE ' + i + ' TO OPEN', 240, 112, {color: PALC.r});
        else if (!s.played)
            (timeReal * 3 | 0) % 2 || hudText('NEW!', 240, 112, {scale: 1, color: PALC.u});
        else
            hudText('BEST ' + String(s.best).padStart(6, '0'), 240, 112, {color: PALC.u});
    },
};
