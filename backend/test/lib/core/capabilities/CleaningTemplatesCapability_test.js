const assert = require("node:assert/strict");
const {test} = require("node:test");

const BasicControlCapability = require("../../../../lib/core/capabilities/BasicControlCapability");
const CleaningTemplatesCapability = require("../../../../lib/core/capabilities/CleaningTemplatesCapability");
const CleanRouteControlCapability = require("../../../../lib/core/capabilities/CleanRouteControlCapability");
const FanSpeedControlCapability = require("../../../../lib/core/capabilities/FanSpeedControlCapability");
const MapSegmentationCapability = require("../../../../lib/core/capabilities/MapSegmentationCapability");
const MopExtensionControlCapability = require("../../../../lib/core/capabilities/MopExtensionControlCapability");
const MopExtensionFurnitureLegHandlingControlCapability = require("../../../../lib/core/capabilities/MopExtensionFurnitureLegHandlingControlCapability");
const MopTwistControlCapability = require("../../../../lib/core/capabilities/MopTwistControlCapability");
const ObstacleAvoidanceControlCapability = require("../../../../lib/core/capabilities/ObstacleAvoidanceControlCapability");
const OperationModeControlCapability = require("../../../../lib/core/capabilities/OperationModeControlCapability");
const QuirksCapability = require("../../../../lib/core/capabilities/QuirksCapability");
const WaterUsageControlCapability = require("../../../../lib/core/capabilities/WaterUsageControlCapability");
const ZoneCleaningCapability = require("../../../../lib/core/capabilities/ZoneCleaningCapability");
const {PresetSelectionStateAttribute, StatusStateAttribute} = require("../../../../lib/entities/state/attributes");

const QUIRK_ID = "4a52e16b-3c73-479d-b308-7f0bbdde0884";

function createFakeRobot(options = {}) {
    const calls = [];
    const configStore = {};
    const status = {value: options.status ?? "docked"};
    const presetValues = {
        fan_speed: "medium",
        water_grade: "min",
        operation_mode: "vacuum_and_mop"
    };
    const quirkValues = {[QUIRK_ID]: "off"};
    let route = "quick";
    const toggleValues = {obstacleAvoidance: true, mopExtension: false, mopTwist: false, mopExtensionFurnitureLegHandling: true};

    const capabilities = {
        [BasicControlCapability.TYPE]: {
            start: async () => calls.push("basic.start")
        },
        [FanSpeedControlCapability.TYPE]: {
            getPresets: () => ["low", "medium", "high", "max"],
            selectPreset: async v => calls.push(`fan.selectPreset:${v}`)
        },
        [WaterUsageControlCapability.TYPE]: {
            getPresets: () => ["min", "low", "medium", "high", "max"],
            selectPreset: async v => calls.push(`water.selectPreset:${v}`)
        },
        [OperationModeControlCapability.TYPE]: {
            getPresets: () => ["vacuum", "vacuum_and_mop", "vacuum_then_mop", "mop"],
            selectPreset: async v => calls.push(`opmode.selectPreset:${v}`)
        },
        [MapSegmentationCapability.TYPE]: {
            getProperties: () => ({iterationCount: {min: 1, max: 4}, customOrderSupport: true, hideShowSupported: true}),
            executeSegmentAction: async (segments, opts) => calls.push(`segment.execute:${segments.map(s => s.id).join(",")}:${opts.iterations}:${opts.customOrder}`)
        },
        [ZoneCleaningCapability.TYPE]: {
            getProperties: () => ({zoneCount: {min: 1, max: 4}, iterationCount: {min: 1, max: 4}}),
            start: async opts => calls.push(`zone.start:${opts.zones.length}:${opts.iterations}`)
        },
        [QuirksCapability.TYPE]: {
            getQuirks: async () => [
                {id: QUIRK_ID, title: "Detach Mops", options: ["on", "off"], value: quirkValues[QUIRK_ID]},
                {id: "trigger-quirk", title: "Trigger", options: ["select_to_trigger", "trigger"], value: "select_to_trigger"}
            ],
            setQuirkValue: async (id, value) => {
                quirkValues[id] = value;
                calls.push(`quirk.set:${id}:${value}`);
            }
        },
        [CleanRouteControlCapability.TYPE]: {
            getProperties: () => ({supportedRoutes: ["quick", "normal", "intensive", "deep"], mopOnly: ["intensive", "deep"], oneTime: []}),
            getRoute: async () => route,
            setRoute: async r => {
                route = r;
                calls.push(`route.set:${r}`);
            }
        },
        [ObstacleAvoidanceControlCapability.TYPE]: {
            isEnabled: async () => toggleValues.obstacleAvoidance,
            enable: async () => {
                toggleValues.obstacleAvoidance = true;
                calls.push("toggle.obstacleAvoidance:on");
            },
            disable: async () => {
                toggleValues.obstacleAvoidance = false;
                calls.push("toggle.obstacleAvoidance:off");
            }
        },
        [MopExtensionControlCapability.TYPE]: {
            isEnabled: async () => toggleValues.mopExtension,
            enable: async () => {
                toggleValues.mopExtension = true;
                calls.push("toggle.mopExtension:on");
            },
            disable: async () => {
                toggleValues.mopExtension = false;
                calls.push("toggle.mopExtension:off");
            }
        },
        [MopTwistControlCapability.TYPE]: {
            isEnabled: async () => toggleValues.mopTwist,
            enable: async () => {
                toggleValues.mopTwist = true;
                calls.push("toggle.mopTwist:on");
            },
            disable: async () => {
                toggleValues.mopTwist = false;
                calls.push("toggle.mopTwist:off");
            }
        },
        [MopExtensionFurnitureLegHandlingControlCapability.TYPE]: {
            isEnabled: async () => toggleValues.mopExtensionFurnitureLegHandling,
            enable: async () => {
                toggleValues.mopExtensionFurnitureLegHandling = true;
                calls.push("toggle.mopExtensionFurnitureLegHandling:on");
            },
            disable: async () => {
                toggleValues.mopExtensionFurnitureLegHandling = false;
                calls.push("toggle.mopExtensionFurnitureLegHandling:off");
            }
        }
    };

    const robot = {
        calls: calls,
        config: {
            get: key => configStore[key],
            set: (key, val) => {
                configStore[key] = val;
            }
        },
        capabilities: capabilities,
        hasCapability: type => type in capabilities,
        state: {
            map: options.map === null ? null : {
                metaData: {vendorMapId: options.vendorMapId ?? "336"},
                getSegments: () => options.segments ?? [{id: "3"}, {id: "5"}]
            },
            getFirstMatchingAttribute: ({attributeClass, attributeType}) => {
                if (attributeClass === StatusStateAttribute) {
                    return {value: status.value};
                }
                if (attributeClass === PresetSelectionStateAttribute) {
                    return {value: presetValues[attributeType], type: attributeType};
                }
                return null;
            }
        },
        _setStatus: value => {
            status.value = value;
        },
        _getRoute: () => route,
        _getQuirkValue: id => quirkValues[id],
        _getToggleValue: () => toggleValues.obstacleAvoidance,
        _getPresetValue: type => presetValues[type]
    };

    return robot;
}

function createCapability(robot, options = {}) {
    return new CleaningTemplatesCapability({
        robot: robot,
        presetSettleMs: 1,
        statusPollIntervalMs: 5,
        restoreTimeoutMs: 60000,
        ...options
    });
}

function segmentTemplate(overrides = {}) {
    return {
        label: "Two rooms",
        vendorMapId: "336",
        action: {
            type: "segment_cleanup",
            params: {segment_ids: ["3", "5"], iterations: 2, custom_order: true}
        },
        pre_actions: [
            {type: "fan_speed_control", params: {value: "high"}},
            {type: "water_usage_control", params: {value: "medium"}},
            {type: "operation_mode_control", params: {value: "vacuum_and_mop"}}
        ],
        settings: {
            quirks: [{id: QUIRK_ID, value: "on"}],
            cleanRoute: "normal",
            obstacleAvoidance: false
        },
        ...overrides
    };
}

test("saveTemplate stores a valid template with generated id and timestamps", async () => {
    const robot = createFakeRobot();
    const capability = createCapability(robot);

    const stored = await capability.saveTemplate(segmentTemplate());

    assert.ok(stored.id);
    assert.ok(stored.created);
    assert.ok(stored.modified);
    assert.equal(stored.label, "Two rooms");
    assert.equal(capability.getTemplates().length, 1);
    assert.equal(robot.config.get("cleaningTemplates").templates.length, 1);
});

test("saveTemplate updates an existing template keeping id and created", async () => {
    const robot = createFakeRobot();
    const capability = createCapability(robot);

    const first = await capability.saveTemplate(segmentTemplate());
    const second = await capability.saveTemplate(segmentTemplate({id: first.id, label: "Renamed"}));

    assert.equal(second.id, first.id);
    assert.equal(second.created, first.created);
    assert.equal(second.label, "Renamed");
    assert.equal(capability.getTemplates().length, 1);
});

test("saveTemplate accepts a numeric vendorMapId and normalizes it to a string", async () => {
    const robot = createFakeRobot();
    const capability = createCapability(robot);

    // Dreame map metadata delivers vendorMapId as a number at runtime
    const stored = await capability.saveTemplate(segmentTemplate({vendorMapId: 336}));

    assert.equal(stored.vendorMapId, "336");

    // Execute still matches the map (string comparison on both sides)
    await capability.executeTemplate(stored.id);
    assert.ok(robot.calls.includes("segment.execute:3,5:2:true"));

    capability.stopRestoreWatcher();
});

test("saveTemplate rejects invalid templates with statusCode 400", async t => {
    const robot = createFakeRobot();
    const capability = createCapability(robot);

    const cases = [
        ["missing label", segmentTemplate({label: ""})],
        ["too long label", segmentTemplate({label: "x".repeat(25)})],
        ["unsupported action", segmentTemplate({action: {type: "magic", params: {}}})],
        ["empty segments", segmentTemplate({action: {type: "segment_cleanup", params: {segment_ids: []}}})],
        ["too many iterations", segmentTemplate({action: {type: "segment_cleanup", params: {segment_ids: ["3"], iterations: 5}}})],
        ["invalid preset", segmentTemplate({pre_actions: [{type: "fan_speed_control", params: {value: "turbo"}}]})],
        ["unsupported pre_action", segmentTemplate({pre_actions: [{type: "magic", params: {value: "x"}}]})],
        ["unknown quirk", segmentTemplate({settings: {quirks: [{id: "nope", value: "on"}]}})],
        ["invalid quirk value", segmentTemplate({settings: {quirks: [{id: QUIRK_ID, value: "maybe"}]}})],
        ["trigger quirk", segmentTemplate({settings: {quirks: [{id: "trigger-quirk", value: "trigger"}]}})],
        ["invalid route", segmentTemplate({settings: {quirks: [], cleanRoute: "ludicrous"}})],
        ["invalid toggle", segmentTemplate({settings: {quirks: [], obstacleAvoidance: "yes"}})],
        ["invalid zone points", segmentTemplate({
            action: {type: "zone_cleanup", params: {zones: [{points: {pA: {x: 1}}}]}}
        })]
    ];

    for (const [name, template] of cases) {
        await t.test(name, async () => {
            await assert.rejects(
                capability.saveTemplate(template),
                err => err.statusCode === 400
            );
        });
    }

    assert.equal(capability.getTemplates().length, 0);
});

test("renameTemplate renames, validates and 404s on unknown id", async () => {
    const robot = createFakeRobot();
    const capability = createCapability(robot);
    const stored = await capability.saveTemplate(segmentTemplate());

    const renamed = await capability.renameTemplate(stored.id, "New name");
    assert.equal(renamed.label, "New name");

    await assert.rejects(capability.renameTemplate(stored.id, ""), err => err.statusCode === 400);
    await assert.rejects(capability.renameTemplate("nope", "x"), err => err.statusCode === 404);
});

test("deleteTemplate removes and 404s on unknown id", async () => {
    const robot = createFakeRobot();
    const capability = createCapability(robot);
    const stored = await capability.saveTemplate(segmentTemplate());

    await capability.deleteTemplate(stored.id);
    assert.equal(capability.getTemplates().length, 0);

    await assert.rejects(capability.deleteTemplate(stored.id), err => err.statusCode === 404);
});

test("executeTemplate 404s on unknown id", async () => {
    const robot = createFakeRobot();
    const capability = createCapability(robot);

    await assert.rejects(capability.executeTemplate("nope"), err => err.statusCode === 404);
});

test("executeTemplate 409s on map mismatch", async () => {
    const robot = createFakeRobot({vendorMapId: "999"});
    const capability = createCapability(robot);
    const stored = await capability.saveTemplate(segmentTemplate());

    await assert.rejects(capability.executeTemplate(stored.id), err => err.statusCode === 409);
});

test("executeTemplate 409s when a segment is no longer on the map", async () => {
    const robot = createFakeRobot({segments: [{id: "3"}]});
    const capability = createCapability(robot);
    const stored = await capability.saveTemplate(segmentTemplate());

    await assert.rejects(capability.executeTemplate(stored.id), err => {
        return err.statusCode === 409 && err.message.includes("5");
    });
});

test("executeTemplate 409s while the robot is cleaning", async () => {
    const robot = createFakeRobot({status: "cleaning"});
    const capability = createCapability(robot);
    const stored = await capability.saveTemplate(segmentTemplate());

    await assert.rejects(capability.executeTemplate(stored.id), err => err.statusCode === 409);
});

test("executeTemplate applies template values, starts cleaning and restores afterwards", async () => {
    const robot = createFakeRobot();
    const capability = createCapability(robot);
    const stored = await capability.saveTemplate(segmentTemplate());

    await capability.executeTemplate(stored.id);

    // Template values were applied before the start
    assert.ok(robot.calls.includes(`quirk.set:${QUIRK_ID}:on`));
    assert.ok(robot.calls.includes("route.set:normal"));
    assert.ok(robot.calls.includes("toggle.obstacleAvoidance:off"));
    assert.ok(robot.calls.includes("fan.selectPreset:high"));
    assert.ok(robot.calls.includes("water.selectPreset:medium"));
    assert.ok(robot.calls.includes("opmode.selectPreset:vacuum_and_mop"));
    assert.ok(robot.calls.includes("segment.execute:3,5:2:true"));

    // Start happened after the preset changes
    assert.ok(
        robot.calls.indexOf("fan.selectPreset:high") < robot.calls.indexOf("segment.execute:3,5:2:true")
    );

    // Simulate the cleanup ending -> watcher restores the previous values
    robot._setStatus("idle");
    await new Promise(resolve => setTimeout(resolve, 100));

    assert.ok(robot.calls.includes(`quirk.set:${QUIRK_ID}:off`));
    assert.ok(robot.calls.includes("route.set:quick"));
    assert.ok(robot.calls.includes("toggle.obstacleAvoidance:on"));
    assert.ok(robot.calls.includes("fan.selectPreset:medium"));
    assert.ok(robot.calls.includes("water.selectPreset:min"));
    assert.ok(robot.calls.includes("opmode.selectPreset:vacuum_and_mop"));

    assert.equal(robot._getQuirkValue(QUIRK_ID), "off");
    assert.equal(robot._getRoute(), "quick");
    assert.equal(robot._getToggleValue(), true);

    capability.stopRestoreWatcher();
});

test("executeTemplate restores immediately when the start fails", async () => {
    const robot = createFakeRobot();
    robot.capabilities[BasicControlCapability.TYPE].start = async () => {
        throw new Error("firmware exploded");
    };
    const capability = createCapability(robot);
    const stored = await capability.saveTemplate(segmentTemplate({
        action: {type: "full_cleanup", params: {}}
    }));

    await assert.rejects(capability.executeTemplate(stored.id), /firmware exploded/);

    // Restore happened right away
    assert.ok(robot.calls.includes(`quirk.set:${QUIRK_ID}:off`));
    assert.ok(robot.calls.includes("fan.selectPreset:medium"));

    capability.stopRestoreWatcher();
});

test("executeTemplate starts a zone cleanup with cm coordinates", async () => {
    const robot = createFakeRobot();
    const capability = createCapability(robot);
    const stored = await capability.saveTemplate(segmentTemplate({
        action: {
            type: "zone_cleanup",
            params: {
                zones: [{
                    points: {
                        pA: {x: 3300, y: 3350},
                        pB: {x: 3450, y: 3350},
                        pC: {x: 3450, y: 3600},
                        pD: {x: 3300, y: 3600}
                    }
                }],
                iterations: 1
            }
        },
        pre_actions: [],
        settings: {quirks: []}
    }));

    await capability.executeTemplate(stored.id);

    assert.ok(robot.calls.includes("zone.start:1:1"));

    capability.stopRestoreWatcher();
});

test("executeTemplate applies and restores the mop extension toggles", async () => {
    const robot = createFakeRobot();
    const capability = createCapability(robot);
    const stored = await capability.saveTemplate(segmentTemplate({
        settings: {
            quirks: [],
            mopExtension: true,
            mopTwist: true,
            mopExtensionFurnitureLegHandling: false
        }
    }));

    await capability.executeTemplate(stored.id);

    assert.ok(robot.calls.includes("toggle.mopExtension:on"));
    assert.ok(robot.calls.includes("toggle.mopTwist:on"));
    assert.ok(robot.calls.includes("toggle.mopExtensionFurnitureLegHandling:off"));

    robot._setStatus("docked");
    await new Promise(resolve => setTimeout(resolve, 100));

    // Previous values: mopExtension false, mopTwist false, furnitureLegHandling true
    assert.ok(robot.calls.includes("toggle.mopExtension:off"));
    assert.ok(robot.calls.includes("toggle.mopTwist:off"));
    assert.ok(robot.calls.includes("toggle.mopExtensionFurnitureLegHandling:on"));

    capability.stopRestoreWatcher();
});

test("getState returns templates and live properties", async () => {
    const robot = createFakeRobot();
    const capability = createCapability(robot);
    await capability.saveTemplate(segmentTemplate());

    const state = await capability.getState();

    assert.equal(state.templates.length, 1);
    assert.deepEqual(state.properties.supportedActionTypes, ["full_cleanup", "segment_cleanup", "zone_cleanup"]);
    assert.deepEqual(state.properties.presets.fan_speed_control, ["low", "medium", "high", "max"]);
    assert.equal(state.properties.quirks.length, 2);
    assert.deepEqual(state.properties.supportedRoutes, ["quick", "normal", "intensive", "deep"]);
    assert.equal(state.properties.toggles.obstacleAvoidance, true);
    assert.equal(state.properties.toggles.petObstacleAvoidance, false);
    assert.equal(state.properties.toggles.mopExtension, true);
    assert.equal(state.properties.toggles.mopTwist, true);
    assert.equal(state.properties.toggles.mopExtensionFurnitureLegHandling, true);
    assert.deepEqual(state.properties.iterationCount, {min: 1, max: 4});
    assert.equal(state.properties.customOrderSupport, true);
    assert.deepEqual(state.properties.zoneCount, {min: 1, max: 4});
});
