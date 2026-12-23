const SerializableEntity = require("../SerializableEntity");

/**
 * Represents a manually placed carpet on the map.
 *
 * Carpets are manually placed/confirmed by the user (distinct from
 * auto-detected carpets, which the firmware reports via carpet_info /
 * carpet_polygon). They influence cleaning behavior (e.g. mop lifting),
 * which is their intended purpose.
 *
 * @class ValetudoMapCarpet
 * @property {Array<{x: number, y: number}>} points - Corner points of the carpet bounding box
 * @property {object} [metaData] - Additional data:
 *   - id: vendor carpet id (preserved on round-trips)
 *   - ellipse: true for round carpets (ellipse inscribed in the bounding box)
 *   - carpetType: vendor carpet type (e.g. 5/6/7/8 on Dreame)
 *   - noCarpet: true for user-marked no-carpet zones (vw.nocpt, read-only here)
 */
class ValetudoMapCarpet extends SerializableEntity {
    /**
     * @param {object} options
     * @param {Array<{x: number, y: number}>} options.points
     * @param {object} [options.metaData]
     */
    constructor(options) {
        super(options);

        if (!Array.isArray(options.points) || options.points.length < 2) {
            throw new Error("Carpet requires at least 2 points");
        }

        this.points = options.points;
    }
}

module.exports = ValetudoMapCarpet;
