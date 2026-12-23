const assert = require("node:assert/strict");
const { test } = require("node:test");

const DreameMapAnnotationsCapability = require("../../../../lib/robots/dreame/capabilities/DreameMapAnnotationsCapability");
const DreameMapParser = require("../../../../lib/robots/dreame/DreameMapParser");
const RobotFirmwareError = require("../../../../lib/core/RobotFirmwareError");
const ValetudoMapAnnotation = require("../../../../lib/entities/core/ValetudoMapAnnotation");

const SIID = 6;
const AIID = 2;
const MAP_DETAILS_PIID = 4;
const ACTION_RESULT_PIID = 1;

/**
 * @param {object} [options]
 * @param {number} [options.actionResult] value the fake robot reports for the map_edit action
 * @param {Array<string>} [options.supportedAnnotationTypes]
 */
function createHarness(options = {}) {
    const sentCommands = [];
    let mapPolled = false;

    const robot = {
        deviceId: "did:test",
        sendCommand: async (method, params) => {
            sentCommands.push({method: method, params: params});

            return {
                siid: SIID,
                aiid: AIID,
                out: [
                    {piid: ACTION_RESULT_PIID, value: options.actionResult ?? 0}
                ]
            };
        },
        pollMap: () => {
            mapPolled = true;
        }
    };

    const capability = new DreameMapAnnotationsCapability({
        robot: robot,
        supportedAnnotationTypes: options.supportedAnnotationTypes ?? [
            ValetudoMapAnnotation.TYPE.THRESHOLD,
            ValetudoMapAnnotation.TYPE.UNPASSABLE_THRESHOLD,
            ValetudoMapAnnotation.TYPE.CURTAIN,
            ValetudoMapAnnotation.TYPE.RAMP
        ],
        miot_actions: {
            map_edit: {
                siid: SIID,
                aiid: AIID
            }
        },
        miot_properties: {
            mapDetails: {
                piid: MAP_DETAILS_PIID
            },
            actionResult: {
                piid: ACTION_RESULT_PIID
            }
        }
    });

    return {
        capability: capability,
        sentCommands: sentCommands,
        wasMapPolled: () => mapPolled
    };
}

/**
 * Runs setMapAnnotations and returns the merged map_edit payload.
 *
 * Since upstream 2026.12 the capability sends one map_edit command per
 * top-level payload key; the harness merges them back into one payload.
 *
 * @param {object} harness
 * @param {Array<import("../../../../lib/entities/core/ValetudoMapAnnotation")>} annotations
 * @returns {Promise<object>}
 */
async function sendAnnotations(harness, annotations) {
    await harness.capability.setMapAnnotations(annotations);

    assert.ok(harness.sentCommands.length >= 1);

    const payload = {};
    for (const command of harness.sentCommands) {
        assert.equal(command.method, "action");
        assert.equal(command.params.did, "did:test");
        assert.equal(command.params.siid, SIID);
        assert.equal(command.params.aiid, AIID);
        assert.equal(command.params.in.length, 1);
        assert.equal(command.params.in[0].piid, MAP_DETAILS_PIID);

        Object.assign(payload, JSON.parse(command.params.in[0].value));
    }

    return payload;
}

function lineAnnotation(type, x0, y0, x1, y1, metaData) {
    return new ValetudoMapAnnotation({
        type: type,
        points: [
            {x: x0, y: y0},
            {x: x1, y: y1}
        ],
        metaData: metaData
    });
}

test("builds the expected payload shape for every supported type", async () => {
    const harness = createHarness();

    const payload = await sendAnnotations(harness, [
        lineAnnotation(ValetudoMapAnnotation.TYPE.THRESHOLD, 3777, 4077, 3877, 4177),
        lineAnnotation(ValetudoMapAnnotation.TYPE.UNPASSABLE_THRESHOLD, 3900, 4100, 3950, 4150),
        lineAnnotation(ValetudoMapAnnotation.TYPE.CURTAIN, 4000, 4200, 4100, 4300),
        new ValetudoMapAnnotation({
            type: ValetudoMapAnnotation.TYPE.RAMP,
            points: [
                {x: 4200, y: 4200},
                {x: 4300, y: 4200},
                {x: 4300, y: 4300},
                {x: 4200, y: 4300}
            ]
        })
    ]);

    assert.ok(payload.vws);
    assert.ok(payload.curtain);

    assert.equal(payload.vws.vwsl.length, 1);
    assert.equal(payload.vws.npthrsd.length, 1);
    assert.equal(payload.vws.ramp.length, 1);
    assert.equal(payload.curtain.line.length, 1);

    assert.equal(payload.vws.temp, undefined);
});

test("converts line coordinates to dreame coordinates", async () => {
    const harness = createHarness();

    const payload = await sendAnnotations(harness, [
        lineAnnotation(ValetudoMapAnnotation.TYPE.THRESHOLD, 3777, 4077, 3877, 4177),
        lineAnnotation(ValetudoMapAnnotation.TYPE.UNPASSABLE_THRESHOLD, 3777, 4077, 3877, 4177)
    ]);

    const expectedPA = DreameMapParser.CONVERT_TO_DREAME_COORDINATES(3777, 4077);
    const expectedPC = DreameMapParser.CONVERT_TO_DREAME_COORDINATES(3877, 4177);

    assert.deepEqual(payload.vws.vwsl, [[expectedPA.x, expectedPA.y, expectedPC.x, expectedPC.y]]);
    assert.deepEqual(payload.vws.npthrsd, [[expectedPA.x, expectedPA.y, expectedPC.x, expectedPC.y]]);

    // Round trip of the conversion functions
    const roundTripA = DreameMapParser.CONVERT_TO_VALETUDO_COORDINATES(expectedPA.x, expectedPA.y);
    const roundTripC = DreameMapParser.CONVERT_TO_VALETUDO_COORDINATES(expectedPC.x, expectedPC.y);
    assert.deepEqual([roundTripA.x, roundTripA.y, roundTripC.x, roundTripC.y], [3777, 4077, 3877, 4177]);
});

test("rounds fractional line coordinates to integers (firmware int parse)", async () => {
    const harness = createHarness();

    const payload = await sendAnnotations(harness, [
        lineAnnotation(ValetudoMapAnnotation.TYPE.THRESHOLD, 3950.5, 2210.25, 4050.75, 2210.25),
        lineAnnotation(ValetudoMapAnnotation.TYPE.UNPASSABLE_THRESHOLD, 3950.5, 2310.25, 4050.75, 2310.25),
        lineAnnotation(ValetudoMapAnnotation.TYPE.CURTAIN, 3950.5, 2410.25, 4050.75, 2410.25)
    ]);

    for (const list of [payload.vws.vwsl, payload.vws.npthrsd, payload.curtain.line]) {
        assert.equal(list.length, 1, "one line per list");
        for (const value of list[0]) {
            assert.ok(Number.isInteger(value), `expected integer coordinates, got ${value}`);
        }
    }

    assert.deepEqual(payload.vws.vwsl[0], [6737, 10670, 7740, 10670]);
    assert.deepEqual(payload.vws.npthrsd[0], [6737, 9670, 7740, 9670]);
    assert.deepEqual(payload.curtain.line[0], [6737, 8670, 7740, 8670]);
});

test("always sends all three vws lists, even when a list is empty", async () => {
    const harness = createHarness({
        supportedAnnotationTypes: [
            ValetudoMapAnnotation.TYPE.THRESHOLD
        ]
    });

    const payload = await sendAnnotations(harness, [
        lineAnnotation(ValetudoMapAnnotation.TYPE.THRESHOLD, 3777, 4077, 3877, 4177)
    ]);

    // npthrsd and ramp are not supported, but must still be present and empty:
    // the firmware's vws branch is gated on vwsl presence and replaces all lists
    assert.deepEqual(payload.vws.vwsl, [[5002, -7998, 6002, -8998]]);
    assert.deepEqual(payload.vws.npthrsd, []);
    assert.deepEqual(payload.vws.ramp, []);

    assert.equal(payload.vws.temp, undefined);
    assert.equal(payload.curtain, undefined);
});

test("sends all three vws lists as empty arrays for an empty annotation set", async () => {
    const harness = createHarness();

    const payload = await sendAnnotations(harness, []);

    assert.deepEqual(payload.vws, {
        vwsl: [],
        npthrsd: [],
        ramp: []
    });
    assert.deepEqual(payload.curtain, {line: []});
    assert.equal(payload.vws.temp, undefined);
});

test("only sends curtain when curtain is supported", async () => {
    const curtainOnly = createHarness({
        supportedAnnotationTypes: [
            ValetudoMapAnnotation.TYPE.CURTAIN
        ]
    });

    const payload = await sendAnnotations(curtainOnly, [
        lineAnnotation(ValetudoMapAnnotation.TYPE.CURTAIN, 3777, 4077, 3877, 4177)
    ]);

    assert.equal(payload.vws, undefined);
    assert.equal(payload.curtain.line.length, 1);

    const withoutCurtain = createHarness({
        supportedAnnotationTypes: [
            ValetudoMapAnnotation.TYPE.THRESHOLD
        ]
    });

    const payloadWithoutCurtain = await sendAnnotations(withoutCurtain, [
        // A curtain annotation in the input is ignored when curtain is not supported
        lineAnnotation(ValetudoMapAnnotation.TYPE.CURTAIN, 3777, 4077, 3877, 4177)
    ]);

    assert.equal(payloadWithoutCurtain.curtain, undefined);
});

test("builds ramp payloads as rotated rectangles with angle", async () => {
    const harness = createHarness();

    const payload = await sendAnnotations(harness, [
        new ValetudoMapAnnotation({
            type: ValetudoMapAnnotation.TYPE.RAMP,
            points: [
                {x: 4200, y: 4200},
                {x: 4300, y: 4200},
                {x: 4300, y: 4300},
                {x: 4200, y: 4300}
            ]
        })
    ]);

    assert.equal(payload.vws.ramp.length, 1);

    const ramp = payload.vws.ramp[0];
    assert.equal(ramp.length, 5);

    const expectedPA = DreameMapParser.CONVERT_TO_DREAME_COORDINATES(4200, 4200);
    const expectedPC = DreameMapParser.CONVERT_TO_DREAME_COORDINATES(4300, 4300);

    assert.deepEqual(ramp, [
        Math.min(Math.round(expectedPA.x), Math.round(expectedPC.x)),
        Math.min(Math.round(expectedPA.y), Math.round(expectedPC.y)),
        Math.max(Math.round(expectedPA.x), Math.round(expectedPC.x)),
        Math.max(Math.round(expectedPA.y), Math.round(expectedPC.y)),
        0
    ]);
});

test("ignores metaData when building the payload", async () => {
    const harness = createHarness();

    const payload = await sendAnnotations(harness, [
        new ValetudoMapAnnotation({
            type: ValetudoMapAnnotation.TYPE.RAMP,
            points: [
                {x: 4200, y: 4200},
                {x: 4300, y: 4200},
                {x: 4300, y: 4300},
                {x: 4200, y: 4300}
            ],
            metaData: {angle: 123, custom: "value"}
        }),
        lineAnnotation(ValetudoMapAnnotation.TYPE.THRESHOLD, 3777, 4077, 3877, 4177, {angle: 99})
    ]);

    // The ramp angle is derived from the geometry, not from metaData
    assert.equal(payload.vws.ramp[0][4], 0);
    assert.equal(JSON.stringify(payload).includes("custom"), false);
    assert.equal(JSON.stringify(payload).includes("123"), false);
});

test("throws a RobotFirmwareError when the firmware reports an error", async () => {
    const harness = createHarness({actionResult: -7});

    await assert.rejects(
        harness.capability.setMapAnnotations([
            lineAnnotation(ValetudoMapAnnotation.TYPE.THRESHOLD, 3777, 4077, 3877, 4177)
        ]),
        (err) => {
            assert.ok(err instanceof RobotFirmwareError);
            assert.match(err.message, /-7/);

            return true;
        }
    );

    assert.equal(harness.wasMapPolled(), false);
});

test("polls the map after a successful save", async () => {
    const harness = createHarness();

    await harness.capability.setMapAnnotations([
        lineAnnotation(ValetudoMapAnnotation.TYPE.THRESHOLD, 3777, 4077, 3877, 4177)
    ]);

    assert.equal(harness.wasMapPolled(), true);
});
