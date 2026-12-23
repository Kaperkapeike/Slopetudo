const DreameMapEditHelper = require("../DreameMapEditHelper");
const DreameMapParser = require("../DreameMapParser");
const MapStructureEditCapability = require("../../../core/capabilities/MapStructureEditCapability");

/**
 * Dreame implementation of the experimental map structure edit capability.
 *
 * Sensor-detected walls and doors are read from the map payload under
 * "walls_info" (see DreameMapParser.PARSE_WALLS_INFO). The write path uses
 * the MIoT MAP service (siid 6, EDIT aiid 2) with a JSON payload in the
 * MAP_DETAILS property (piid 4).
 *
 * Firmware behavior (firmware 4.3.9_1782):
 * - "wallInfoV3" is read as an array and relates to the "walls_info"
 *   read format (including the "fixVersion", "version_flag" and "storeys"
 *   fields).
 * - "doorInfoV3" is read as an array of 8-int arrays; the firmware builds
 *   JSON with "door_type", "door_id", "door_status", "beg_pt_x", "beg_pt_y",
 *   "end_pt_x", "end_pt_y".
 * - "mapwall" is read as an array of 5-int arrays, structurally close to
 *   "mapfurniture_v2" (user-placed markers rather than sensor-detected
 *   structure).
 *
 * The exact write semantics (full-replace vs. incremental, persistence across
 * re-mapping, wall type values) are NOT verified against a live device.
 * This capability is therefore gated behind the experimental
 * "Map structure editing" toggle (default: off).
 *
 * @extends MapStructureEditCapability<import("../DreameValetudoRobot")>
 */
class DreameMapStructureEditCapability extends MapStructureEditCapability {
    /**
     * @param {object} options
     * @param {import("../DreameValetudoRobot")} options.robot
     *
     * @param {object} options.miot_actions
     * @param {object} options.miot_actions.map_edit
     * @param {number} options.miot_actions.map_edit.siid
     * @param {number} options.miot_actions.map_edit.aiid
     *
     * @param {object} options.miot_properties
     * @param {object} options.miot_properties.mapDetails
     * @param {number} options.miot_properties.mapDetails.piid
     * @param {object} options.miot_properties.actionResult
     * @param {number} options.miot_properties.actionResult.piid
     */
    constructor(options) {
        super(options);

        this.miot_actions = options.miot_actions;
        this.miot_properties = options.miot_properties;
    }

    /**
     * Replaces all sensor-detected walls on the map with the given list.
     *
     * The payload round-trips the walls_info read format via "wallInfoV3".
     * Walls are grouped by their room association from the original
     * walls_info data. Walls without room metadata are placed in a
     * synthetic default room.
     *
     * @param {Array<import("../../../entities/map/entities/LineMapEntity")>} walls
     * @returns {Promise<void>}
     */
    async setDetectedWalls(walls) {
        // Group walls by roomId from metadata
        const roomsById = new Map();

        for (const wall of walls) {
            if (wall.type !== "detected_wall") {
                continue;
            }

            const roomId = wall.metaData?.roomId ?? 0;
            const floorType = wall.metaData?.floorType ?? 0;

            if (!roomsById.has(roomId)) {
                roomsById.set(roomId, {
                    room_id: roomId,
                    floor_type: floorType,
                    walls: []
                });
            }

            // Convert Valetudo coordinates back to Dreame coordinates
            const pA = DreameMapParser.CONVERT_TO_DREAME_COORDINATES(wall.points[0], wall.points[1]);
            const pB = DreameMapParser.CONVERT_TO_DREAME_COORDINATES(wall.points[2], wall.points[3]);

            roomsById.get(roomId).walls.push({
                type: wall.metaData?.wallType ?? 0,
                beg_pt_x: Math.round(pA.x),
                beg_pt_y: Math.round(pA.y),
                end_pt_x: Math.round(pB.x),
                end_pt_y: Math.round(pB.y),
                normal_x: wall.metaData?.normalX ?? 0.0,
                normal_y: wall.metaData?.normalY ?? 0.0
            });
        }

        const payload = {
            wallInfoV3: [
                {
                    fixVersion: 3,
                    version_flag: 3,
                    storeys: [
                        {
                            rooms: Array.from(roomsById.values())
                        }
                    ]
                }
            ]
        };

        await this.sendMapEdit(payload, "walls");
    }

    /**
     * Replaces all sensor-detected doors on the map with the given list.
     *
     * The payload uses "doorInfoV3" with 8-int arrays:
     *   [door_type, door_id, nei_door_id, door_status, beg_x, beg_y, end_x, end_y]
     *
     * @param {Array<import("../../../entities/map/entities/LineMapEntity")>} doors
     * @returns {Promise<void>}
     */
    async setDetectedDoors(doors) {
        const entries = doors
            .filter(door => door.type === "door")
            .map(door => {
                const pA = DreameMapParser.CONVERT_TO_DREAME_COORDINATES(door.points[0], door.points[1]);
                const pB = DreameMapParser.CONVERT_TO_DREAME_COORDINATES(door.points[2], door.points[3]);

                return [
                    door.metaData?.doorType ?? 0,
                    door.metaData?.doorId ?? 0,
                    door.metaData?.neighborDoorId ?? 0,
                    door.metaData?.doorStatus ?? 0,
                    Math.round(pA.x),
                    Math.round(pA.y),
                    Math.round(pB.x),
                    Math.round(pB.y)
                ];
            });

        const payload = {
            doorInfoV3: entries
        };

        await this.sendMapEdit(payload, "doors");
    }

    /**
     * Sends a map edit command and handles the firmware response.
     *
     * @param {object} payload
     * @param {string} description
     * @returns {Promise<void>}
     * @private
     */
    async sendMapEdit(payload, description) {
        await DreameMapEditHelper.sendMapEdit({
            robot: this.robot,
            miot_actions: this.miot_actions,
            miot_properties: this.miot_properties,
            payload: payload,
            actionPhrase: "saving " + description,
            errorMessages: {
                10: `Cannot save temporary ${description}. A persistent map exists.`,
                11: `Cannot save ${description}. No persistent map exists. Let the robot do a full clean before saving.`
            },
            invalidResponseMessage: `Received invalid response while saving ${description}.`
        });
    }

    getProperties() {
        return {
            supportedWallTypes: [0, 1],
            supportedDoorTypes: [0]
        };
    }
}

module.exports = DreameMapStructureEditCapability;
