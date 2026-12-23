const assert = require("node:assert/strict");
const DreameZoneCleaningCapability = require("../../../../lib/robots/dreame/capabilities/DreameZoneCleaningCapability");
const StatusStateAttribute = require("../../../../lib/entities/state/attributes/StatusStateAttribute");
const {test} = require("node:test");

const zone = {points: {pA: {x: 3330, y: 3375}, pB: {x: 3480, y: 3375}, pC: {x: 3480, y: 3525}, pD: {x: 3330, y: 3525}}};
function setup(status = "cleaning", response = {code: 0, siid: 6, aiid: 2, out: [{piid: 6, value: 0}]}, supported = true) {
    const calls = [];
    const map = {entities: [], metaData: {}, addEntity: function(entity) {
        this.entities.push(entity);
    }};
    let subscriber;
    const robot = {deviceId: 123, state: {getFirstMatchingAttribute: () => ({value: status}), subscribe: (s) => {
        subscriber = s;
    }, map: map},
    emitMapUpdated: () => {},
    sendCommand: async (...args) => {
        calls.push(args); return response;
    }};
    const capability = new DreameZoneCleaningCapability({robot: robot, miot_actions: {}, miot_properties: {},
        zoneCleaningModeId: 19, addToActiveCleaning: supported});
    return {calls: calls, capability: capability, subscriber: subscriber};
}

test("adds the selected zone using the verified MIoT request", async () => {
    const {calls, capability} = setup();
    await capability.addZones([zone]);
    assert.equal(calls.length, 1);
    assert.deepEqual(capability.robot.state.map.entities[0].points, [3330, 3375, 3480, 3375, 3480, 3525, 3330, 3525]);
    assert.equal(capability.robot.state.map.entities[0].type, "active_zone");
    assert.deepEqual(calls[0][1], {did: 123, siid: 6, aiid: 2,
        in: [{piid: 4, value: JSON.stringify({addclean: [[532, -978, 2032, -2478]]})}]});
});

test("rejects unsupported, inactive, multiple or unsuccessful requests", async () => {
    for (const [status, response, supported, zones] of [
        ["idle", undefined, true, [zone]], ["cleaning", undefined, false, [zone]],
        ["cleaning", undefined, true, [zone, zone]],
        ["cleaning", {code: 0, siid: 6, aiid: 2, out: [{piid: 6, value: 1}]}, true, [zone]],
        ["cleaning", {code: 0}, true, [zone]],
    ]) {
        const {capability} = setup(status, response, supported);
        await assert.rejects(capability.addZones(zones));
    }
});


test("keeps the added zone across map updates and clears it after cleaning", async () => {
    const {capability, subscriber} = setup();
    await capability.addZones([zone]);
    const refreshedMap = {entities: [], metaData: {}, addEntity: function(entity) {
        this.entities.push(entity);
    }};
    capability.updateAddedZoneOnMap(refreshedMap);
    assert.equal(refreshedMap.entities.length, 1);
    subscriber.onAttributeEvent("change", new StatusStateAttribute({value: "paused"}));
    assert.equal(capability.addedZonePoints.length, 8);
    subscriber.onAttributeEvent("change", new StatusStateAttribute({value: "docked"}));
    capability.updateAddedZoneOnMap(refreshedMap);
    assert.equal(refreshedMap.entities.length, 0);
});
