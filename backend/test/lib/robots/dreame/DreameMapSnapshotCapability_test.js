const assert = require("node:assert/strict");
const DreameMapSnapshotCapability = require("../../../../lib/robots/dreame/capabilities/DreameMapSnapshotCapability");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const {test} = require("node:test");

function setup(t) {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "dreame-map-snapshot-"));
    t.after(() => fs.rmSync(dir, {recursive: true, force: true}));

    const capability = new DreameMapSnapshotCapability({robot: {}});
    capability.snapshotBaseDir = path.join(dir, "snapshots");
    capability.mapPersistenceDir = path.join(dir, "ri");
    capability.mapGeometryDir = path.join(dir, "map");
    capability.multiFloorMapDir = path.join(dir, "DivideMap");

    const relativePaths = [
        "ri/1.dat2",
        "map/1/app_map.bin",
        "map/1/fine_large.bin",
        "DivideMap/1/segmented_map_with_obstacle_large.png",
        "DivideMap/1/segmented_map_large.png",
        "DivideMap/1/dec_map_large.png",
        "DivideMap/1/last_seg_map_large.png",
        "DivideMap/1/rooms.json"
    ];
    const files = relativePaths.map(relativePath => path.join(dir, relativePath));

    for (const file of files) {
        fs.mkdirSync(path.dirname(file), {recursive: true});
        fs.writeFileSync(file, "saved");
    }

    return {capability: capability, files: files, relativePaths: relativePaths};
}

test("one snapshot restores every editor layer and room metadata without creating another snapshot", async t => {
    const {capability, files, relativePaths} = setup(t);
    const snapshot = await capability.createSnapshot();
    const snapshotDir = path.join(capability.snapshotBaseDir, snapshot.id);
    for (const [index, file] of files.entries()) {
        assert.deepEqual(fs.readFileSync(path.join(snapshotDir, relativePaths[index])), fs.readFileSync(file));
        fs.writeFileSync(file, "before restore");
    }

    const result = await capability.restoreSnapshot(snapshot);

    for (const file of files) {
        assert.equal(fs.readFileSync(file, "utf8"), "saved");
    }
    await capability.restoreSnapshot(snapshot);
    assert.deepEqual((await capability.getSnapshots()).map(entry => entry.id), [snapshot.id]);
    assert.equal(result.snapshotId, snapshot.id);
    assert.equal(result.status, "files_restored");
    assert.equal(result.firmwareReadback, "pending");
    assert.deepEqual(result.mapIds, ["1"]);
    assert.deepEqual(result.files.map(file => file.path).sort(), relativePaths.sort());
    assert.ok(result.files.every(file => /^[a-f0-9]{64}$/.test(file.sha256)));
});

test("a copy failure leaves the active map untouched", async t => {
    const {capability, files} = setup(t);
    const snapshot = await capability.createSnapshot();
    for (const file of files) {
        fs.writeFileSync(file, "active");
    }

    t.mock.method(capability, "copyDirSync", () => {
        throw new Error("copy failed");
    });
    await assert.rejects(capability.restoreSnapshot(snapshot), /copy failed/);

    for (const file of files) {
        assert.equal(fs.readFileSync(file, "utf8"), "active");
    }
});

test("a failed directory swap rolls back earlier swaps", async t => {
    const {capability, files} = setup(t);
    const snapshot = await capability.createSnapshot();
    for (const file of files) {
        fs.writeFileSync(file, "active");
    }

    const renameSync = fs.renameSync;
    t.mock.method(fs, "renameSync", (source, destination) => {
        if (destination === capability.mapGeometryDir && path.basename(source) === "map") {
            throw new Error("swap failed");
        }
        renameSync(source, destination);
    });
    await assert.rejects(capability.restoreSnapshot(snapshot), /swap failed/);

    for (const file of files) {
        assert.equal(fs.readFileSync(file, "utf8"), "active");
    }
});

test("a partial snapshot cannot replace a live map", async t => {
    const {capability, files} = setup(t);
    const snapshot = await capability.createSnapshot();
    fs.rmSync(path.join(capability.snapshotBaseDir, snapshot.id, "map"), {recursive: true});
    await assert.rejects(capability.restoreSnapshot(snapshot), /missing the map directory/);
    for (const file of files) {
        assert.equal(fs.readFileSync(file, "utf8"), "saved");
    }
});

test("missing and corrupted layer files are detected before restore", async t => {
    const {capability, files} = setup(t);
    const snapshot = await capability.createSnapshot();
    const layer = path.join(capability.snapshotBaseDir, snapshot.id, "map", "1", "app_map.bin");
    for (const file of files) {
        fs.writeFileSync(file, "active");
    }

    fs.rmSync(layer);
    await assert.rejects(capability.restoreSnapshot(snapshot), /do not match the saved manifest/);
    fs.writeFileSync(layer, "corrupt");
    await assert.rejects(capability.restoreSnapshot(snapshot), /do not match the saved manifest/);

    for (const file of files) {
        assert.equal(fs.readFileSync(file, "utf8"), "active");
    }
});

test("older snapshots without a manifest can still be restored", async t => {
    const {capability, files} = setup(t);
    const snapshot = await capability.createSnapshot();
    fs.rmSync(path.join(capability.snapshotBaseDir, snapshot.id, "manifest.json"));
    fs.writeFileSync(files[0], "active");

    await capability.restoreSnapshot(snapshot);

    assert.equal(fs.readFileSync(files[0], "utf8"), "saved");
});

test("a snapshot can recover a damaged map without saving that map", async t => {
    const {capability, files} = setup(t);
    const snapshot = await capability.createSnapshot();
    fs.truncateSync(files[0], 0);

    await capability.restoreSnapshot(snapshot);

    assert.equal(fs.readFileSync(files[0], "utf8"), "saved");
    assert.deepEqual((await capability.getSnapshots()).map(entry => entry.id), [snapshot.id]);
});
