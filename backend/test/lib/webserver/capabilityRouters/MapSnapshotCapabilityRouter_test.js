const assert = require("node:assert/strict");
const express = require("express");
const MapSnapshotCapabilityRouter = require("../../../../lib/webserver/capabilityRouters/MapSnapshotCapabilityRouter");
const {test} = require("node:test");

const BASE_PATH = "/api/v2/robot/capabilities/MapSnapshotCapability";

async function setup(t, capability) {
    const app = express();
    app.use(express.json());

    const router = new MapSnapshotCapabilityRouter({
        capability: capability,
        validator: (req, res, next) => next()
    });
    app.use(BASE_PATH, router.getRouter());

    const server = app.listen(0, "127.0.0.1");
    await new Promise((resolve, reject) => {
        server.once("listening", resolve);
        server.once("error", reject);
    });
    t.after(() => new Promise((resolve, reject) => {
        server.close(error => error ? reject(error) : resolve());
        server.closeAllConnections();
    }));

    const address = server.address();
    if (address === null || typeof address === "string") {
        throw new Error("Expected a TCP server address");
    }

    return `http://127.0.0.1:${address.port}${BASE_PATH}`;
}

function put(url, body) {
    return fetch(url, {
        method: "PUT",
        headers: {"content-type": "application/json"},
        body: JSON.stringify(body)
    });
}

test("restore returns the capability result as JSON", async t => {
    const result = {
        snapshotId: "snapshot_restored",
        mapIds: ["336"],
        files: [{path: "ri/336.dat2", sha256: "a".repeat(64)}],
        status: "files_restored",
        firmwareReadback: "pending"
    };
    let restoredId;
    const url = await setup(t, {
        restoreSnapshot: async snapshot => {
            restoredId = snapshot.id;
            return result;
        }
    });

    const response = await put(url, {action: "restore", id: "snapshot_restored"});

    assert.equal(response.status, 200);
    assert.match(response.headers.get("content-type"), /application\/json/);
    assert.deepEqual(await response.json(), result);
    assert.equal(restoredId, "snapshot_restored");
});

test("restore keeps the legacy empty response when no result is returned", async t => {
    let restoreCalled = false;
    const url = await setup(t, {
        restoreSnapshot: async () => {
            restoreCalled = true;
            return undefined;
        }
    });

    const response = await put(url, {action: "restore", id: "42"});

    assert.equal(response.status, 200);
    assert.equal(await response.text(), "OK");
    assert.equal(restoreCalled, true);
});

test("create continues to return the created snapshot", async t => {
    const snapshot = {id: "snapshot_created"};
    const url = await setup(t, {
        createSnapshot: async () => snapshot
    });

    const response = await put(url, {action: "create"});

    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), snapshot);
});
