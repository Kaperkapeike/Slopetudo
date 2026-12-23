const assert = require("node:assert/strict");
const express = require("express");
const MapAnnotationsCapabilityRouter = require("../../../../lib/webserver/capabilityRouters/MapAnnotationsCapabilityRouter");
const ValetudoMapAnnotation = require("../../../../lib/entities/core/ValetudoMapAnnotation");
const { test } = require("node:test");

const BASE_PATH = "/api/v2/robot/capabilities/MapAnnotationsCapability";

const SUPPORTED_TYPES = [
    ValetudoMapAnnotation.TYPE.THRESHOLD,
    ValetudoMapAnnotation.TYPE.UNPASSABLE_THRESHOLD,
    ValetudoMapAnnotation.TYPE.CURTAIN,
    ValetudoMapAnnotation.TYPE.RAMP
];

async function setup(t, capability) {
    const app = express();
    app.use(express.json());

    const router = new MapAnnotationsCapabilityRouter({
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
        headers: { "content-type": "application/json"},
        body: JSON.stringify(body)
    });
}

function createCapabilityStub() {
    /** @type {any} */
    const capability = {
        supportedAnnotationTypes: SUPPORTED_TYPES.slice(),
        setMapAnnotations: async (annotations) => {
            capability.received = annotations;
        },
        received: undefined
    };

    return capability;
}

test("accepts a valid annotation set and passes it to the capability", async t => {
    const capability = createCapabilityStub();
    const url = await setup(t, capability);

    const annotations = [
        {type: "threshold", points: [{x: 100, y: 200}, {x: 300, y: 400}]},
        {type: "unpassable_threshold", points: [{x: 1, y: 2}, {x: 3, y: 4}]},
        {type: "curtain", points: [{x: 5, y: 6}, {x: 7, y: 8}]}
    ];

    const response = await put(url, annotations);

    assert.equal(response.status, 200);
    assert.equal(capability.received.length, 3);
    assert.deepEqual(capability.received[0].points, [{x: 100, y: 200}, {x: 300, y: 400}]);
});

test("passes optional metaData through to the capability", async t => {
    const capability = createCapabilityStub();
    const url = await setup(t, capability);

    const response = await put(url, [
        {
            type: "ramp",
            points: [
                {x: 10, y: 10},
                {x: 110, y: 10},
                {x: 110, y: 60},
                {x: 10, y: 60}
            ],
            metaData: {angle: 45, custom: "value"}
        },
        {
            type: "threshold",
            points: [{x: 1, y: 2}, {x: 3, y: 4}]
        }
    ]);

    assert.equal(response.status, 200);
    assert.equal(capability.received.length, 2);
    assert.deepEqual(capability.received[0].metaData, {angle: 45, custom: "value"});
    assert.deepEqual(capability.received[1].metaData, {});
});

test("rejects a non-array request body with 400", async t => {
    const capability = createCapabilityStub();
    const url = await setup(t, capability);

    const response = await put(url, {type: "threshold", points: [{x: 1, y: 2}, {x: 3, y: 4}]});

    assert.equal(response.status, 400);
    assert.match(await response.json(), /array/i);
    assert.equal(capability.received, undefined);
});

test("rejects an unsupported annotation type with 400", async t => {
    const capability = createCapabilityStub();
    const url = await setup(t, capability);

    const response = await put(url, [
        {type: "virtual_wall", points: [{x: 1, y: 2}, {x: 3, y: 4}]}
    ]);

    assert.equal(response.status, 400);
    const message = await response.json();
    assert.match(message, /virtual_wall/);
    assert.match(message, /threshold/);
    assert.equal(capability.received, undefined);
});

test("rejects annotations with too few points with 400", async t => {
    const capability = createCapabilityStub();
    const url = await setup(t, capability);

    const response = await put(url, [
        {type: "threshold", points: [{x: 1, y: 2}]}
    ]);

    assert.equal(response.status, 400);
    assert.match(await response.json(), /at least 2 points/i);
    assert.equal(capability.received, undefined);
});

test("rejects annotations with malformed points with 400", async t => {
    const capability = createCapabilityStub();
    const url = await setup(t, capability);

    const invalidBodies = [
        [{type: "threshold", points: {x: 1, y: 2}}],
        [{type: "threshold", points: [{x: 1}, {x: 3, y: 4}]}],
        [{type: "threshold", points: [{x: "a", y: 2}, {x: 3, y: 4}]}],
        [{type: "threshold", points: [{x: 1, y: 2}, null]}]
    ];

    for (const body of invalidBodies) {
        const response = await put(url, body);

        assert.equal(response.status, 400, `expected 400 for ${JSON.stringify(body)}`);
        assert.match(await response.json(), /points/i);
    }

    assert.equal(capability.received, undefined);
});

test("rejects a non-object annotation and invalid metaData with 400", async t => {
    const capability = createCapabilityStub();
    const url = await setup(t, capability);

    let response = await put(url, ["threshold"]);
    assert.equal(response.status, 400);
    assert.match(await response.json(), /object/i);

    response = await put(url, [
        {type: "threshold", points: [{x: 1, y: 2}, {x: 3, y: 4}], metaData: "not-an-object"}
    ]);
    assert.equal(response.status, 400);
    assert.match(await response.json(), /metaData/i);

    assert.equal(capability.received, undefined);
});

test("rejects a ramp annotation without exactly 4 points with 400", async t => {
    const capability = createCapabilityStub();
    const url = await setup(t, capability);

    for (const points of [
        [{x: 1, y: 2}, {x: 3, y: 4}],
        [{x: 1, y: 2}, {x: 3, y: 4}, {x: 5, y: 6}],
        [{x: 1, y: 2}, {x: 3, y: 4}, {x: 5, y: 6}, {x: 7, y: 8}, {x: 9, y: 10}]
    ]) {
        const response = await put(url, [
            {type: "ramp", points: points}
        ]);

        assert.equal(response.status, 400, `expected 400 for ${JSON.stringify(points.length)} points`);
        assert.match(await response.json(), /exactly 4 points/i);
    }

    assert.equal(capability.received, undefined);
});
