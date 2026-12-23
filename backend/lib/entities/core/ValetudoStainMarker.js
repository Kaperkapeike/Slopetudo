const SerializableEntity = require("../SerializableEntity");

/**
 * Represents a simulated stain/particle marker on the map.
 *
 * These markers are a Valetudo-local simulation (see MapStainMarkerCapability):
 * they are NOT sent to the robot and have no confirmed effect on cleaning.
 * They exist so the map UI can show the marker types the Dreame firmware
 * uses internally (ai_obstacle type IDs) even when no write path to the
 * firmware is confirmed.
 *
 * Simulated markers are deliberately distinct from automatically detected
 * obstacles (ai_obstacle), which are produced by the robot's AI camera.
 *
 * @class ValetudoStainMarker
 * @property {string} type - Marker type identifier (Dreame AI classifier ID as string, e.g. "139")
 * @property {Array<{x: number, y: number}>} points - Position of the marker (exactly one point for now)
 * @property {object} [metaData] - Additional data (id, vendorMapId)
 */
class ValetudoStainMarker extends SerializableEntity {
    /**
     * @param {object} options
     * @param {string} options.type
     * @param {Array<{x: number, y: number}>} options.points
     * @param {object} [options.metaData]
     */
    constructor(options) {
        super(options);

        this.type = options.type;

        if (!Array.isArray(options.points) || options.points.length !== 1) {
            throw new Error("Stain marker requires exactly one point");
        }

        this.points = options.points;
    }
}

module.exports = ValetudoStainMarker;
