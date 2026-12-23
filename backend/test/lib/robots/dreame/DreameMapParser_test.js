const assert = require("node:assert");
const fs = require("fs").promises;
const path = require("path");
const { describe, it } = require("node:test");

const DreameMapAnnotationsCapability = require("../../../../lib/robots/dreame/capabilities/DreameMapAnnotationsCapability");
const DreameMapParser = require("../../../../lib/robots/dreame/DreameMapParser");
const ValetudoMapAnnotation = require("../../../../lib/entities/core/ValetudoMapAnnotation");
const { assertParsedMap } = require("../../../helpers/map");

describe("DreameMapParser", () => {

    it("parses vw.addcpt/vw.nocpt carpets including ellipses (FW 1782 format)", async () => {
        const fixture = await fs.readFile(path.join(__dirname, "res/map/d9_1058_no_segments.bin"));
        const headerSize = 27;
        const {width, height} = DreameMapParser.PARSE_HEADER(fixture.subarray(0, headerSize));
        const mapImage = fixture.subarray(0, headerSize + width * height);
        const carpetData = Buffer.from(JSON.stringify({
            vw: {
                addcpt: [
                    [5000, -8000, 6000, -9000, 3],
                    [5200.0, -8200.0, 5800.0, -8800.0, 77, 1, 7]
                ],
                nocpt: [
                    [1000, -1000, 2000, -2000]
                ]
            }
        }));

        const map = await DreameMapParser.PARSE(Buffer.concat([mapImage, carpetData]));
        const carpets = map.entities.filter(entity => entity.type === "carpet");

        assert.strictEqual(carpets.length, 3);

        // Rectangular carpet with id
        const rect = carpets.find(c => c.metaData.id === 3);
        assert.ok(rect, "rect carpet with id 3 missing");
        assert.strictEqual(rect.points.length, 8);
        assert.strictEqual(rect.metaData.ellipse, undefined);
        assert.strictEqual(rect.metaData.noCarpet, false);

        const pA = DreameMapParser.CONVERT_TO_VALETUDO_COORDINATES(5000, -8000);
        const pB = DreameMapParser.CONVERT_TO_VALETUDO_COORDINATES(6000, -9000);
        const xCoords = [pA.x, pB.x].sort((a, b) => a - b);
        const yCoords = [pA.y, pB.y].sort((a, b) => a - b);
        assert.deepStrictEqual(rect.points, [
            xCoords[0], yCoords[0],
            xCoords[1], yCoords[0],
            xCoords[1], yCoords[1],
            xCoords[0], yCoords[1]
        ]);

        // Round carpet (ellipse flag set, floats, firmware-appended carpet_type)
        const ellipse = carpets.find(c => c.metaData.id === 77);
        assert.ok(ellipse, "ellipse carpet with id 77 missing");
        assert.strictEqual(ellipse.metaData.ellipse, true);
        assert.strictEqual(ellipse.metaData.carpetType, 7);
        assert.strictEqual(ellipse.points.length, 96); // 48 segments * 2 coordinates

        const eA = DreameMapParser.CONVERT_TO_VALETUDO_COORDINATES(5200.0, -8200.0);
        const eB = DreameMapParser.CONVERT_TO_VALETUDO_COORDINATES(5800.0, -8800.0);
        const eCenterX = (Math.min(eA.x, eB.x) + Math.max(eA.x, eB.x)) / 2;
        const eCenterY = (Math.min(eA.y, eB.y) + Math.max(eA.y, eB.y)) / 2;
        // First polygon point lies on the ellipse (angle 0 -> +radiusX on x axis),
        // rounded to integer map coordinates like all map entities
        const radiusX = (Math.max(eA.x, eB.x) - Math.min(eA.x, eB.x)) / 2;
        assert.strictEqual(ellipse.points[0], Math.round(eCenterX + radiusX));
        assert.strictEqual(ellipse.points[1], Math.round(eCenterY));

        // No-carpet zone
        const noCarpet = carpets.find(c => c.metaData.noCarpet === true);
        assert.ok(noCarpet, "no-carpet zone missing");
        assert.strictEqual(noCarpet.points.length, 8);
    });

    it("parses walls_info detected walls and doors (FW 1782 format)", async () => {
        const fixture = await fs.readFile(path.join(__dirname, "res/map/d9_1058_no_segments.bin"));
        const headerSize = 27;
        const {width, height} = DreameMapParser.PARSE_HEADER(fixture.subarray(0, headerSize));
        const mapImage = fixture.subarray(0, headerSize + width * height);
        const wallsData = Buffer.from(JSON.stringify({
            walls_info: {
                version_flag: 3,
                storeys: [
                    {
                        rooms: [
                            {
                                room_id: 6,
                                floor_type: 2,
                                walls: [
                                    {
                                        type: 1,
                                        beg_pt_x: 9825, beg_pt_y: -9325,
                                        end_pt_x: 7225, end_pt_y: -9325,
                                        normal_x: 0.0, normal_y: -1.0
                                    },
                                    {
                                        type: 0,
                                        beg_pt_x: 7225, beg_pt_y: -9325,
                                        end_pt_x: 7225, end_pt_y: -6475,
                                        normal_x: -1.0, normal_y: 0.0
                                    }
                                ]
                            }
                        ],
                        doors: [
                            {
                                door_type: 0,
                                door_id: 3,
                                nei_door_id: 1,
                                door_status: 0,
                                beg_pt_x: 2625, beg_pt_y: -475,
                                end_pt_x: 2625, end_pt_y: -1875
                            }
                        ]
                    }
                ]
            }
        }));

        const map = await DreameMapParser.PARSE(Buffer.concat([mapImage, wallsData]));

        const detectedWalls = map.entities.filter(e => e.type === "detected_wall");
        assert.strictEqual(detectedWalls.length, 2);

        const wall1 = detectedWalls[0];
        assert.strictEqual(wall1.metaData.roomId, 6);
        assert.strictEqual(wall1.metaData.floorType, 2);
        assert.strictEqual(wall1.metaData.wallType, 1);
        assert.strictEqual(wall1.metaData.normalX, 0.0);
        assert.strictEqual(wall1.metaData.normalY, -1.0);

        const expectedPA = DreameMapParser.CONVERT_TO_VALETUDO_COORDINATES(9825, -9325);
        const expectedPB = DreameMapParser.CONVERT_TO_VALETUDO_COORDINATES(7225, -9325);
        assert.deepStrictEqual(wall1.points, [expectedPA.x, expectedPA.y, expectedPB.x, expectedPB.y]);

        const doors = map.entities.filter(e => e.type === "door");
        assert.strictEqual(doors.length, 1);

        const door = doors[0];
        assert.strictEqual(door.metaData.doorId, 3);
        assert.strictEqual(door.metaData.neighborDoorId, 1);
        assert.strictEqual(door.metaData.doorType, 0);
        assert.strictEqual(door.metaData.doorStatus, 0);

        const expectedDoorPA = DreameMapParser.CONVERT_TO_VALETUDO_COORDINATES(2625, -475);
        const expectedDoorPB = DreameMapParser.CONVERT_TO_VALETUDO_COORDINATES(2625, -1875);
        assert.deepStrictEqual(door.points, [expectedDoorPA.x, expectedDoorPA.y, expectedDoorPB.x, expectedDoorPB.y]);
    });

    it("centers saved L40 furniture when its origin fields repeat the center", async () => {
        const fixture = await fs.readFile(path.join(__dirname, "res/map/d9_1058_no_segments.bin"));
        const headerSize = 27;
        const {width, height} = DreameMapParser.PARSE_HEADER(fixture.subarray(0, headerSize));
        const mapImage = fixture.subarray(0, headerSize + width * height);
        const furnitureData = Buffer.from(JSON.stringify({
            ai_furniture_user: [[1000, 2000, 1, 0, 1000, 2000, 1000, 500, 0, 1]]
        }));

        const map = await DreameMapParser.PARSE(Buffer.concat([mapImage, furnitureData]));
        const furniture = map.entities.find(entity => entity.type === "furniture");
        const center = DreameMapParser.CONVERT_TO_VALETUDO_COORDINATES(1000, 2000);

        assert.deepStrictEqual(furniture.points, [
            center.x - 50, center.y - 25,
            center.x + 50, center.y - 25,
            center.x + 50, center.y + 25,
            center.x - 50, center.y + 25
        ]);
    });

    it("parses D9 FW 1058 no-segment map correctly", async () => {
        const data = await fs.readFile(path.join(__dirname, "/res/map/d9_1058_no_segments.bin"));
        const expected = JSON.parse(await fs.readFile(path.join(__dirname, "/res/map/d9_1058_no_segments.json"), { encoding: "utf-8" }));

        const actual = await DreameMapParser.PARSE(data);

        assertParsedMap(actual, expected);
    });


    it("parses D9 FW 1058 segment map correctly", async () => {
        const data = await fs.readFile(path.join(__dirname, "/res/map/d9_1058_with_segments.bin"));
        const expected = JSON.parse(await fs.readFile(path.join(__dirname, "/res/map/d9_1058_with_segments.json"), { encoding: "utf-8" }));

        const actual = await DreameMapParser.PARSE(data);

        assertParsedMap(actual, expected);
    });

    it("pre-processes & parses D9 FW 1058 \"custom named segment\" map correctly", async () => {
        const data = await fs.readFile(path.join(__dirname, "/res/map/d9_1058_with_custom_named_segments.bin"));
        const expected = JSON.parse(await fs.readFile(path.join(__dirname, "/res/map/d9_1058_with_custom_named_segments.json"), { encoding: "utf-8" }));

        const actual = await DreameMapParser.PARSE(await DreameMapParser.PREPROCESS(data));

        assertParsedMap(actual, expected);
    });

    it("pre-processes & parses D9 FW 1093 \"huge\" map correctly", async () => {
        const data = await fs.readFile(path.join(__dirname, "/res/map/d9_1093_huge.bin"));
        const expected = JSON.parse(await fs.readFile(path.join(__dirname, "/res/map/d9_1093_huge.json"), { encoding: "utf-8" }));

        const actual = await DreameMapParser.PARSE(await DreameMapParser.PREPROCESS(data));

        assertParsedMap(actual, expected);
    });

    it("pre-processes & parses Z10 FW 1056 map with virtual restrictions correctly", async () => {
        const data = await fs.readFile(path.join(__dirname, "/res/map/z10_1056_virtual_restrictions.bin"));
        const expected = JSON.parse(await fs.readFile(path.join(__dirname, "/res/map/z10_1056_virtual_restrictions.json"), { encoding: "utf-8" }));

        const actual = await DreameMapParser.PARSE(await DreameMapParser.PREPROCESS(data));

        assertParsedMap(actual, expected);
    });

    it("pre-processes & parses Z10 FW 1056 map with paths correctly", async () => {
        const data = await fs.readFile(path.join(__dirname, "/res/map/z10_1056_paths.bin"));
        const expected = JSON.parse(await fs.readFile(path.join(__dirname, "/res/map/z10_1056_paths.json"), { encoding: "utf-8" }));

        const actual = await DreameMapParser.PARSE(await DreameMapParser.PREPROCESS(data));

        assertParsedMap(actual, expected);
    });

    it("preprocesses & does not parse Z10 FW 1156 super minimal map", async () => {
        const data = await fs.readFile(path.join(__dirname, "/res/map/z10_1156_super_minimal.bin"));

        const actual = await DreameMapParser.PARSE(await DreameMapParser.PREPROCESS(data));

        assert.strictEqual(actual, null);
    });

    it("pre-processes & parses 1C FW 1096 \"zoned-cleanup in progress\" map correctly", async () => {
        const data = await fs.readFile(path.join(__dirname, "/res/map/1c_1096_zonedcleanup.bin"));
        const expected = JSON.parse(await fs.readFile(path.join(__dirname, "/res/map/1c_1096_zonedcleanup.json"), { encoding: "utf-8" }));

        const actual = await DreameMapParser.PARSE(await DreameMapParser.PREPROCESS(data));

        assertParsedMap(actual, expected);
    });

    it("pre-processes & parses 1C FW 1096 \"full cleanup in progress\" map correctly", async () => {
        const data = await fs.readFile(path.join(__dirname, "/res/map/1c_1096_fullcleanup.bin"));
        const expected = JSON.parse(await fs.readFile(path.join(__dirname, "/res/map/1c_1096_fullcleanup.json"), { encoding: "utf-8" }));

        const actual = await DreameMapParser.PARSE(await DreameMapParser.PREPROCESS(data));

        assertParsedMap(actual, expected);
    });

    it("pre-processes & parses 1C FW 1096 \"area cleanup in progress\" map correctly", async () => {
        const data = await fs.readFile(path.join(__dirname, "/res/map/1c_1096_areacleanup.bin"));
        const expected = JSON.parse(await fs.readFile(path.join(__dirname, "/res/map/1c_1096_areacleanup.json"), { encoding: "utf-8" }));

        const actual = await DreameMapParser.PARSE(await DreameMapParser.PREPROCESS(data));

        assertParsedMap(actual, expected);
    });


    it("pre-processes & parses 1C FW 1096 map with virtual wall & a no-go zone correctly", async () => {
        const data = await fs.readFile(path.join(__dirname, "/res/map/1c_1096_virtualwall_and_forbidden_zone.bin"));
        const expected = JSON.parse(await fs.readFile(path.join(__dirname, "/res/map/1c_1096_virtualwall_and_forbidden_zone.json"), { encoding: "utf-8" }));
        const actual = await DreameMapParser.PARSE(await DreameMapParser.PREPROCESS(data));

        assertParsedMap(actual, expected);
    });

    it("pre-processes & parses L10S Ultra FW 1058 map with goto target correctly", async () => {
        const data = await fs.readFile(path.join(__dirname, "/res/map/l10su_1058_goto_target.bin"));
        const expected = JSON.parse(await fs.readFile(path.join(__dirname, "/res/map/l10su_1058_goto_target.json"), { encoding: "utf-8" }));
        const actual = await DreameMapParser.PARSE(await DreameMapParser.PREPROCESS(data));

        assert.strictEqual(actual.entities.filter(entity => entity.type === "furniture").length, 6);
        actual.entities = actual.entities.filter(entity => entity.type !== "furniture");
        assertParsedMap(actual, expected);
    });

    it("pre-processes & parses L10S Ultra FW 1121 map with new path correctly", async () => {
        const data = await fs.readFile(path.join(__dirname, "/res/map/l10su_1121_new_path.bin"));
        const expected = JSON.parse(await fs.readFile(path.join(__dirname, "/res/map/l10su_1121_new_path.json"), { encoding: "utf-8" }));
        const actual = await DreameMapParser.PARSE(await DreameMapParser.PREPROCESS(data));

        assert.strictEqual(actual.entities.filter(entity => entity.type === "furniture").length, 6);
        actual.entities = actual.entities.filter(entity => entity.type !== "furniture");
        assertParsedMap(actual, expected);
    });

    it("pre-processes & parses L10S Ultra FW 1121 map with carpet correctly", async () => {
        const data = await fs.readFile(path.join(__dirname, "/res/map/l10su_1121_carpet.bin"));
        const expected = JSON.parse(await fs.readFile(path.join(__dirname, "/res/map/l10su_1121_carpet.json"), { encoding: "utf-8" }));
        const actual = await DreameMapParser.PARSE(await DreameMapParser.PREPROCESS(data));

        assertParsedMap(actual, expected);
    });

    it("pre-processes & parses monastery map with left cutoff correctly", async () => {
        const data = await fs.readFile(path.join(__dirname, "/res/map/misc_monastery_with_cutoff.bin"));
        const expected = JSON.parse(await fs.readFile(path.join(__dirname, "/res/map/misc_monastery_with_cutoff.json"), { encoding: "utf-8" }));
        const actual = await DreameMapParser.PARSE(await DreameMapParser.PREPROCESS(data));

        assertParsedMap(actual, expected);
    });

    it("pre-processes & parses X10 Plus FW 1104 map with obstacle correctly", async () => {
        const data = await fs.readFile(path.join(__dirname, "/res/map/x10plus_1104_with_obstacle.bin"));
        const expected = JSON.parse(await fs.readFile(path.join(__dirname, "/res/map/x10plus_1104_with_obstacle.json"), { encoding: "utf-8" }));
        const actual = await DreameMapParser.PARSE(await DreameMapParser.PREPROCESS(data));

        assertParsedMap(actual, expected);
    });

    it("pre-processes & parses L10S Ultra FW 3031 giant map correctly", async () => {
        const data = await fs.readFile(path.join(__dirname, "/res/map/l10su_3031_giant.bin"));
        const expected = JSON.parse(await fs.readFile(path.join(__dirname, "/res/map/l10su_3031_giant.json"), { encoding: "utf-8" }));
        const actual = await DreameMapParser.PARSE(await DreameMapParser.PREPROCESS(data));

        assertParsedMap(actual, expected);
    });

    it("parses vws.vwsl, vws.npthrsd, vws.ramp and ct.line (FW 1782 format)", async () => {
        const fixture = await fs.readFile(path.join(__dirname, "res/map/d9_1058_no_segments.bin"));
        const headerSize = 27;
        const {width, height} = DreameMapParser.PARSE_HEADER(fixture.subarray(0, headerSize));
        const mapImage = fixture.subarray(0, headerSize + width * height);

        // Dreame coordinates are chosen so that the valetudo conversion is lossless
        const vwsData = {
            vwsl: [[5002, -7998, 6002, -8998]],
            npthrsd: [[3002, -6998, 3102, -7098]],
            ramp: [
                [1002, -4998, 2002, -5998, 0],
                [-2008, 3002, -1008, 4002, 45],
                [-4008, -2008, -3008, -1008, 90]
            ]
        };
        const ctData = {
            line: [[7002, -7998, 7102, -8098]]
        };

        const map = await DreameMapParser.PARSE(
            Buffer.concat([mapImage, Buffer.from(JSON.stringify({vws: vwsData, ct: ctData}))])
        );

        const thresholds = map.entities.filter(entity => entity.type === "threshold");
        const unpassableThresholds = map.entities.filter(entity => entity.type === "unpassable_threshold");
        const ramps = map.entities.filter(entity => entity.type === "ramp");
        const curtains = map.entities.filter(entity => entity.type === "curtain");

        assert.strictEqual(thresholds.length, 1);
        assert.deepStrictEqual(thresholds[0].points, [3777, 4077, 3877, 4177]);

        assert.strictEqual(unpassableThresholds.length, 1);
        assert.deepStrictEqual(unpassableThresholds[0].points, [3577, 3977, 3587, 3987]);

        assert.strictEqual(ramps.length, 3);
        const rampByAngle = Object.fromEntries(ramps.map(ramp => [ramp.metaData.angle, ramp]));
        assert.deepStrictEqual(rampByAngle[0].points, [3377, 3777, 3477, 3777, 3477, 3877, 3377, 3877]);
        assert.strictEqual(rampByAngle[45].points.length, 8);
        assert.strictEqual(rampByAngle[90].points.length, 8);

        assert.strictEqual(curtains.length, 1);
        assert.deepStrictEqual(curtains[0].points, [3977, 4077, 3987, 4087]);
    });

    it("round-trips vws/ct annotations from the parser through the map annotations capability payload", async () => {
        const fixture = await fs.readFile(path.join(__dirname, "res/map/d9_1058_no_segments.bin"));
        const headerSize = 27;
        const {width, height} = DreameMapParser.PARSE_HEADER(fixture.subarray(0, headerSize));
        const mapImage = fixture.subarray(0, headerSize + width * height);

        const vwsData = {
            vwsl: [[5002, -7998, 6002, -8998]],
            npthrsd: [[3002, -6998, 3102, -7098]],
            ramp: [
                [1002, -4998, 2002, -5998, 0],
                [-2008, 3002, -1008, 4002, 45],
                [-4008, -2008, -3008, -1008, 90]
            ]
        };
        const ctData = {
            line: [[7002, -7998, 7102, -8098]]
        };

        const map = await DreameMapParser.PARSE(
            Buffer.concat([mapImage, Buffer.from(JSON.stringify({vws: vwsData, ct: ctData}))])
        );

        const ANNOTATION_TYPE_BY_ENTITY_TYPE = {
            "threshold": ValetudoMapAnnotation.TYPE.THRESHOLD,
            "unpassable_threshold": ValetudoMapAnnotation.TYPE.UNPASSABLE_THRESHOLD,
            "curtain": ValetudoMapAnnotation.TYPE.CURTAIN,
            "ramp": ValetudoMapAnnotation.TYPE.RAMP
        };

        const annotations = map.entities
            .filter(entity => ANNOTATION_TYPE_BY_ENTITY_TYPE[entity.type] !== undefined)
            .map(entity => {
                const points = [];
                for (let i = 0; i < entity.points.length; i += 2) {
                    points.push({x: entity.points[i], y: entity.points[i + 1]});
                }

                return new ValetudoMapAnnotation({
                    type: ANNOTATION_TYPE_BY_ENTITY_TYPE[entity.type],
                    points: points,
                    metaData: entity.metaData
                });
            });

        const sentCommands = [];
        const capability = new DreameMapAnnotationsCapability({
            robot: {
                deviceId: "did:test",
                sendCommand: async (method, params) => {
                    sentCommands.push({method: method, params: params});

                    return {
                        siid: 6,
                        aiid: 2,
                        out: [{piid: 1, value: 0}]
                    };
                },
                pollMap: () => {}
            },
            supportedAnnotationTypes: [
                ValetudoMapAnnotation.TYPE.THRESHOLD,
                ValetudoMapAnnotation.TYPE.UNPASSABLE_THRESHOLD,
                ValetudoMapAnnotation.TYPE.CURTAIN,
                ValetudoMapAnnotation.TYPE.RAMP
            ],
            miot_actions: {map_edit: {siid: 6, aiid: 2}},
            miot_properties: {mapDetails: {piid: 4}, actionResult: {piid: 1}}
        });

        await capability.setMapAnnotations(annotations);

        // One map_edit command per top-level payload key (upstream 2026.12+)
        assert.ok(sentCommands.length >= 1);

        const payload = {};
        for (const command of sentCommands) {
            Object.assign(payload, JSON.parse(command.params.in[0].value));
        }

        // Line-based types survive the round trip exactly
        assert.deepStrictEqual(payload.vws.vwsl, vwsData.vwsl);
        assert.deepStrictEqual(payload.vws.npthrsd, vwsData.npthrsd);
        assert.deepStrictEqual(payload.curtain.line, ctData.line);

        // All three vws lists are always present (firmware full-replace semantics)
        assert.ok(Array.isArray(payload.vws.vwsl));
        assert.ok(Array.isArray(payload.vws.npthrsd));
        assert.ok(Array.isArray(payload.vws.ramp));
        assert.strictEqual(payload.vws.temp, undefined);

        // Ramps: angle survives, the rectangle survives up to pixel rounding
        assert.strictEqual(payload.vws.ramp.length, 3);

        const normalizeRect = (rect) => {
            const xs = [rect[0], rect[2]].sort((a, b) => a - b);
            const ys = [rect[1], rect[3]].sort((a, b) => a - b);

            return [xs[0], ys[0], xs[1], ys[1]];
        };
        const expectedRampByAngle = Object.fromEntries(vwsData.ramp.map(r => [r[4], r]));

        for (const actualRamp of payload.vws.ramp) {
            const expectedRamp = expectedRampByAngle[actualRamp[4]];

            assert.ok(expectedRamp, `unexpected ramp angle ${actualRamp[4]}`);
            assert.strictEqual(actualRamp[4], expectedRamp[4]);

            const actualRect = normalizeRect(actualRamp);
            const expectedRect = normalizeRect(expectedRamp);

            for (let i = 0; i < 4; i++) {
                assert.ok(
                    Math.abs(actualRect[i] - expectedRect[i]) <= 15,
                    `ramp coordinate ${i} drifts more than 15 dreame units: ${actualRect[i]} vs ${expectedRect[i]}`
                );
            }
        }
    });
});
