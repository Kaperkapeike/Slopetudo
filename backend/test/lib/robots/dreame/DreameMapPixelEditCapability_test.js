const assert = require("node:assert/strict");
const DreameAppMapLayer = require("../../../../lib/robots/dreame/DreameAppMapLayer");
const DreameFineLargeLayer = require("../../../../lib/robots/dreame/DreameFineLargeLayer");
const DreameMapPixelEditCapability = require("../../../../lib/robots/dreame/capabilities/DreameMapPixelEditCapability");
const DreameMapPngAdapter = require("../../../../lib/robots/dreame/DreameMapPngAdapter");
const DreameYxmapLayer = require("../../../../lib/robots/dreame/DreameYxmapLayer");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const {test} = require("node:test");

/**
 * Capability-level tests for the PNG segment-map layer edit path
 * (hash gate, preview dry-run, atomic write). Synthetic fixtures only.
 */

function setup(t, multiLayer = false) {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "dreame-png-edit-"));
    t.after(() => fs.rmSync(dir, {recursive: true, force: true}));

    const pngPath = path.join(dir, "segmented_map_with_obstacle_large.png");
    const width = 12, height = 10;
    const pixels = Buffer.alloc(width * height);
    for (let i = 0; i < pixels.length; i++) {
        pixels[i] = i % 9 === 0 ? 0x80 | (i % 7) : i % 7;
    }
    fs.writeFileSync(pngPath, DreameMapPngAdapter.encode({width: width, height: height, pixels: pixels}));

    const robot = {
        config: {
            get: (key) => key === "robot" ?
                {implementationSpecificConfig: {
                    mapSegmentPngPath: pngPath, mapPixelEditEnabled: true, mapPixelEditDataRoot: dir, mapPixelEditMultiLayer: multiLayer
                }} :
                undefined
        },
        state: {map: {metaData: {vendorMapId: "336"}}}
    };
    const capability = new DreameMapPixelEditCapability({robot: robot});

    return {capability: capability, pngPath: pngPath, width: width, height: height, pixels: pixels, dir: dir, robot: robot};
}

function setupMapFiles(t) {
    const {capability, pngPath, dir, robot} = setup(t, true);
    const png = fs.readFileSync(pngPath);
    const {cellX, cellY} = DreameYxmapLayer.pixelToCell(1, 1, -950, -9450);
    const {blockIndex} = DreameYxmapLayer.cellToBlock(cellX, cellY);
    const segmentLayer = DreameYxmapLayer.serialize({
        res: 0, flag: 0, dims: [cellX + 1, cellX, cellY + 1, cellY],
        blocks: [{index: blockIndex, data: Buffer.alloc(1024, 3)}]
    });
    const files = new Map([
        [pngPath, png],
        [path.join(dir, "DivideMap/336/segmented_map_large.png"), png],
        [path.join(dir, "DivideMap/336/dec_map_large.png"), png],
        [path.join(dir, "DivideMap/336/last_seg_map_large.png"), png],
        [path.join(dir, "map/336/app_map.bin"), DreameAppMapLayer.serialize({
            originX: 0, originY: 0, width: 14, height: 12, payload: Buffer.alloc(14 * 12, 255)
        })],
        [path.join(dir, "map/336/fine_large.bin"), DreameFineLargeLayer.serialize({
            unk6: 0, resMm: 25, totalW: 8192, totalH: 8192, cellBytes: 5,
            xmin: 4060, xmax: 4063, ymin: 3720, ymax: 3723, flag: 1
        }, Buffer.alloc(4 * 4 * 5, 1))],
        [path.join(dir, "ri/336.dat2"), Buffer.from(JSON.stringify({history_decomposed_map: segmentLayer.toString("base64")}))]
    ]);
    for (const [file, contents] of files) {
        fs.mkdirSync(path.dirname(file), {recursive: true});
        fs.writeFileSync(file, contents);
    }
    return {capability: capability, files: files, pngPath: pngPath, robot: robot};
}

test("getPngLayer returns metadata, hash and image", async t => {
    const {capability, pngPath, width, height} = setup(t);
    const layer = await capability.getPngLayer();

    assert.equal(layer.filePath, pngPath);
    assert.equal(layer.width, width);
    assert.equal(layer.height, height);
    assert.match(layer.sha256, /^[0-9a-f]{64}$/);
    const decoded = DreameMapPngAdapter.decode(Buffer.from(layer.imageBase64, "base64"));
    assert.equal(decoded.width, width);
    assert.equal(decoded.height, height);
});

test("previewPngEdits is a dry-run and returns the edited image", async t => {
    const {capability, pngPath} = setup(t);
    const before = fs.readFileSync(pngPath);
    const layer = await capability.getPngLayer();

    const preview = await capability.previewPngEdits({
        baseSha256: layer.sha256,
        edits: [{x: 2, y: 3, value: 0}, {x: 99, y: 0, value: 1}]
    });

    assert.equal(preview.applied, 1);
    assert.equal(preview.rejected.length, 1);
    assert.equal(preview.rejected[0].reason, "out_of_bounds");
    // file untouched
    assert.deepEqual(fs.readFileSync(pngPath), before);
    // preview image contains the edit
    const decoded = DreameMapPngAdapter.decode(Buffer.from(preview.imageBase64, "base64"));
    assert.equal(decoded.pixels[3 * 12 + 2], 0);
});

test("applyPngEdits writes atomically and returns the new hash", async t => {
    const {capability, pngPath, pixels} = setup(t);
    const layer = await capability.getPngLayer();

    const result = await capability.applyPngEdits({
        baseSha256: layer.sha256,
        edits: [{x: 1, y: 1, value: 0x85}, {x: 4, y: 4, value: 0}]
    });

    assert.equal(result.applied, 2);
    assert.equal(result.rejected.length, 0);
    assert.match(result.sha256, /^[0-9a-f]{64}$/);
    assert.notEqual(result.sha256, layer.sha256);

    const written = fs.readFileSync(pngPath);
    assert.equal(DreameMapPngAdapter.sha256(written), result.sha256);
    const decoded = DreameMapPngAdapter.decode(written);
    assert.equal(decoded.pixels[1 * 12 + 1], 0x85);
    assert.equal(decoded.pixels[4 * 12 + 4], 0);
    // outside pixels preserved
    for (let i = 0; i < decoded.pixels.length; i++) {
        if (i !== 1 * 12 + 1 && i !== 4 * 12 + 4) {
            assert.equal(decoded.pixels[i], pixels[i], "pixel " + i + " changed unexpectedly");
        }
    }
    // no temp file left behind
    assert.equal(fs.existsSync(pngPath + ".valetudo-tmp"), false);
});

test("applyPngEdits rejects a stale baseSha256 with a conflict error and does not write", async t => {
    const {capability, pngPath} = setup(t);
    const before = fs.readFileSync(pngPath);
    const layer = await capability.getPngLayer();

    // simulate a concurrent modification
    fs.writeFileSync(pngPath, DreameMapPngAdapter.encode({
        width: 12, height: 10, pixels: Buffer.alloc(120, 3)
    }));
    const modified = fs.readFileSync(pngPath);

    await assert.rejects(
        capability.applyPngEdits({baseSha256: layer.sha256, edits: [{x: 0, y: 0, value: 1}]}),
        (err) => err.code === "PNG_LAYER_CONFLICT"
    );
    // the concurrently modified file is untouched
    assert.deepEqual(fs.readFileSync(pngPath), modified);
    assert.notDeepEqual(modified, before);
});

test("applyPngEdits rejects invalid payloads", async t => {
    const {capability} = setup(t);
    const layer = await capability.getPngLayer();

    await assert.rejects(capability.applyPngEdits({edits: []}), /baseSha256/);
    await assert.rejects(capability.applyPngEdits({baseSha256: layer.sha256}), /edits/);
    await assert.rejects(
        capability.applyPngEdits({baseSha256: layer.sha256, edits: [{x: 0, y: 0, value: 300}]}),
        /No valid edits/
    );
});

test("path resolution falls back to /data/DivideMap/<mapid> without config override", async t => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "dreame-png-path-"));
    t.after(() => fs.rmSync(dir, {recursive: true, force: true}));

    const robot = {
        config: {get: () => undefined},
        state: {map: {metaData: {vendorMapId: "336"}}}
    };
    const capability = new DreameMapPixelEditCapability({robot: robot});
    assert.equal(
        capability._resolvePngPath(),
        path.join("/data/DivideMap", "336", "segmented_map_with_obstacle_large.png")
    );
});

test("undo restores the saved version of all seven map layers after a capability restart", async t => {
    const {capability, files, robot} = setupMapFiles(t);
    const original = await capability.getPngLayer();
    assert.equal(original.canUndo, false);

    const saved = await capability.applyPngEdits({baseSha256: original.sha256, edits: [{x: 1, y: 1, value: 0}]});
    for (const [file, contents] of files) {
        assert.notDeepEqual(fs.readFileSync(file), contents, file);
    }
    const restarted = new DreameMapPixelEditCapability({robot: robot});
    assert.equal((await restarted.getPngLayer()).canUndo, true);
    await restarted.undoPngEdits({baseSha256: saved.sha256});
    for (const [file, contents] of files) {
        assert.deepEqual(fs.readFileSync(file), contents, file);
    }
    assert.equal((await restarted.getPngLayer()).canUndo, false);
});

test("undo returns to the preceding save and refuses to overwrite a newer layer", async t => {
    const {capability, files, pngPath} = setupMapFiles(t);
    const original = await capability.getPngLayer();
    const first = await capability.applyPngEdits({baseSha256: original.sha256, edits: [{x: 1, y: 1, value: 0}]});
    const previous = [...files.keys()].map(file => fs.readFileSync(file));
    const second = await capability.applyPngEdits({baseSha256: first.sha256, edits: [{x: 2, y: 2, value: 0}]});
    const png = fs.readFileSync(pngPath);
    const appMap = [...files.keys()].find(file => path.basename(file) === "app_map.bin");
    const latestAppMap = fs.readFileSync(appMap);
    fs.writeFileSync(appMap, "newer layer");
    await assert.rejects(capability.undoPngEdits({baseSha256: second.sha256}), {code: "PNG_LAYER_CONFLICT"});
    assert.deepEqual(fs.readFileSync(pngPath), png);
    assert.equal(fs.readFileSync(appMap, "utf8"), "newer layer");

    fs.writeFileSync(appMap, latestAppMap);
    await capability.undoPngEdits({baseSha256: second.sha256});
    assert.deepEqual([...files.keys()].map(file => fs.readFileSync(file)), previous);
    await assert.rejects(capability.undoPngEdits({baseSha256: first.sha256}), {code: "PNG_LAYER_CONFLICT"});
});

test("a failed undo leaves the saved edit intact and can be retried", async t => {
    const {capability, files} = setupMapFiles(t);
    const original = await capability.getPngLayer();
    const saved = await capability.applyPngEdits({baseSha256: original.sha256, edits: [{x: 1, y: 1, value: 0}]});
    const latest = [...files.keys()].map(file => fs.readFileSync(file));
    const renameSync = fs.renameSync;
    const failure = t.mock.method(fs, "renameSync", (source, destination) => {
        if (path.basename(destination) === "app_map.bin") {
            throw new Error("map file write failed");
        }
        renameSync(source, destination);
    });

    await assert.rejects(capability.undoPngEdits({baseSha256: saved.sha256}), /map file write failed/);
    assert.deepEqual([...files.keys()].map(file => fs.readFileSync(file)), latest);

    failure.mock.restore();
    await capability.undoPngEdits({baseSha256: saved.sha256});
    assert.deepEqual([...files.keys()].map(file => fs.readFileSync(file)), [...files.values()]);
});
