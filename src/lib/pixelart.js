/*
    Pixel art in code
    - A sprite frame is a block of text, one row per line, one palette character per pixel
    - '.' is transparent, so rows keep their width; leading and trailing whitespace on each line is ignored
    - makeSprite packs the frames side by side onto a shared texture sheet and returns a TileInfo,
      step through frames with tileInfo.frame(n) or a SpriteAnimation
    - Call it in gameInit or later, the sheet needs the WebGL context engineInit makes
*/

'use strict';

const pixelArtSheets = [];
const pixelArtSheetSize = 1024;

// split a frame into rows of characters, dropping blank lines and indentation
function pixelArtParse(frame)
{
    return frame.split('\n').map(row => row.trim()).filter(row => row.length);
}

// pack a canvas of equal sized frames onto the first sheet with room; a headless sheet has no canvas, so the
// tile is only laid out (the headless tests still get every sprite's size and frames)
function pixelArtPack(canvas, frameSize)
{
    const imageSize = vec2(canvas.width, canvas.height);
    for (const sheet of pixelArtSheets)
    {
        const tileInfo = sheet.tryAdd(imageSize, frameSize);
        if (tileInfo)
        {
            headlessMode || sheet.drawImage(canvas, tileInfo);
            return tileInfo;
        }
    }
    const sheet = new TextureSheet(pixelArtSheetSize);
    pixelArtSheets.push(sheet);
    const tileInfo = sheet.tryAdd(imageSize, frameSize);
    ASSERT(!!tileInfo, 'sprite is too big for a pixel art sheet');
    headlessMode || sheet.drawImage(canvas, tileInfo);
    return tileInfo;
}

/** Make a sprite from text frames and a palette
 *  @param {string|Array<string>} frames - one frame, or a list of frames all the same size
 *  @param {Object<string, string|Color>} palette - character to css color string or Color
 *  @return {TileInfo} */
function makeSprite(frames, palette)
{
    if (!isArray(frames))
        frames = [frames];
    const grids = frames.map(pixelArtParse);
    const height = grids[0].length, width = grids[0][0].length;
    for (const rows of grids)
    {
        ASSERT(rows.length === height, 'every frame needs the same number of rows');
        for (const row of rows)
            ASSERT(row.length === width, 'every row needs the same width: ' + row);
    }

    const colors = {};
    for (const key in palette)
        colors[key] = palette[key] instanceof Color ? palette[key].toString() : palette[key];

    const canvas = document.createElement('canvas');
    canvas.width = width * grids.length;
    canvas.height = height;
    const context = canvas.getContext('2d');
    grids.forEach((rows, frame) => rows.forEach((row, y) =>
    {
        for (let x = 0; x < width; ++x)
        {
            const color = colors[row[x]];
            if (row[x] === '.' || !color)
            {
                ASSERT(row[x] === '.', 'no palette color for ' + row[x]);
                continue;
            }
            context.fillStyle = color;
            context.fillRect(frame * width + x, y, 1, 1);
        }
    }));
    return pixelArtPack(canvas, vec2(width, height));
}
