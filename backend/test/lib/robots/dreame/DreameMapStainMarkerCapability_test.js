const assert = require("node:assert/strict");
const DreameMapStainMarkerCapability = require("../../../../lib/robots/dreame/capabilities/DreameMapStainMarkerCapability");
const ValetudoStainMarker = require("../../../../lib/entities/core/ValetudoStainMarker");
const {test} = require("node:test");

function setup(enabled = true, storedMarkers = []) {
    const store = {
        robot: {
            implementationSpecificConfig: {
                stainMarkerSimulationEnabled: enabled,
                simulatedStainMarkers: storedMarkers
            }
        }
    };
    const config = {
        get: (key) => store[key],
        set: (key, value) => {
            store[key] = value;
        }
    };
    const map = {
        entities: [],
        metaData: {vendorMapId: "mapA"},
        addEntity: function (entity) {
            this.entities.push(entity);
        }
    };
    let emitCount = 0;
    const robot = {
        config: config,
        state: {map: map},
        emitMapUpdated: () => {
            emitCount++;
        }
    };
    const capability = new DreameMapStainMarkerCapability({robot: robot});

    return {capability: capability, config: config, map: map, store: store, getEmitCount: () => emitCount};
}

const marker = (type, x, y, metaData = {}) => new ValetudoStainMarker({
    type: type,
    points: [{x: x, y: y}],
    metaData: metaData
});

test("provides the nine stain marker types with honest status", () => {
    const {capability} = setup();
    const types = capability.getProperties().supportedMarkerTypes;

    assert.equal(types.length, 9);
    assert.deepEqual(types.map(t => t.id), ["139", "202", "205", "206", "173", "214", "215", "216", "217"]);
    for (const type of types) {
        assert.equal(type.writePathConfirmed, false);
        assert.equal(typeof type.label, "string");
        assert.ok(type.label.length > 0);
    }
    assert.equal(types.find(t => t.id === "139").origin, "detected");
    assert.equal(types.find(t => t.id === "173").origin, "reclassified");
    assert.equal(types.find(t => t.id === "214").origin, "reclassified");
});

test("rejects unsupported marker types", async () => {
    const {capability} = setup();
    await assert.rejects(capability.setSimulatedMarkers([marker("999", 100, 100)]));
    await assert.rejects(capability.setSimulatedMarkers([marker("139", 100, 100), marker("1", 100, 100)]));
});

test("persists markers in the config and reads them back", async () => {
    const {capability, store} = setup();
    await capability.setSimulatedMarkers([marker("139", 100, 200, {id: "m1", vendorMapId: "mapA"})]);

    const stored = store.robot.implementationSpecificConfig.simulatedStainMarkers;
    assert.equal(stored.length, 1);
    assert.equal(stored[0].type, "139");
    assert.deepEqual(stored[0].points, [{x: 100, y: 200}]);

    const readBack = capability.getSimulatedMarkers();
    assert.equal(readBack.length, 1);
    assert.ok(readBack[0] instanceof ValetudoStainMarker);
    assert.equal(readBack[0].metaData.id, "m1");
});

test("overlays simulated markers only when enabled and marks them as simulation", async () => {
    const {capability, map} = setup(true);
    await capability.setSimulatedMarkers([marker("206", 50, 60, {id: "m2", vendorMapId: "mapA"})]);

    assert.equal(map.entities.length, 1);
    const entity = map.entities[0];
    assert.equal(entity.type, "obstacle");
    assert.deepEqual(entity.points, [50, 60]);
    assert.equal(entity.metaData.simulatedStainMarker, true);
    assert.equal(entity.metaData.simulated, true);
    assert.equal(entity.metaData.markerTypeId, "206");
    assert.match(entity.metaData.label, /^Simulation: /);
});

test("does not overlay markers when the feature is disabled", async () => {
    const {capability, map, store} = setup(false, [
        {type: "139", points: [{x: 1, y: 2}], metaData: {vendorMapId: "mapA"}}
    ]);

    capability.updateSimulatedMarkersOnMap(map);
    assert.equal(map.entities.length, 0);

    // enabling afterwards overlays the stored markers on the next map parse
    store.robot.implementationSpecificConfig.stainMarkerSimulationEnabled = true;
    capability.updateSimulatedMarkersOnMap(map);
    assert.equal(map.entities.length, 1);
});

test("filters markers by vendorMapId", async () => {
    const {capability, map} = setup(true, [
        {type: "139", points: [{x: 1, y: 2}], metaData: {vendorMapId: "mapA"}},
        {type: "205", points: [{x: 3, y: 4}], metaData: {vendorMapId: "mapB"}},
        {type: "206", points: [{x: 5, y: 6}], metaData: {}}
    ]);

    capability.updateSimulatedMarkersOnMap(map);
    assert.equal(map.entities.length, 2);
    assert.deepEqual(map.entities.map(e => e.metaData.markerTypeId).sort(), ["139", "206"]);

    map.metaData.vendorMapId = "mapB";
    capability.updateSimulatedMarkersOnMap(map);
    assert.equal(map.entities.length, 2);
    assert.deepEqual(map.entities.map(e => e.metaData.markerTypeId).sort(), ["205", "206"]);
});

test("replaces previous overlay entities instead of duplicating them", async () => {
    const {capability, map} = setup(true, [
        {type: "139", points: [{x: 1, y: 2}], metaData: {vendorMapId: "mapA"}}
    ]);

    capability.updateSimulatedMarkersOnMap(map);
    capability.updateSimulatedMarkersOnMap(map);
    assert.equal(map.entities.length, 1);

    // unrelated entities are preserved
    map.entities.push({type: "charger_location", points: [0, 0], metaData: {}});
    capability.updateSimulatedMarkersOnMap(map);
    assert.equal(map.entities.length, 2);
    assert.equal(map.entities.filter(e => e.metaData.simulatedStainMarker === true).length, 1);
});

test("bumps the map nonce only when the overlay changes", () => {
    const {capability, map} = setup(false);
    map.metaData.nonce = "initial";

    capability.updateSimulatedMarkersOnMap(map);
    assert.equal(map.metaData.nonce, "initial");

    const {capability: cap2, map: map2} = setup(true, [
        {type: "139", points: [{x: 1, y: 2}], metaData: {vendorMapId: "mapA"}}
    ]);
    map2.metaData.nonce = "initial";
    cap2.updateSimulatedMarkersOnMap(map2);
    assert.notEqual(map2.metaData.nonce, "initial");
});
