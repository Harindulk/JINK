/*
    Dev only: screenshots and the cover for the itch page, saved by tools/serve.py into docs/itch/;
    the number prefix is the order the screenshots go on the itch page (the jink first)
    Load on the game page from the console:
        window.JINK_TEST = true; await import('/tools/shots.js?' + Date.now()); await shotsAll();
*/

const step = (n)=> { for (let i = 0; i < n; ++i) engineStep(1); };

// the game's frame (WebGL and Canvas2D together) scaled up with hard pixels
function frameCanvas(scale=2)
{
    combineCanvases();
    const c = document.createElement('canvas');
    c.width = mainCanvas.width * scale, c.height = mainCanvas.height * scale;
    const x = c.getContext('2d');
    x.imageSmoothingEnabled = false;
    x.drawImage(mainCanvas, 0, 0, c.width, c.height);
    return c;
}

async function save(canvas, name)
{
    const blob = await new Promise((done)=> canvas.toBlob(done, 'image/png'));
    const r = await fetch('/__shot?name=' + name, {method: 'POST', body: blob});
    return name + ': ' + (await r.text());
}

// a stage set up as in the tests: the hare and one predator on a lane, the clock past the first attack
function duel(stage, hare, pred, predIndex=0)
{
    PlayScene.endless = false;
    PlayScene.stageIndex = stage;
    setScene(PlayScene);
    step(60);
    Input.inject(0); step(1); Input.inject(-1);
    const s = PlayScene;
    s.stageTime = 8;
    Director.nextAllowed = 0;
    s.predators.forEach((p, i)=> { if (i !== predIndex) { p.enterTime = ()=> 1e9; p.entered = false; p.setState('enter'); } });
    const h = s.hare;
    h.mover.place(vec2(hare[0], hare[1]), hare[2]); h.pos.setFrom(h.mover.pos);
    h.state = 'idle'; h.invulnUntil = h.graceUntil = 0; h.wasOnBurrow = false; h.trail.restart(h.pos);
    const p = s.predators[predIndex];
    delete p.enterTime; p.entered = true; p.attack = undefined; p.cooldownUntil = 0;
    p.mover.place(vec2(pred[0], pred[1]), pred[2]); p.pos.setFrom(p.mover.pos); p.setState('stalk');
    return {s, h, p};
}

export async function shotsAll()
{
    setEngineManualStep(true);
    const out = [];
    // the shots show play, not the first-telegraph tutorial freezes: mark them seen for this run, restored at the end
    const keepTutorial = {...Save.data.tutorial};
    Object.keys(Save.data.tutorial).forEach((k)=> Save.data.tutorial[k] = true);

    // the title with its live demo
    setScene(TitleScene);
    step(60 * 9);
    out.push(await save(frameCanvas(), '6-title'));

    // a jink: the fox lunges along the row, the hare turns off it, JINK! ZIG!
    let {s, h, p} = duel(0, [13, 7, 1], [6, 7, 1]);
    for (let i = 0; i < 40 && !Director.attacks.length; ++i) step(1);
    step(20);
    Input.inject(0, true); step(14); Input.inject(-1);
    out.push(await save(frameCanvas(), '1-jink'));

    // the boar's thick line in the autumn wood
    ({s, h, p} = duel(3, [15, 13, 3], [3, 13, 1], 1)); // stage 4's predators: Rusty, then the boar
    for (let i = 0; i < 40 && !Director.attacks.length; ++i) step(1);
    step(30);
    out.push(await save(frameCanvas(), '3-boar'));

    // the moonlit meadow
    PlayScene.stageIndex = 5;
    setScene(PlayScene);
    step(60); Input.inject(3, true); step(90); Input.inject(-1); step(20);
    out.push(await save(frameCanvas(), '2-night'));

    // real progress for the results and the stage select: a fresh save, then the test bot (tests/bot.js) plays
    // stages 1-3 for real (JINK_TEST keeps it out of localStorage); the best stage 2 clear is the results shot
    await new Promise((ok)=> { const e = document.createElement('script'); e.src = '/tests/bot.js?' + Date.now();
        e.onload = ok; document.body.append(e); });
    const keep = {stages: JSON.stringify(Save.data.stages), unlockAll: Save.data.unlockAll};
    Save.data.unlockAll = false;
    Save.data.stages.forEach((st)=> Object.assign(st, {best: 0, carrots: 0, cleared: false, fails: 0, played: false}));
    testSmart.play(0);
    let best;
    for (let tries = 0; tries < 6 && !(best && best.jinks >= 2 && best.banked.startsWith('4/')); ++tries)
    {
        const r = testSmart.play(1);
        if (r.state !== 'results') continue;
        best = r;
        step(60 * 6);
        out.push(await save(frameCanvas(), '4-results') + ' ' + JSON.stringify(r));
    }
    testSmart.play(2);
    StageSelectScene.focus = 3;
    setScene(StageSelectScene);
    step(40);
    out.push(await save(frameCanvas(), '5-stages'));
    Save.data.unlockAll = keep.unlockAll;
    JSON.parse(keep.stages).forEach((st, i)=> Object.assign(Save.data.stages[i], st));

    // the cover, 630x500: the logo over a jink moment
    ({s, h, p} = duel(0, [13, 7, 1], [6, 7, 1]));
    for (let i = 0; i < 40 && !Director.attacks.length; ++i) step(1);
    step(20); Input.inject(0, true); step(14); Input.inject(-1);
    const frame = frameCanvas(1);
    const cover = document.createElement('canvas');
    cover.width = 630, cover.height = 500;
    const x = cover.getContext('2d');
    x.imageSmoothingEnabled = false;
    x.fillStyle = PAL.p; x.fillRect(0, 0, 630, 500);
    // the field scaled by a whole number where it can: 1.3125 does not divide, so crop to 315 x 230 at 2x
    x.drawImage(frame, 82, 30, 315, 230, 0, 40, 630, 460);
    const sheet = SPR.logo.tile.textureInfo.image, t = SPR.logo.tile;
    ['J', 'I', 'N', 'K', '!'].forEach((ch, i)=>
    {
        const f = t.frame(sprFrame('logo', ch));
        x.drawImage(sheet, f.pos.x, f.pos.y, 16, 16, 45 + i * 110, 14, 96, 96);
    });
    pixelFontDraw(x, 'A ZIGZAG HARE ARCADE', 315 - pixelFontWidth('A ZIGZAG HARE ARCADE', 3) / 2 + 3, 123, 3, PALC.k);
    pixelFontDraw(x, 'A ZIGZAG HARE ARCADE', 315 - pixelFontWidth('A ZIGZAG HARE ARCADE', 3) / 2, 120, 3, PALC.u);
    out.push(await save(cover, 'cover'));

    // the Wavedash cover, 1152x648: 16:9 and the title as its only text (their rule), so the fox's line before the jink
    ({s, h, p} = duel(0, [13, 7, 1], [6, 7, 1]));
    for (let i = 0; i < 40 && !Director.attacks.length; ++i) step(1);
    step(20);
    const field = frameCanvas(1);
    const wd = document.createElement('canvas');
    wd.width = 1152, wd.height = 648;
    const w = wd.getContext('2d');
    w.imageSmoothingEnabled = false;
    // 384 x 216 of the field below the HUD bar, at 3x
    w.drawImage(field, 48, 36, 384, 216, 0, 0, 1152, 648);
    ['J', 'I', 'N', 'K', '!'].forEach((ch, i)=>
    {
        const f = t.frame(sprFrame('logo', ch));
        w.drawImage(sheet, f.pos.x, f.pos.y, 16, 16, 174 + i * 165, 24, 144, 144);
    });
    out.push(await save(wd, 'wavedash-cover'));

    setScene(TitleScene);
    setEngineManualStep(false);
    Object.assign(Save.data.tutorial, keepTutorial);
    return out;
}

window.shotsAll = shotsAll;
