const NotImplementedError = require("../NotImplementedError");
const Quirk = require("../Quirk");
const Capability = require("./Capability");
const ExperimentalToggle = require("./ExperimentalToggle");

/**
 * Experimental capability for reading and editing vendor-specific structural
 * map elements detected by the robot's sensors (e.g. Dreame LIDAR-detected
 * walls and doors reported via "walls_info").
 *
 * These are distinct from user-drawn virtual walls (vw.line) and restricted
 * zones (vw.rect, vw.mop):
 * - Detected walls/doors are physical structures recognized during mapping
 * - Virtual walls/zones are user-drawn barriers that influence navigation
 *
 * This is deliberately gated behind an experimental settings toggle, as vendor
 * semantics - especially write formats and persistence across re-mapping - may
 * be unconfirmed and model-dependent.
 *
 * @template {import("../ValetudoRobot")} T
 * @extends Capability<T>
 */
class MapStructureEditCapability extends Capability {
    /**
     * @param {import("../../Configuration")} config
     * @returns {boolean}
     */
    static isEnabled(config) {
        return ExperimentalToggle.isEnabled(config, MapStructureEditCapability.CONFIG_KEY);
    }

    /**
     * Replaces all sensor-detected walls on the map with the given list.
     *
     * @param {Array<import("../../entities/map/entities/LineMapEntity")>} walls
     * @returns {Promise<void>}
     */
    async setDetectedWalls(walls) {
        throw new NotImplementedError();
    }

    /**
     * Replaces all sensor-detected doors on the map with the given list.
     *
     * @param {Array<import("../../entities/map/entities/LineMapEntity")>} doors
     * @returns {Promise<void>}
     */
    async setDetectedDoors(doors) {
        throw new NotImplementedError();
    }

    /**
     * @returns {{supportedWallTypes: Array<number>, supportedDoorTypes: Array<number>}}
     */
    getProperties() {
        return {
            supportedWallTypes: [],
            supportedDoorTypes: []
        };
    }

    /**
     * Experimental settings toggle for this feature.
     *
     * @returns {Quirk}
     */
    getVisibilityQuirk() {
        return ExperimentalToggle.buildVisibilityQuirk({
            id: "map-structure-edit",
            title: "Map structure editing",
            description: "Show and edit sensor-detected walls and doors on the map. " +
                "These are physical structures recognized during mapping, distinct from user-drawn virtual walls. " +
                "Write formats and persistence across re-mapping are unconfirmed and model-dependent.",
            configKey: MapStructureEditCapability.CONFIG_KEY,
            robot: this.robot,
            invalidValueError: "Invalid map structure edit setting"
        });
    }

    getType() {
        return MapStructureEditCapability.TYPE;
    }
}

MapStructureEditCapability.TYPE = "MapStructureEditCapability";

MapStructureEditCapability.CONFIG_KEY = "mapStructureEditEnabled";

module.exports = MapStructureEditCapability;
