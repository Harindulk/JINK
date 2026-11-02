/*
    JINK! main: engine settings, engineInit and the frame hooks (design 10.4, Appendix A)
    - gameUpdate reads the input; gameUpdatePost runs Juice (time scale arbiter, shake), the delayed sounds and the
      scene's updatePost, which keep running while paused or frozen at time scale 0 (pause, tutorial, hit-stop)
    - Debug build only: Backquote toggles the debug overlay (Esc is the game's pause), number keys 1-6 jump to a stage
*/

'use strict';

// canvas settings go before engineInit
setCanvasFixedSize(vec2(480, 270));
setCanvasPixelated(true);
setTilesPixelated(true);
glSetAntialias(false); // MSAA blends the edges of circles and lines, smeared by the pixelated upscale

function gameInit()
{
    setCameraScale(TUNE.cameraScale);
    setCameraPos(vec2(...TUNE.cameraPos));
    setDebugWatermark(false);
    if (debug) setDebugKey('Backquote');
    Save.load();
    buildSprites();
    ambienceInit();
    engineAddLoad(pixelFontLoad()); // startup waits for the font
    sfxInit();
    musicPreload();
    setScene(TitleScene);
    window.focus(); // an embedded frame (itch) takes the keys without a first click
    medalsSetup(); // after the first setScene: the medal popup draws over the scene's HUD
    // over every scene: a plugin made after the first setScene draws after the scene's renderPost (the toast)
    engineAddPlugin(undefined, ()=> hudOverlays());
    platformInit(); // last: the Wavedash plugin calls Wavedash.init, which lifts its loading screen
}

function gameUpdate()
{
    Input.update();
}

function gameUpdatePost()
{
    // a frozen tick skips gameUpdate, the input is read here then
    Input.update();
    Input.tickDone = false;
    // the on-screen d-pad (Options) steps aside on the results and game over, so taps reach their buttons
    const s = getScene();
    setTouchGamepadEnable(hudTouchPadOn() && !(s === PlayScene && ['results', 'gameover'].includes(s.state)));
    Juice.update();
    sfxUpdate();
    Input.mute && gameMute();

    if (debug && !debugOverlay)
        for (let n = 1; n <= STAGES.length; ++n)
            if (keyWasPressed('Digit' + n))
            {
                PlayScene.endless = false;
                PlayScene.stageIndex = n - 1;
                setScene(PlayScene);
                break;
            }

    getScene()?.updatePost?.();
}

function gameRender() {}

function gameRenderPost() {}

// the CC0 art sheets load as textures 0-4 before gameInit (sprites.js SHEET_FILES)
engineInit(gameInit, gameUpdate, gameUpdatePost, gameRender, gameRenderPost, SHEET_FILES);
