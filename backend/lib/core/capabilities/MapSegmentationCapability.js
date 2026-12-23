const Capability = require("./Capability");
const NotImplementedError = require("../NotImplementedError");

/**
 * @template {import("../ValetudoRobot")} T
 * @extends Capability<T>
 */
class MapSegmentationCapability extends Capability {
    /**
     * @returns {Promise<Array<import("../../entities/core/ValetudoMapSegment")>>}
     */
    async getSegments() {
        return this.robot.state.map.getSegments();
    }

    /**
     * Could be phrased as "cleanSegments" for vacuums or "mowSegments" for lawnmowers
     *
     *
     * @param {Array<import("../../entities/core/ValetudoMapSegment")>} segments
     * @param {object} [options]
     * @param {number} [options.iterations]
     * @param {boolean} [options.customOrder]
     * @returns {Promise<void>}
     */
    async executeSegmentAction(segments, options) {
        throw new NotImplementedError();
    }

    /**
     * Hide segments/rooms from cleaning and map view.
     * The firmware expects the complete list of hidden segment IDs (full-replace).
     *
     * @param {Array<string|number>} segmentIds
     * @returns {Promise<void>}
     */
    async hideSegments(segmentIds) {
        throw new NotImplementedError();
    }

    /**
     * Show previously hidden segments/rooms again.
     *
     * @param {Array<string|number>} segmentIds
     * @returns {Promise<void>}
     */
    async showSegments(segmentIds) {
        throw new NotImplementedError();
    }

    /**
     * Show all segments (clear the complete hidden list).
     *
     * @returns {Promise<void>}
     */
    async showAllSegments() {
        throw new NotImplementedError();
    }

    /**
     * @returns {Array<number>} currently hidden segment IDs
     */
    getHiddenSegments() {
        return [];
    }

    /**
     * @returns {MapSegmentationCapabilityProperties}
     */
    getProperties() {
        return {
            iterationCount: {
                min: 1,
                max: 1
            },
            customOrderSupport: false,
            hideShowSupported: false
        };
    }

    getType() {
        return MapSegmentationCapability.TYPE;
    }
}

MapSegmentationCapability.TYPE = "MapSegmentationCapability";

module.exports = MapSegmentationCapability;

/**
 * @typedef {object} MapSegmentationCapabilityProperties
 *
 * @property {object} iterationCount
 * @property {number} iterationCount.min
 * @property {number} iterationCount.max
 * 
 * @property {boolean} customOrderSupport
 * @property {boolean} [hideShowSupported]
 */
