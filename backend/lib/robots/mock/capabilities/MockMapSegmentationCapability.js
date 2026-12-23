const MapSegmentationCapability = require("../../../core/capabilities/MapSegmentationCapability");

/**
 * Mock segmentation capability.
 *
 * Tracks hidden segments in memory for the synthetic mock map.
 *
 * @extends MapSegmentationCapability<import("../MockValetudoRobot")>
 */
class MockMapSegmentationCapability extends MapSegmentationCapability {
    constructor(options) {
        super(options);

        this._hiddenSegments = new Set();
    }

    /**
     * @returns {Promise<Array<import("../../../entities/core/ValetudoMapSegment")>>}
     */
    async getSegments() {
        return this.robot.state.map.getSegments();
    }

    /**
     * @param {Array<string|number>} segmentIds
     * @returns {Promise<void>}
     */
    async hideSegments(segmentIds) {
        const ids = segmentIds.map(id => parseInt(String(id))).filter(id => !isNaN(id));
        ids.forEach(id => this._hiddenSegments.add(id));
        this.robot.emitMapUpdated();
    }

    /**
     * @param {Array<string|number>} segmentIds
     * @returns {Promise<void>}
     */
    async showSegments(segmentIds) {
        const ids = segmentIds.map(id => parseInt(String(id))).filter(id => !isNaN(id));
        ids.forEach(id => this._hiddenSegments.delete(id));
        this.robot.emitMapUpdated();
    }

    /**
     * @returns {Promise<void>}
     */
    async showAllSegments() {
        this._hiddenSegments.clear();
        this.robot.emitMapUpdated();
    }

    /**
     * @returns {Array<number>}
     */
    getHiddenSegments() {
        return Array.from(this._hiddenSegments);
    }

    /**
     * @returns {import("../../../core/capabilities/MapSegmentationCapability").MapSegmentationCapabilityProperties}
     */
    getProperties() {
        return {
            iterationCount: {
                min: 1,
                max: 2
            },
            customOrderSupport: true,
            hideShowSupported: true
        };
    }

    async executeSegmentAction(segments, options) {
        await this.robot.capabilities.BasicControlCapability.start();
    }
}

module.exports = MockMapSegmentationCapability;
