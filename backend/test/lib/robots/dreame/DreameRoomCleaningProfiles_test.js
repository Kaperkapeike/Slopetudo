const assert = require("node:assert/strict");
const DreameMapParser = require("../../../../lib/robots/dreame/DreameMapParser");
const DreameMapSegmentTypeCapability = require("../../../../lib/robots/dreame/capabilities/DreameMapSegmentTypeCapability");
const DreameRoomCleaningProfiles = require("../../../../lib/robots/dreame/capabilities/DreameRoomCleaningProfiles");
const {test} = require("node:test");

function setup(t) {
    const data = {
        profiles: {
            "1": [1, 3, 1, 2, 2, 0x222],
            "2": [0, 2, 2, 1, 0, 0x111],
            "3": [2, 4, 1, 3, 1, 0x333]
        }
    };
    t.mock.method(DreameMapParser, "getRoomCleaningData", () => data);
    const messages = [];
    const polls = [];
    const segments = [{id: "1"}, {id: "2"}, {id: "3"}];
    let robotConfig = {implementationSpecificConfig: {preserveThis: true}};
    const status = {value: "docked", flag: "none"};
    const capability = {
        robot: {
            config: {get: () => robotConfig, set: (_, config) => {
                robotConfig = config;
            }},
            state: {
                map: {metaData: {vendorMapId: 7}, getSegments: () => segments},
                getFirstMatchingAttribute: () => status
            },
            miotHelper: {readProperty: async () => 1},
            sendCommand: async (method, command) => {
                assert.equal(method, "action");
                assert.equal(command.siid, 6);
                assert.equal(command.aiid, 2);
                assert.equal(command.in[0].piid, 4);
                messages.push(JSON.parse(command.in[0].value));
                return {code: 0, out: [{piid: 6, value: 0}]};
            },
            pollMap: () => polls.push(messages.length)
        },
        supportedTypes: [{value: 4, label: "Kitchen"}],
        computeTypeIndex: DreameMapSegmentTypeCapability.prototype.computeTypeIndex,
        buildTypePayload: DreameMapSegmentTypeCapability.prototype.buildTypePayload,
        miot_actions: {map_edit: {siid: 6, aiid: 2}},
        miot_properties: {mapDetails: {piid: 4}, actionResult: {piid: 6}}
    };
    return {profiles: new DreameRoomCleaningProfiles(capability), messages: messages, data: data, status: status, polls: polls, segments: segments,
        capability: capability};
}

test("saving the kitchen keeps every other room and retains packed wetness when it was not edited", async t => {
    const {profiles, messages, data} = setup(t);
    const before = await profiles.getProfile("1");
    assert.equal(before.profile.wetness, 16);
    await profiles.setProfile("1", before.revision, {...before.profile, suction: 3});

    assert.deepEqual(messages, [{customeClean: [[1, 3, 3, 1, 2, 0x222], [2, 0, 2, 2, 0, 0x111], [3, 2, 4, 1, 1, 0x333]]}]);
    assert.equal((await profiles.getProfile("1")).pending, true);
    await assert.rejects(profiles.setProfile("2", before.revision, {suction: 2, wetness: 5, repetitions: 2, mode: 0}), /waiting for a map update/);
    data.profiles["1"][0] = 3;
    const confirmed = await profiles.getProfile("1");
    assert.equal(confirmed.pending, false);
    assert.equal(confirmed.profile.suction, 3);
    await assert.rejects(profiles.setProfile("1", before.revision, before.profile), /Reload/);
});

test("editing wetness updates its wire value while retaining the mopping route", async t => {
    const {profiles, messages} = setup(t);
    const before = await profiles.getProfile("1");
    await profiles.setProfile("1", before.revision, {...before.profile, wetness: 27});
    assert.deepEqual(messages[0].customeClean[0], [1, 1, 27, 1, 2, 2]);
});

test("moving a room preserves the order of the other rooms and requires an idle docked robot", async t => {
    const {profiles, messages, data, status} = setup(t);
    data.order = [{"3": 3}, {"1": 2}, {"2": 1}];
    const before = await profiles.getProfile("3");
    assert.deepEqual(before.order, ["2", "1", "3"]);
    status.flag = "resumable";
    await assert.rejects(profiles.setOrder("3", before.revision, 1), /docked/);
    status.flag = "none";
    await profiles.setOrder("3", before.revision, 1);
    assert.deepEqual(messages, [{cleanareaorder: [{"3": 1}, {"2": 2}, {"1": 3}]}]);
});

test("publishing changes several profiles and the order before requesting one map update", async t => {
    const {profiles, messages, data, polls} = setup(t);
    const first = await profiles.getProfile("1");
    const second = await profiles.getProfile("2");
    await profiles.publish(first.revision, {
        profiles: {"1": {...first.profile, suction: 3}, "2": {...second.profile, repetitions: 1}},
        order: ["3", "2", "1"]
    });

    assert.deepEqual(messages, [
        {customeClean: [[1, 3, 3, 1, 2, 0x222], [2, 0, 2, 1, 0, 0x111], [3, 2, 4, 1, 1, 0x333]]},
        {cleanareaorder: [{"3": 1}, {"2": 2}, {"1": 3}]}
    ]);
    assert.deepEqual(polls, [2]);
    data.profiles["1"][0] = 3;
    data.profiles["2"][2] = 1;
    assert.equal((await profiles.getProfile("1")).pending, true);
    data.order = [{"3": 1}, {"2": 2}, {"1": 3}];
    assert.equal((await profiles.getProfile("1")).pending, false);
});

test("unconfirmed changes release the editing lock and can be acknowledged by a later map", async t => {
    const {profiles, data} = setup(t);
    const now = t.mock.method(Date, "now", () => 1000);
    const first = await profiles.getProfile("1");
    await profiles.publish(first.revision, {profiles: {"1": {...first.profile, suction: 3}}});
    assert.equal((await profiles.getProfile("1")).pending, true);

    now.mock.mockImplementation(() => 32000);
    const waiting = await profiles.getProfile("1");
    assert.equal(waiting.pending, false);
    assert.equal(waiting.unconfirmed, true);
    data.profiles["1"][0] = 3;
    assert.equal((await profiles.getProfile("1")).unconfirmed, false);
});

test("publishing two matching room types assigns distinct indexes", async t => {
    const {profiles, messages, segments, polls} = setup(t);
    Object.assign(segments[2], {type: 4, index: 0});
    const first = await profiles.getProfile("1");
    await profiles.publish(first.revision, {types: {"1": 4, "2": 4}});

    assert.deepEqual(messages, [
        {nsr: {"1": {type: 4, index: 1}}, mapid: 7},
        {nsr: {"2": {type: 4, index: 2}}, mapid: 7}
    ]);
    assert.deepEqual(polls, [2]);
    Object.assign(segments[0], {type: 4, index: 1});
    assert.equal((await profiles.getProfile("1")).pending, true);
    Object.assign(segments[1], {type: 4, index: 2});
    assert.equal((await profiles.getProfile("1")).pending, false);
});

test("a custom name survives capability restart and keeps the firmware room type", async t => {
    const {profiles, capability, segments, messages} = setup(t);
    Object.assign(segments[0], {type: 4, index: 0});
    const old = await profiles.getProfile();
    await assert.rejects(profiles.publish(old.revision, {names: {"1": "Invalid\u0085name"}}), /Invalid room name/);
    await profiles.publish(old.revision, {names: {"1": "  Meine Küche  "}});

    const restarted = new DreameRoomCleaningProfiles(capability);
    const current = await restarted.getProfile("1");
    assert.deepEqual(current.names, {"1": "Meine Küche"});
    assert.equal(capability.robot.config.get("robot").implementationSpecificConfig.preserveThis, true);
    assert.equal(segments[0].type, 4);
    assert.equal(current.pending, false);
    assert.deepEqual(messages, []);
    await restarted.publish(current.revision, {names: {"1": ""}});
    assert.deepEqual((await restarted.getProfile("1")).names, {});
});
