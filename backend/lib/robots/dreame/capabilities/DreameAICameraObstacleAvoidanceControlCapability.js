const DreameMiotServices = require("../DreameMiotServices");
const DreameUtils = require("../DreameUtils");
const ObstacleAvoidanceControlCapability = require("../../../core/capabilities/ObstacleAvoidanceControlCapability");

/**
 * @extends ObstacleAvoidanceControlCapability<import("../DreameValetudoRobot")>
 */
class DreameAICameraObstacleAvoidanceControlCapability extends ObstacleAvoidanceControlCapability {

    /**
     * @param {object} options
     * @param {import("../DreameValetudoRobot")} options.robot
     */
    constructor(options) {
        super(options);

        this.siid = DreameMiotServices["GEN2"].VACUUM_2.SIID;
        this.piid = DreameMiotServices["GEN2"].VACUUM_2.PROPERTIES.AI_CAMERA_SETTINGS.PIID;
    }

    /**
     * @returns {Promise<boolean>}
     */
    async isEnabled() {
        const res = await this.robot.miotHelper.readProperty(this.siid, this.piid);
        const deserializedRes = DreameUtils.DESERIALIZE_AI_SETTINGS(res);

        return deserializedRes.obstacleDetection;
    }

    /**
     * @returns {Promise<void>}
     */
    async enable() {
        await this.robot.miotHelper.updateAICameraSettings(this.siid, this.piid, current => {
            const settings = DreameUtils.DESERIALIZE_AI_SETTINGS(current);
            settings.obstacleDetection = true;
            return DreameUtils.SERIALIZE_AI_SETTINGS(settings, current);
        });
    }

    /**
     * @returns {Promise<void>}
     */
    async disable() {
        await this.robot.miotHelper.updateAICameraSettings(this.siid, this.piid, current => {
            const settings = DreameUtils.DESERIALIZE_AI_SETTINGS(current);
            settings.obstacleDetection = false;
            return DreameUtils.SERIALIZE_AI_SETTINGS(settings, current);
        });
    }
}

module.exports = DreameAICameraObstacleAvoidanceControlCapability;
