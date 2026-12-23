const SerializableEntity = require("../SerializableEntity");

// noinspection JSCheckFunctionSignatures
class ValetudoMapSegment extends SerializableEntity {
    /**
     *
     * @param {object} options
     * @param {string} options.id
     * @param {string} [options.name]
     * @param {import("../map/MapLayer").MapLayerMaterial} [options.material]
     * @param {number} [options.type] Vendor-specific segment type (e.g. dreame room type from seg_inf.type)
     * @param {number} [options.index] Per-type index of the segment (e.g. dreame seg_inf.index, distinguishes "Kitchen" from "Kitchen 2")
     * @param {object} [options.metaData]
     */
    constructor(options) {
        super(options);

        this.id = options.id;
        this.name = options.name;
        this.material = options.material;
        this.type = options.type;
        this.index = options.index;
    }
}

module.exports = ValetudoMapSegment;
