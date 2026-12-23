const Capability = require("./Capability");
const NotImplementedError = require("../NotImplementedError");

/**
 * Capability for reading and editing manually placed carpets on the map.
 *
 * Carpets are distinct from automatically detected carpets: they are placed
 * by the user and intentionally influence cleaning behavior (e.g. mop
 * lifting on Dreame vacuums).
 *
 * @template {import("../ValetudoRobot")} T
 * @extends Capability<T>
 */
class MapCarpetCapability extends Capability {
    /**
     * Replaces all manually placed carpets on the map with the given list.
     *
     * No-carpet zones (vendor "nocpt" / "deleted carpets") are not part of
     * this list and are left untouched.
     *
     * @param {Array<import("../../entities/core/ValetudoMapCarpet")>} carpets
     * @returns {Promise<void>}
     */
    async setMapCarpets(carpets) {
        throw new NotImplementedError();
    }

    /**
     * @returns {{supportedShapes: Array<string>}}
     */
    getProperties() {
        return {
            supportedShapes: ["rectangle", "ellipse"]
        };
    }

    getType() {
        return MapCarpetCapability.TYPE;
    }
}

MapCarpetCapability.TYPE = "MapCarpetCapability";

module.exports = MapCarpetCapability;
