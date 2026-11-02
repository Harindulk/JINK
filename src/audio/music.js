/*
    Music: loops from Chiptune Adventures by Juhani Junkala and one-shot NES jingles by Kenney (both CC0, CREDITS.md)
    - Each file loads the first time it is asked for, so startup never waits on megabytes of audio
    - musicPlay(id) fades the current loop out and the new one in; asking for the loop already playing does nothing,
      so a retry keeps the music going; musicPlay() stops it
    - musicJingle(id) stops the loop and plays a jingle once
    - The engine holds a play made before the first input and starts it once audio runs (the title's first key)
    - Nothing plays in headless runs
*/

'use strict';

const MUSIC_FILES = {
    title: 'assets/music/title-stage-select.ogg',
    stage1: 'assets/music/stage1.ogg',
    stage2: 'assets/music/stage2.ogg',
    chase: 'assets/music/chase-boss-fight.ogg',
};
// picked by measured pitch: NES12 climbs for the clear, NES13 ends low for the game over
const JINGLE_FILES = {
    clear: 'assets/jingles/jingles_NES12.ogg',
    over: 'assets/jingles/jingles_NES13.ogg',
};
// each stage song (STAGES[i].song) to a loop; the night stage, every predator at once, gets the boss fight
const MUSIC_FOR_SONG = {spring: 'stage1', summer: 'stage2', autumn: 'stage2', winter: 'stage1', night: 'chase'};

let musicVolume = .7; // the music option (0-1)
const music = {sounds: {}, wanted: undefined, instance: undefined, playing: undefined, ducked: false};

// a loop or jingle Sound by file, made once; onload starts the wanted loop when it was asked for before it loaded
function musicSound(file)
{
    return music.sounds[file] ||= new Sound(file, 0, 0, 0, ()=> music.wanted === file && musicStart(file));
}

function musicStart(file)
{
    const sound = musicSound(file);
    if (!sound.isLoaded() || music.playing === file) return;
    // fade in once audio runs; a play held for the first input starts at full volume
    const fade = audioIsRunning(), volume = music.ducked ? musicVolume * .4 : musicVolume;
    music.instance = sound.playMusic(fade ? 0 : volume);
    fade && music.instance && music.instance.setVolume(volume, .4);
    music.playing = file;
}

/** Fade to a loop by id (MUSIC_FILES), or stop the music with no id */
function musicPlay(id)
{
    if (headlessMode) return;
    const file = id && MUSIC_FILES[id];
    if (file && music.wanted === file) return;
    music.wanted = file;
    music.instance && music.instance.stop(.4);
    music.instance = music.playing = undefined;
    file && musicStart(file);
}

/** Change the music volume (the option), the loop playing now too */
function musicSetVolume(volume)
{
    musicVolume = volume;
    music.instance && music.instance.setVolume(music.ducked ? volume * .4 : volume, .1);
}

/** Duck the loop while paused (and bring it back) */
function musicDuck(on)
{
    music.ducked = on;
    music.instance && music.instance.setVolume(on ? musicVolume * .4 : musicVolume, .15);
}

/** The loop for a stage */
function musicForStage(stage)
{
    return MUSIC_FOR_SONG[stage && stage.song] || 'stage1';
}

/** Stop the loop and play a jingle once by id (JINGLE_FILES) */
function musicJingle(id)
{
    if (headlessMode) return;
    musicPlay();
    const sound = musicSound(JINGLE_FILES[id]);
    sound.isLoaded() && sound.play(undefined, musicVolume);
}

/** Load the jingles ahead of time, so the first clear is not silent */
function musicPreload()
{
    if (headlessMode) return;
    for (const id in JINGLE_FILES)
        musicSound(JINGLE_FILES[id]);
}
