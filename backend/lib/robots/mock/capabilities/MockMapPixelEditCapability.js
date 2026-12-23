const DreameMapPixelEditCapability = require("../../dreame/capabilities/DreameMapPixelEditCapability");

/**
 * Mock implementation of MapPixelEditCapability for local UI development.
 *
 * Reuses the Dreame implementation (which is file-based and robot-agnostic)
 * but targets a configurable local file copy via
 * robot.implementationSpecificConfig.mapFilePath — never real robot data.
 *
 * @extends DreameMapPixelEditCapability<import("../MockValetudoRobot")>
 */
class MockMapPixelEditCapability extends DreameMapPixelEditCapability {
    /**
     * @param {object} options
     * @param {import("../MockValetudoRobot")} options.robot
     */
    constructor(options) {
        super(options);
    }
}

module.exports = MockMapPixelEditCapability;
