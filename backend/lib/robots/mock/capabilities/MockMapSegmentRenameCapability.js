const Logger = require("../../../Logger");
const MapSegmentRenameCapability = require("../../../core/capabilities/MapSegmentRenameCapability");

/**
 * Minimal mock for UI development: enables the segments editor route.
 *
 * @extends MapSegmentRenameCapability<import("../MockValetudoRobot")>
 */
class MockMapSegmentRenameCapability extends MapSegmentRenameCapability {
    async renameSegment(segment, name) {
        Logger.debug(`Mock: renameSegment ${segment?.id} -> ${name}`);
        this.robot.emitMapUpdated();
    }
}

module.exports = MockMapSegmentRenameCapability;
