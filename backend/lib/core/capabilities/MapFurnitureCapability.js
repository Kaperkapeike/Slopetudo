const NotImplementedError = require("../NotImplementedError");
const Quirk = require("../Quirk");
const Capability = require("./Capability");
const ExperimentalToggle = require("./ExperimentalToggle");

/**
 * Experimental capability for reading and editing vendor-specific furniture
 * on the map (e.g. Dreame furniture markers).
 *
 * Furniture is distinct from automatically detected obstacles:
 * - Furniture is manually placed/confirmed by the user
 * - Obstacles are detected by the robot's AI camera during cleaning
 *
 * This is deliberately gated behind an experimental settings toggle, as vendor
 * semantics - especially any influence of furniture markers on navigation
 * (e.g. obstacle avoidance, mop extension) - may be unconfirmed and model-dependent.
 *
 * @template {import("../ValetudoRobot")} T
 * @extends Capability<T>
 */
class MapFurnitureCapability extends Capability {
    /**
     * @param {import("../../Configuration")} config
     * @returns {boolean}
     */
    static isEnabled(config) {
        return ExperimentalToggle.isEnabled(config, MapFurnitureCapability.CONFIG_KEY);
    }

    /**
     * Replaces all furniture on the map with the given list.
     *
     * @param {Array<import("../../entities/core/ValetudoMapFurniture")>} furniture
     * @returns {Promise<void>}
     */
    async setMapFurniture(furniture) {
        throw new NotImplementedError();
    }

    /**
     * @returns {{supportedFurnitureTypes: Array<string>}}
     */
    getProperties() {
        return {
            supportedFurnitureTypes: []
        };
    }

    /**
     * Experimental settings toggle for this feature.
     *
     * @returns {Quirk}
     */
    getVisibilityQuirk() {
        return ExperimentalToggle.buildVisibilityQuirk({
            id: "furniture-management",
            title: "Furniture management",
            description: "Show and edit furniture markers on the map. " +
                "Furniture is manually placed and distinct from automatically detected obstacles. " +
                "Any influence on navigation (e.g. obstacle avoidance, mop extension) is unconfirmed and model-dependent.",
            configKey: MapFurnitureCapability.CONFIG_KEY,
            robot: this.robot,
            invalidValueError: "Invalid furniture management setting"
        });
    }

    getType() {
        return MapFurnitureCapability.TYPE;
    }
}

MapFurnitureCapability.TYPE = "MapFurnitureCapability";
MapFurnitureCapability.CONFIG_KEY = "furnitureManagementEnabled";

module.exports = MapFurnitureCapability;
