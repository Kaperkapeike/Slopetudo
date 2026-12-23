const RobotFirmwareError = require("../../core/RobotFirmwareError");
const DreameMapParser = require("./DreameMapParser");

/**
 * Shared helper for Dreame map edit writes.
 *
 * Every map editing capability writes through the MIoT MAP service action
 * (the firmware's map edit action, e.g. siid 6, aiid 2) with a JSON payload in the MAP_DETAILS
 * property (piid 4) and receives the result in the ACTION_RESULT property.
 * The action call, the response envelope check, the firmware error code
 * table (0 ok, 10 temporary map, 11 no persistent map) and the map refresh
 * were previously duplicated in every writer. This helper is the single
 * implementation of that flow.
 *
 * The full-replace semantics of the individual map edit objects (vw, cpt,
 * vws, curtain, msr, dsr, nsr, nsm, ...) are unchanged: callers still build
 * and send the complete list for their object type.
 */
class DreameMapEditHelper {
    /**
     * @param {object} options
     * @param {import("./DreameValetudoRobot")} options.robot
     * @param {object} options.miot_actions
     * @param {object} options.miot_actions.map_edit
     * @param {number} options.miot_actions.map_edit.siid
     * @param {number} options.miot_actions.map_edit.aiid
     * @param {object} options.miot_properties
     * @param {object} options.miot_properties.mapDetails
     * @param {number} options.miot_properties.mapDetails.piid
     * @param {object} options.miot_properties.actionResult
     * @param {number} options.miot_properties.actionResult.piid
     * @param {object} options.payload the map edit payload, serialized with JSON.stringify
     * @param {string} options.actionPhrase used in the default error message,
     *        e.g. "saving carpets" or "setting segment type"
     * @param {Object<number, string>} [options.errorMessages] firmware result codes
     *        with a dedicated error message (e.g. 10/11 for the persistent map checks)
     * @param {string} [options.invalidResponseMessage] thrown when the response
     *        envelope is invalid. When omitted, an invalid response is silently
     *        ignored, matching the upstream writers.
     * @param {number} [options.timeout=5000]
     * @returns {Promise<void>}
     */
    static async sendMapEdit(options) {
        const res = await options.robot.sendCommand("action",
            {
                did: options.robot.deviceId,
                siid: options.miot_actions.map_edit.siid,
                aiid: options.miot_actions.map_edit.aiid,
                in: [
                    {
                        piid: options.miot_properties.mapDetails.piid,
                        value: JSON.stringify(options.payload)
                    }
                ]
            },
            {timeout: options.timeout ?? 5000}
        );

        if (
            res && res.siid === options.miot_actions.map_edit.siid &&
            res.aiid === options.miot_actions.map_edit.aiid &&
            Array.isArray(res.out) && res.out.length === 1 &&
            res.out[0].piid === options.miot_properties.actionResult.piid
        ) {
            switch (res.out[0].value) {
                case 0:
                    options.robot.pollMap();
                    return;
                default: {
                    const message = options.errorMessages?.[res.out[0].value];

                    if (message !== undefined) {
                        throw new RobotFirmwareError(message);
                    }

                    throw new RobotFirmwareError("Got error " + res.out[0].value + " while " + options.actionPhrase + ".");
                }
            }
        }

        if (options.invalidResponseMessage !== undefined) {
            throw new RobotFirmwareError(options.invalidResponseMessage);
        }
    }
}

/**
 * Converts a line given by two endpoints in Valetudo coordinates to the
 * integer Dreame format [x1, y1, x2, y2]. The endpoint order is preserved;
 * rounding follows the firmware's map edit writers, which parse vws/curtain/cpt
 * elements strictly as integer arrays (live-verified on the L40, issues
 * #5 and #20).
 *
 * Slopetudo addition, deliberately kept out of the upstream DreameMapParser
 * so upstream files stay untouched.
 *
 * @param {{x: number, y: number}} pA
 * @param {{x: number, y: number}} pB
 * @returns {Array<number>}
 */
DreameMapEditHelper.CONVERT_TO_DREAME_LINE = function(pA, pB) {
    const dA = DreameMapParser.CONVERT_TO_DREAME_COORDINATES(pA.x, pA.y);
    const dB = DreameMapParser.CONVERT_TO_DREAME_COORDINATES(pB.x, pB.y);

    return [
        Math.round(dA.x),
        Math.round(dA.y),
        Math.round(dB.x),
        Math.round(dB.y)
    ];
};

/**
 * Converts an axis-aligned bbox given by two opposite corners in Valetudo
 * coordinates to the sorted integer Dreame bbox [minX, minY, maxX, maxY].
 *
 * @param {{x: number, y: number}} pA
 * @param {{x: number, y: number}} pB
 * @returns {Array<number>}
 */
DreameMapEditHelper.CONVERT_TO_DREAME_BBOX = function(pA, pB) {
    const line = DreameMapEditHelper.CONVERT_TO_DREAME_LINE(pA, pB);

    return [
        Math.min(line[0], line[2]),
        Math.min(line[1], line[3]),
        Math.max(line[0], line[2]),
        Math.max(line[1], line[3])
    ];
};

module.exports = DreameMapEditHelper;
