const DreameMapEditHelper = require("../DreameMapEditHelper");
const MapCarpetCapability = require("../../../core/capabilities/MapCarpetCapability");

/**
 * Dreame implementation of the map carpet capability.
 *
 * Manual carpets are edited via the MIoT MAP service (siid 6, EDIT aiid 2)
 * with a JSON payload in the MAP_DETAILS property (piid 4):
 *   {"cpt": {"addcpt": [[x1, y1, x2, y2, (id), (ellipse)], ...]}}
 *
 * The firmware reads the "cpt" object in its map edit handler
 * (build 4.3.9_1782). The map payload reports the stored entries
 * back under vw.addcpt as
 *   [x1, y1, x2, y2, id, ellipse, carpet_type]
 * with the firmware appending the default carpet_type 7 and serializing
 * coordinates as floats.
 *
 * Entry format (verified live on FW 4.3.9_1782):
 *   [x1, y1, x2, y2]             rectangle without id
 *   [x1, y1, x2, y2, id]         rectangle with id
 *   [x1, y1, x2, y2, id, 1]      ellipse (round carpet) inscribed in the bbox
 *
 * The payload always contains the complete list (full-replace semantics,
 * same as virtual restrictions). Carpet types are not part of this payload;
 * they are set separately via the "carpetmaterial" object.
 *
 * @extends MapCarpetCapability<import("../DreameValetudoRobot")>
 */
class DreameMapCarpetCapability extends MapCarpetCapability {
    /**
     * @param {object} options
     * @param {import("../DreameValetudoRobot")} options.robot
     *
     * @param {object} options.miot_actions
     * @param {object} options.miot_actions.map_edit
     * @param {number} options.miot_actions.map_edit.siid
     * @param {object} options.miot_actions.map_edit.aiid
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
     * Replaces all manually placed carpets on the map with the given list.
     *
     * @param {Array<import("../../../entities/core/ValetudoMapCarpet")>} carpets
     * @returns {Promise<void>}
     */
    async setMapCarpets(carpets) {
        // Assign ids to new carpets (firmware id assignment is not reliably
        // reflected in the map payload, so we manage ids ourselves)
        let maxId = 0;

        for (const carpet of carpets) {
            const id = parseInt(carpet.metaData?.id, 10);

            if (!isNaN(id) && id > maxId) {
                maxId = id;
            }
        }

        const entries = carpets.map(carpet => {
            const xs = carpet.points.map(p => p.x);
            const ys = carpet.points.map(p => p.y);

            const [x1, y1, x2, y2] = DreameMapEditHelper.CONVERT_TO_DREAME_LINE(
                {x: Math.min(...xs), y: Math.min(...ys)},
                {x: Math.max(...xs), y: Math.max(...ys)}
            );

            let id = parseInt(carpet.metaData?.id, 10);

            if (isNaN(id)) {
                id = ++maxId;
            }

            const entry = [x1, y1, x2, y2, id];

            if (carpet.metaData?.ellipse === true) {
                entry.push(1);
            }

            return entry;
        });

        await DreameMapEditHelper.sendMapEdit({
            robot: this.robot,
            miot_actions: this.miot_actions,
            miot_properties: this.miot_properties,
            payload: {cpt: {addcpt: entries}},
            actionPhrase: "saving carpets",
            errorMessages: {
                10: "Cannot save temporary carpets. A persistent map exists.",
                11: "Cannot save carpets. No persistent map exists. Let the robot do a full clean before saving carpets."
            },
            invalidResponseMessage: "Received invalid response while saving carpets."
        });
    }
}

module.exports = DreameMapCarpetCapability;
