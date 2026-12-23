const Logger = require("../../../Logger");
const MapSegmentEditCapability = require("../../../core/capabilities/MapSegmentEditCapability");

/**
 * Minimal mock for UI development: enables the segments editor route.
 * Join/split are not actually performed on the map.
 *
 * @extends MapSegmentEditCapability<import("../MockValetudoRobot")>
 */
class MockMapSegmentEditCapability extends MapSegmentEditCapability {
    async joinSegments(segmentA, segmentB) {
        Logger.debug(`Mock: joinSegments ${segmentA?.id} + ${segmentB?.id}`);
        this.robot.emitMapUpdated();
    }

    async splitSegment(segment, pA, pB) {
        Logger.debug(`Mock: splitSegment ${segment?.id}`);
        this.robot.emitMapUpdated();
    }
}

module.exports = MockMapSegmentEditCapability;
