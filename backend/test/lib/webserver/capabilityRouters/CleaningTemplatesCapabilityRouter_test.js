const assert = require("node:assert/strict");
const CleaningTemplatesCapabilityRouter = require("../../../../lib/webserver/capabilityRouters/CleaningTemplatesCapabilityRouter");
const express = require("express");
const {test} = require("node:test");

const BASE_PATH = "/api/v2/robot/capabilities/CleaningTemplatesCapability";

async function setup(t, capability) {
    const app = express();
    app.use(express.json());

    const router = new CleaningTemplatesCapabilityRouter({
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

function createStubCapability() {
    const calls = [];
    return {
        calls: calls,
        getProperties: () => ({}),
        getState: async () => ({templates: [{id: "t1", label: "One"}], properties: {}}),
        saveTemplate: async template => {
            calls.push(["save", template]);
            return {...template, id: "t1"};
        },
        renameTemplate: async (id, label) => {
            calls.push(["rename", id, label]);
            return {id: id, label: label};
        },
        deleteTemplate: async id => {
            calls.push(["delete", id]);
        },
        executeTemplate: async id => {
            calls.push(["execute", id]);
            if (id === "conflict") {
                const err = new Error("Robot is busy");
                err.statusCode = 409;
                throw err;
            }
            if (id === "missing") {
                const err = new Error("No template with id missing");
                err.statusCode = 404;
                throw err;
            }
        }
    };
}

test("GET / returns the capability state", async t => {
    const capability = createStubCapability();
    const url = await setup(t, capability);

    const response = await fetch(url);
    assert.equal(response.status, 200);

    const body = await response.json();
    assert.equal(body.templates.length, 1);
    assert.equal(body.templates[0].id, "t1");
});

test("PUT save returns the stored template", async t => {
    const capability = createStubCapability();
    const url = await setup(t, capability);

    const response = await put(url, {action: "save", template: {label: "One"}});
    assert.equal(response.status, 200);

    const body = await response.json();
    assert.equal(body.id, "t1");
    assert.deepEqual(capability.calls[0], ["save", {label: "One"}]);
});

test("PUT rename and delete dispatch to the capability", async t => {
    const capability = createStubCapability();
    const url = await setup(t, capability);

    const renameResponse = await put(url, {action: "rename", id: "t1", label: "New"});
    assert.equal(renameResponse.status, 200);
    assert.deepEqual((await renameResponse.json()).label, "New");

    const deleteResponse = await put(url, {action: "delete", id: "t1"});
    assert.equal(deleteResponse.status, 200);

    assert.deepEqual(capability.calls, [
        ["rename", "t1", "New"],
        ["delete", "t1"]
    ]);
});

test("PUT execute returns 200 on success", async t => {
    const capability = createStubCapability();
    const url = await setup(t, capability);

    const response = await put(url, {action: "execute", id: "t1"});
    assert.equal(response.status, 200);
    assert.deepEqual(capability.calls, [["execute", "t1"]]);
});

test("PUT maps capability statusCode errors to HTTP responses", async t => {
    const capability = createStubCapability();
    const url = await setup(t, capability);

    const conflict = await put(url, {action: "execute", id: "conflict"});
    assert.equal(conflict.status, 409);
    assert.deepEqual(await conflict.json(), {message: "Robot is busy"});

    const missing = await put(url, {action: "execute", id: "missing"});
    assert.equal(missing.status, 404);
    assert.deepEqual(await missing.json(), {message: "No template with id missing"});
});

test("PUT with unknown action returns 400", async t => {
    const capability = createStubCapability();
    const url = await setup(t, capability);

    const response = await put(url, {action: "magic"});
    assert.equal(response.status, 400);
});
