const DreameMapEditHelper = require("../DreameMapEditHelper");
const MapSegmentTypeCapability = require("../../../core/capabilities/MapSegmentTypeCapability");
const DreameRoomCleaningProfiles = require("./DreameRoomCleaningProfiles");

/**
 * Dreame implementation of the experimental segment type capability.
 *
 * Room types are stored by the firmware per map segment (seg_inf.type in the map
 * payload, confirmed live on a Dreame L40 Ultra, firmware 4.3.9_1782).
 *
 * Wire format follows the dreame-vacuum reference implementation
 * (Tasshack/dreame-vacuum, device.py set_segment_type / map.py segment_type),
 * which works against real Dreame robots:
 *   UPDATE_MAP_DATA action (for gen2: MAP service siid 6, EDIT aiid 2) with
 *   piid MAP_DETAILS (4) and a JSON value:
 *     {"nsr": {"<segmentId>": {"type": <1-15>, "index": <n>}}, "mapid": <mapId>}
 *
 * Semantics per the reference data model (NOT yet live-verified on our L40):
 * - type 0 together with "name" means custom-name mode (this is what
 *   DreameMapSegmentRenameCapability sends - do not use this capability for that)
 * - type 1-15 means a room type; the custom name is cleared and the name is
 *   auto-generated from the type table plus the per-type index
 * - "index" is the smallest non-negative integer not used by another segment
 *   of the same type (next_type_index in the reference implementation)
 *
 * Because the write semantics differ from parts of the reference model and
 * are only partially live-verified, this write path is gated behind the
 * experimental "Room type management" toggle (default: off).
 *
 * @extends MapSegmentTypeCapability<import("../DreameValetudoRobot")>
 */
class DreameMapSegmentTypeCapability extends MapSegmentTypeCapability {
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
     * @param {Array<{value: number, label: string}>} options.supportedTypes writable room types (1-15)
     */
    constructor(options) {
        super(options);

        this.miot_actions = options.miot_actions;
        this.miot_properties = options.miot_properties;
        this.supportedTypes = options.supportedTypes ?? [];
        this.cleaningProfiles = new DreameRoomCleaningProfiles(this);
    }

    getProperties() {
        return {
            supportedTypes: this.supportedTypes,
            cleaningProfilesSupported: true
        };
    }

    /**
     * Computes the per-type index for a segment, mirroring next_type_index()
     * of the dreame-vacuum reference implementation: the smallest non-negative
     * integer not used by another segment of the same type.
     *
     * @param {string} segmentId
     * @param {number} type
     * @param {Array<{id: string, type?: number, index?: number}>} [existing]
     * @returns {number}
     */
    computeTypeIndex(segmentId, type, existing = this.robot.state.map?.getSegments() ?? []) {
        let index = 0;

        const segments = existing
            .filter(candidate => candidate.id !== segmentId && candidate.type === type)
            .sort((a, b) => (a.index ?? 0) - (b.index ?? 0));

        for (const segment of segments) {
            if ((segment.index ?? 0) === index) {
                index++;
            }
        }

        return index;
    }

    /**
     * @param {string} id
     * @param {number} type
     * @param {number} index
     * @param {number} [mapId]
     */
    buildTypePayload(id, type, index, mapId) {
        if (!Number.isInteger(type) || type <= 0 || !this.supportedTypes.some(supportedType => supportedType.value === type)) {
            throw new Error(`Unsupported segment type ${type}. Writable room types: ${this.supportedTypes.map(supportedType => supportedType.value).join(", ")}. ` +
                "Type 0 is the custom-name mode and is set via the rename capability.");
        }

        const payload = {nsr: {[id]: {type: type, index: index}}};

        if (mapId !== undefined) {
            payload.mapid = mapId;
        }
        return payload;
    }

    /**
     * @param {import("../../../entities/core/ValetudoMapSegment")} segment
     * @param {number} type
     * @returns {Promise<void>}
     */
    async setSegmentType(segment, type) {
        const payload = this.buildTypePayload(segment.id, type, this.computeTypeIndex(segment.id, type),
            this.robot.state.map?.metaData?.vendorMapId);

        await DreameMapEditHelper.sendMapEdit({
            robot: this.robot,
            miot_actions: this.miot_actions,
            miot_properties: this.miot_properties,
            payload: payload,
            actionPhrase: "setting segment type"
        });
    }
}

module.exports = DreameMapSegmentTypeCapability;
