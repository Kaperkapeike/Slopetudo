const DreameMapEditHelper = require("../DreameMapEditHelper");
const DreameMapParser = require("../DreameMapParser");
const MapFurnitureCapability = require("../../../core/capabilities/MapFurnitureCapability");
const ValetudoMapFurniture = require("../../../entities/core/ValetudoMapFurniture");

/**
 * Dreame implementation of the experimental map furniture capability.
 *
 * Furniture markers are edited via the MIoT MAP service (siid 23, EDIT aiid 2)
 * with a JSON payload in the MAP_DETAILS property (piid 4).
 *
 * The firmware reads the "mapfurniture_v2" field in its map edit handler
 * (build 4.3.9_1782). The write format implemented here was confirmed
 * live on a Dreame L40 Ultra (FW 4.3.9_1782).
 *
 * The read-side formats (funiture_info / ai_furniture*) are documented in the
 * dreame-vacuum reference implementation (Tasshack/dreame-vacuum).
 *
 * Because the feature is model-specific, this capability is gated behind the
 * experimental "Furniture management" toggle (default: off).
 *
 * Furniture is distinct from automatically detected obstacles (ai_obstacle):
 * - Furniture is manually placed/confirmed by the user
 * - Obstacles are detected by the robot's AI camera during cleaning
 *
 * @extends MapFurnitureCapability<import("../DreameValetudoRobot")>
 */
class DreameMapFurnitureCapability extends MapFurnitureCapability {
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
     *
     * @param {Array<string>} [options.supportedFurnitureTypes]
     */
    constructor(options) {
        super(options);

        this.miot_actions = options.miot_actions;
        this.miot_properties = options.miot_properties;
        this.supportedFurnitureTypes = options.supportedFurnitureTypes ?? Object.values(ValetudoMapFurniture.TYPE);
    }

    getProperties() {
        return {
            supportedFurnitureTypes: this.supportedFurnitureTypes
        };
    }

    /**
     * Replaces all furniture on the map with the given list.
     *
     * The payload uses the "mapfurniture_v2" key as read by the firmware's map edit handler.
     * Each entry follows the funiture_info format (Format 1) with a stable ID:
     *   [furniture_id, type, segment_id, width, height, unused,
     *    center_x, center_y, unused, angle, unused, scale, size_type]
     *
     * @param {Array<import("../../../entities/core/ValetudoMapFurniture")>} furniture
     * @returns {Promise<void>}
     */
    async setMapFurniture(furniture) {
        const furnitureEntries = [];

        for (let i = 0; i < furniture.length; i++) {
            const item = furniture[i];

            // Calculate center and dimensions from the corner points
            const xs = item.points.map(p => p.x);
            const ys = item.points.map(p => p.y);
            const minX = Math.min(...xs);
            const maxX = Math.max(...xs);
            const minY = Math.min(...ys);
            const maxY = Math.max(...ys);

            const centerX = (minX + maxX) / 2;
            const centerY = (minY + maxY) / 2;

            // Convert to Dreame coordinates
            const dreameCenter = DreameMapParser.CONVERT_TO_DREAME_COORDINATES(centerX, centerY);
            const dreameCorner = DreameMapParser.CONVERT_TO_DREAME_COORDINATES(minX, minY);
            const dreameWidth = Math.abs(dreameCenter.x - dreameCorner.x) * 2;
            const dreameHeight = Math.abs(dreameCenter.y - dreameCorner.y) * 2;

            // Get the Dreame type ID from the furniture type string
            const typeId = ValetudoMapFurniture.DREAME_TYPE_ID_REVERSE_MAP[item.type] ??
                ValetudoMapFurniture.DREAME_TYPE_ID_REVERSE_MAP[item.metaData?.furnitureType] ??
                0;

            // Convert angle back to Dreame format
            const angle = item.metaData?.angle !== undefined ?
                this.convertAngleToDreame(item.metaData.angle) :
                0;

            const furnitureId = item.metaData?.id !== undefined && !isNaN(parseInt(item.metaData.id, 10)) ?
                parseInt(item.metaData.id, 10) :
                i + 1;

            const segmentId = item.metaData?.segmentId ?? 0;
            const scale = item.metaData?.scale ?? 1.0;
            const sizeType = item.metaData?.sizeType ?? 0;

            // Wire format, live-verified on the L40 (FW 4.3.9_1782):
            // mapfurniture_v2 is an array of arrays, each with 15 fields:
            //   [0-5]:  6x int     (id, type, segment_id, width, height, unused)
            //   [6-12]: 7x double  (center_x, center_y, unused, angle, unused, scale, unused)
            //   [13]:   int        (size_type)
            //   [14]:   int/bool   (flag)
            furnitureEntries.push([
                furnitureId,          // [0] int: furniture_id
                typeId,               // [1] int: type
                segmentId,            // [2] int: segment_id
                Math.round(dreameWidth),  // [3] int: width
                Math.round(dreameHeight), // [4] int: height
                0,                    // [5] int: unused
                dreameCenter.x,       // [6] double: center_x
                dreameCenter.y,       // [7] double: center_y
                0,                    // [8] double: unused
                angle,                // [9] double: angle
                0,                    // [10] double: unused
                scale,                // [11] double: scale
                0,                    // [12] double: unused (extra field in mapfurniture_v2)
                sizeType,             // [13] int: size_type
                0                     // [14] int/bool: flag (extra field in mapfurniture_v2)
            ]);
        }

        // Send with multiple key names to maximize compatibility.
        // The firmware's map edit handler accepts "mapfurniture_v2"; the map
        // payload may also carry the same entries as "furniture_info" (correct
        // spelling) or "funiture_info" (typo). We send all three to maximize
        // the chance of acceptance.
        const payload = {
            mapfurniture_v2: furnitureEntries,
            furniture_info: furnitureEntries,
            funiture_info: furnitureEntries
        };

        const vendorMapId = this.robot.state.map?.metaData?.vendorMapId;
        if (vendorMapId !== undefined) {
            payload.mapid = vendorMapId;
        }

        await DreameMapEditHelper.sendMapEdit({
            robot: this.robot,
            miot_actions: this.miot_actions,
            miot_properties: this.miot_properties,
            payload: payload,
            actionPhrase: "saving map furniture",
            invalidResponseMessage: "Invalid response while saving map furniture."
        });
    }

    /**
     * Converts a Valetudo angle back to the Dreame angle format.
     * This is the inverse of DreameMapParser.CONVERT_ANGLE_TO_VALETUDO.
     *
     * @param {number} valetudoAngle
     * @returns {number}
     */
    convertAngleToDreame(valetudoAngle) {
        // CONVERT_ANGLE_TO_VALETUDO: ((angle < 180 ? 180 - angle : 360 - angle + 180) + 270) % 360
        // Inverse: reverse the operations
        let angle = (valetudoAngle - 270 + 360) % 360;
        if (angle > 180) {
            angle = 360 - angle + 180;
        } else {
            angle = 180 - angle;
        }
        return ((angle % 360) + 360) % 360;
    }
}

module.exports = DreameMapFurnitureCapability;
