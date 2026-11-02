/*
    Medals, leaderboards and cloud save (design 10.7)
    - 8 achievements as WavedashMedals: on Wavedash an unlock is its achievement and Wavedash shows its own toast;
      anywhere else (itch, local) our pixel popup (JinkMedal) shows and the unlock is kept in localStorage
      (medalsInit, its own save name)
    - Leaderboards on Wavedash: STAGE_1..STAGE_6, TOTAL (the sum of the stage bests) and ENDLESS; a run with Assist on
      is never posted (design 5.6)
    - Cloud save on Wavedash, slot 1: loaded at boot and merged (the best of each stage, any unlock), saved after a
      clear; a load that failed is never saved over
    - The WavedashPlugin is made last in gameInit (platformInit): it calls Wavedash.init, which lifts Wavedash's
      loading screen; off Wavedash every call does nothing
    - Nothing unlocks or posts from the title's attract demo, headless tests or the render test's frame
    - Newgrounds: the medal and scoreboard ids come from its API Tools page (design OPEN-10), so the Newgrounds post
      is the plain game for now
*/

'use strict';

// [id, Wavedash achievement identifier, name, description, icon]
const MEDAL_DEFS = [
    [0, 'ACH_01_FIRST_JINK', 'First Jink', 'Jink off a danger line', '🐇'],
    [1, 'ACH_02_PERFECT', "Hare's Breadth", 'Jink at the last instant for a PERFECT', '✨'],
    [2, 'ACH_03_ZIGZAG5', 'Zig Zag Zig Zag Zig', 'Five jinks in one chain, each turning the other way', '⚡'],
    [3, 'ACH_04_BONK', 'Bonk!', 'Make two predators run into each other', '💫'],
    [4, 'ACH_05_BOWLED', 'Bowled Over', 'Let the boar flatten a fox', '🐗'],
    [5, 'ACH_06_FULL_HOUSE', 'Full House', 'Bank six leverets in one pass', '🏠'],
    [6, 'ACH_07_UNTOUCHABLE', 'Untouchable', 'Clear a stage without being caught', '🛡️'],
    [7, 'ACH_08_HOME', 'All Home', 'Finish the Moonlit Meadow', '🌙'],
];
const MEDAL = {};
const MEDAL_SAVE_NAME = 'jink_medals_v1';

/** The medal popup as a pixel card over the HUD band, in play only; the engine's own is a 480x80 grey box of system-font text and
 *  an emoji, a blur once the 480x270 canvas is scaled up */
class JinkMedal extends WavedashMedal
{
    render(hidePercent=0)
    {
        if (!pixelFont.atlas || getScene() !== PlayScene) return; // a card never covers another screen's heading
        const title = ('MEDAL - ' + this.name).toUpperCase(), text = this.description.toUpperCase();
        const w = max(pixelFontWidth(title), pixelFontWidth(text)) + 38, h = 34;
        const x = round(240 - w / 2), y = round(-(h + 2) * hidePercent);
        hudRect(x, y, w, h, PAL.k);
        hudRect(x + 1, y, w - 2, h - 1, PAL.p);
        hudRect(x + 1, y + h - 3, w - 2, 2, PAL.u);
        hudSprite('star', 'star', x + 8, y + 9, 2);
        hudText(title, x + 30, y + 7, {align: 'left', color: PALC.u});
        hudText(text, x + 30, y + 18, {align: 'left', color: PALC.c});
    }
}

/** Make the medals and restore their unlocks, in gameInit after the first setScene (so the popup draws over the
 *  scene's HUD) and before platformInit */
function medalsSetup()
{
    for (const [id, achievement, name, description, icon] of MEDAL_DEFS)
        MEDAL[achievement] = new JinkMedal(id, achievement, name, description, icon);
    setMedalDisplayTime(3.5); // it covers the HUD band, 5 s is long mid-stage
    headlessMode || window.JINK_TEST || medalsInit(MEDAL_SAVE_NAME);
}

/** Is this real play, where medals and scores count? (not the demo, a test, or the render test's frame) */
function medalsLive() { return !headlessMode && !window.JINK_TEST && getScene() === PlayScene && !PlayScene.isDemo; }

/** Unlock an achievement by its identifier */
function medalUnlock(achievement)
{
    const medal = MEDAL[achievement];
    medal && !medal.unlocked && medalsLive() && medal.unlock();
}

/** The Wavedash plugin, last in gameInit; then the cloud save sync starts */
function platformInit()
{
    if (headlessMode || window.JINK_TEST) return;
    const boards = {};
    STAGES.forEach((s, i)=> boards['STAGE_' + (i + 1)] = {});
    boards.TOTAL = {};
    boards.ENDLESS = {};
    new WavedashPlugin(boards);
    platformCloudLoad();
}

const platformOn = ()=> typeof wavedash !== 'undefined' && wavedash && wavedash.isActive();

/** Wavedash: merge the cloud save into the local one (the best of each stage, any unlock) */
async function platformCloudLoad()
{
    if (!platformOn()) return;
    const cloud = await wavedash.cloudLoad(1);
    if (cloud === undefined) return void (platformCloudBlocked = true); // never save over a failed load
    if (!cloud || !cloud.version) return;
    const s = Save.data;
    (cloud.stages || []).forEach((c, i)=>
    {
        const l = s.stages[i];
        if (!l || !c) return;
        l.best = max(l.best, c.best || 0);
        l.carrots = max(l.carrots, c.carrots || 0);
        l.cleared ||= !!c.cleared;
        l.played ||= !!c.played;
        l.fails = max(l.fails, c.fails || 0);
    });
    s.endlessUnlocked ||= !!cloud.endlessUnlocked;
    s.endlessBest = max(s.endlessBest, cloud.endlessBest || 0);
    Save.write();
}
let platformCloudBlocked = false;

/** Wavedash: keep the save in the cloud (after a clear or an Endless run) */
function platformCloudSave()
{
    platformOn() && !platformCloudBlocked && wavedash.cloudSave(1, Save.data);
}

/** Post a cleared stage's score and the new total (never with Assist) */
function platformPostStage(stageIndex, score)
{
    if (!medalsLive() || Director.assist || !platformOn()) return;
    wavedash.postScore('STAGE_' + (stageIndex + 1), score | 0);
    wavedash.postScore('TOTAL', Save.totalBest() | 0);
    platformCloudSave();
}

/** Post an Endless run's score (never with Assist) */
function platformPostEndless(score)
{
    if (!medalsLive() || Director.assist || !platformOn()) return;
    wavedash.postScore('ENDLESS', score | 0);
    platformCloudSave();
}
