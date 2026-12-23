const NotImplementedError = require("../NotImplementedError");
const Quirk = require("../Quirk");
const Capability = require("./Capability");
const ExperimentalToggle = require("./ExperimentalToggle");

/**
 * Experimental capability for reading and editing vendor-specific segment types
 * (e.g. dreame room types such as kitchen or bathroom).
 *
 * This is deliberately gated behind an experimental settings toggle, as vendor
 * semantics - especially any influence of the segment type on cleaning behavior
 * (e.g. CleanGenius suction levels) - may be unconfirmed and model-dependent.
 *
 * @template {import("../ValetudoRobot")} T
 * @extends Capability<T>
 */
class MapSegmentTypeCapability extends Capability {
    /**
     * @param {import("../../Configuration")} config
     * @returns {boolean}
     */
    static isEnabled(config) {
        return ExperimentalToggle.isEnabled(config, MapSegmentTypeCapability.CONFIG_KEY);
    }

    /**
     * @param {import("../../entities/core/ValetudoMapSegment")} segment
     * @param {number} type
     * @returns {Promise<void>}
     */
    async setSegmentType(segment, type) {
        throw new NotImplementedError();
    }

    /**
     * @returns {{supportedTypes: Array<{value: number, label: string}>, cleaningProfilesSupported?: boolean}}
     */
    getProperties() {
        return {
            supportedTypes: []
        };
    }

    /**
     * Experimental settings toggle for this feature. Mirrors the pattern used by
     * CleaningStrategyCapability for CleanGenius visibility.
     *
     * @returns {Quirk}
     */
    getVisibilityQuirk() {
        return ExperimentalToggle.buildVisibilityQuirk({
            id: "room-type-management",
            title: "Room settings",
            description: "Edit room types and, on supported robots, cleaning profiles and cleaning order in Segment Management.",
            configKey: MapSegmentTypeCapability.CONFIG_KEY,
            robot: this.robot,
            invalidValueError: "Invalid room type management setting"
        });
    }

    getType() {
        return MapSegmentTypeCapability.TYPE;
    }
}

MapSegmentTypeCapability.TYPE = "MapSegmentTypeCapability";

MapSegmentTypeCapability.CONFIG_KEY = "roomTypeManagementEnabled";

module.exports = MapSegmentTypeCapability;
