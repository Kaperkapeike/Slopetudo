const SerializableEntity = require("../SerializableEntity");

/**
 * Represents a piece of furniture on the map with position, size, rotation and type.
 *
 * Furniture is distinct from automatically detected obstacles (ai_obstacle):
 * - Furniture is manually placed/confirmed by the user via the vendor app
 * - Obstacles are detected by the robot's AI camera during cleaning
 *
 * @class ValetudoMapFurniture
 * @property {string} type - Furniture type identifier (vendor-specific)
 * @property {Array<{x: number, y: number}>} points - Corner points of the furniture bounding box
 * @property {object} [metaData] - Additional vendor-specific data (id, angle, etc.)
 */
class ValetudoMapFurniture extends SerializableEntity {
    /**
     * @param {object} options
     * @param {string} options.type
     * @param {Array<{x: number, y: number}>} options.points
     * @param {object} [options.metaData]
     */
    constructor(options) {
        super(options);

        this.type = options.type;

        if (!Array.isArray(options.points) || options.points.length < 2) {
            throw new Error("Furniture requires at least 2 points");
        }

        this.points = options.points;
    }
}

/**
 * Furniture type identifiers based on the Dreame AI classifier IDs.
 * These match the firmware strings of build 4.3.9_1782.
 *
 * @typedef {string} ValetudoMapFurnitureType
 */
ValetudoMapFurniture.TYPE = Object.freeze({
    BEDSIDE_TABLE: "bedside_table",
    WALL_AIR_CONDITIONER: "wall_air_conditioning",
    CHAIR: "chair",
    SOFA: "sofa",
    END_TABLE: "end_table",
    TV_MONITOR: "tvmonitor",
    TV_CABINET: "tv_cabinet",
    DINING_TABLE: "dining_table",
    RANGE_HOOD: "range_hood",
    CUPBOARD: "cupboard",
    GAS_WATER_HEATER: "gas_water_heater",
    TOILET: "toilet",
    SHOWER_HEAD: "showerhead",
    ELECTRIC_WATER_HEATER: "electric_water_heater",
    REFRIGERATOR: "refrigerator",
    WASHER_DRYER: "washer_dryer",
    DOOR: "door",
    BLACK_DESK_LEG: "black_desk_leg",
    FURNITURE_LEG: "furniture_leg",
    FURNITURE_LEG_BLACK: "furniture_leg_black",
    FURNITURE_LEG_BAR: "furniture_leg_bar",
});

/**
 * Maps Dreame AI classifier IDs to furniture type identifiers.
 * Based on the firmware strings of build 4.3.9_1782 and DreameConst.AI_CLASSIFIER_IDS.
 */
ValetudoMapFurniture.DREAME_TYPE_ID_MAP = Object.freeze({
    1: ValetudoMapFurniture.TYPE.BEDSIDE_TABLE,
    2: ValetudoMapFurniture.TYPE.WALL_AIR_CONDITIONER,
    3: ValetudoMapFurniture.TYPE.CHAIR,
    4: ValetudoMapFurniture.TYPE.SOFA,
    5: ValetudoMapFurniture.TYPE.END_TABLE,
    6: ValetudoMapFurniture.TYPE.TV_MONITOR,
    7: ValetudoMapFurniture.TYPE.TV_CABINET,
    8: ValetudoMapFurniture.TYPE.DINING_TABLE,
    9: ValetudoMapFurniture.TYPE.RANGE_HOOD,
    10: ValetudoMapFurniture.TYPE.CUPBOARD,
    11: ValetudoMapFurniture.TYPE.GAS_WATER_HEATER,
    12: ValetudoMapFurniture.TYPE.TOILET,
    13: ValetudoMapFurniture.TYPE.SHOWER_HEAD,
    14: ValetudoMapFurniture.TYPE.ELECTRIC_WATER_HEATER,
    15: ValetudoMapFurniture.TYPE.REFRIGERATOR,
    16: ValetudoMapFurniture.TYPE.WASHER_DRYER,
    143: ValetudoMapFurniture.TYPE.BLACK_DESK_LEG,
    159: ValetudoMapFurniture.TYPE.FURNITURE_LEG,
    160: ValetudoMapFurniture.TYPE.FURNITURE_LEG_BLACK,
    201: ValetudoMapFurniture.TYPE.FURNITURE_LEG_BAR,
});

/**
 * Reverse mapping: furniture type identifier to Dreame AI classifier ID.
 */
ValetudoMapFurniture.DREAME_TYPE_ID_REVERSE_MAP = Object.freeze(
    Object.fromEntries(
        Object.entries(ValetudoMapFurniture.DREAME_TYPE_ID_MAP).map(([id, type]) => [type, parseInt(id, 10)])
    )
);

module.exports = ValetudoMapFurniture;
