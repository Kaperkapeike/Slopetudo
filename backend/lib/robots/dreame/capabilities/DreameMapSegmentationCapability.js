const entities = require("../../../entities");
const MapSegmentationCapability = require("../../../core/capabilities/MapSegmentationCapability");
const MapStructureEditCapability = require("../../../core/capabilities/MapStructureEditCapability");
const NotImplementedError = require("../../../core/NotImplementedError");
const RobotFirmwareError = require("../../../core/RobotFirmwareError");
const DreameMapParser = require("../DreameMapParser");
const Logger = require("../../../Logger");

/**
 * @extends MapSegmentationCapability<import("../DreameValetudoRobot")>
 */
class DreameMapSegmentationCapability extends MapSegmentationCapability {
    /**
     *
     * @param {object} options
     * @param {import("../DreameValetudoRobot")} options.robot
     *
     * @param {object} options.miot_actions
     * @param {object} options.miot_actions.start
     * @param {number} options.miot_actions.start.siid
     * @param {number} options.miot_actions.start.aiid
     * @param {object} [options.miot_actions.map_edit]
     * @param {number} [options.miot_actions.map_edit.siid]
     * @param {number} [options.miot_actions.map_edit.aiid]
     *
     * @param {object} options.miot_properties
     * @param {object} options.miot_properties.mode
     * @param {object} options.miot_properties.mode.piid
     * @param {object} options.miot_properties.additionalCleanupParameters
     * @param {number} options.miot_properties.additionalCleanupParameters.piid
     * @param {object} [options.miot_properties.mapDetails]
     * @param {number} [options.miot_properties.mapDetails.piid]
     * @param {object} [options.miot_properties.actionResult]
     * @param {number} [options.miot_properties.actionResult.piid]
     *
     * @param {number} options.segmentCleaningModeId
     * @param {number} options.iterationsSupported
     * @param {boolean} options.customOrderSupported
     *
     * @param {boolean} [options.newOrder]
     */
    constructor(options) {
        super(options);

        this.miot_actions = options.miot_actions;
        this.miot_properties = options.miot_properties;

        this.segmentCleaningModeId = options.segmentCleaningModeId;
        this.iterationsSupported = options.iterationsSupported;
        this.customOrderSupported = options.customOrderSupported;

        this.newOrder = !!options.newOrder;

        /*
         * Hidden segments ("Räume aus-/einblenden").
         *
         * Firmware write path (firmware 4.3.9_1782): JSON key "delsr",
         * array of segment IDs, full-replace semantics; empty array
         * un-hides everything.
         *
         * WRITE and READ path both verified LIVE on the L40 Ultra
         * (firmware 4.3.9_1782):
         *   - Write: delsr via MIoT MAP edit (siid 6, aiid 2, piid 4),
         *     op_ret 0 confirmed. Persists immediately.
         *   - Read: hidden rooms are REMOVED from "cleanset" (and from
         *     cleanarea_order in the .dat2) but REMAIN as segment layers
         *     in the regenerated app map (sorted to the end).
         *     sneak_areas stays empty and is NOT the hide mechanism.
         *
         * => Hidden definition used here:
         *    segment id present in the map's segment layers BUT missing
         *    from cleanset/roomProfiles (read via
         *    DreameMapParser.getRoomCleaningData(map).profiles).
         *
         * No local mirror state is kept - the firmware is the single
         * source of truth. If cleaning data is unavailable, an error is
         * raised instead of silently falling back to a mirror.
         *
         * NOTE: The key "hide_sneak"
         * is not the hide mechanism. Do not resurrect that key.
         */
    }

    /**
     * Reads the firmware-side hidden segment IDs from the current map.
     * Hidden = present as segment layer but missing from cleanset/roomProfiles.
     *
     * @private
     * @returns {Array<number>}
     */
    _getFirmwareHiddenSegmentIds() {
        const map = this.robot.state.map;
        const cleaningData = DreameMapParser.getRoomCleaningData(map);

        if (!cleaningData || !cleaningData.profiles) {
            throw new Error(
                "Cannot determine hidden segments: firmware cleaning data (cleanset) " +
                "is unavailable on the current map"
            );
        }

        const visibleIds = new Set(Object.keys(cleaningData.profiles).map(String));
        const allIds = map.getSegments().map(segment => String(segment.id));

        return allIds
            .filter(id => !visibleIds.has(id))
            .map(id => parseInt(id))
            .filter(id => !isNaN(id));
    }

    /**
     * @param {Array<string|number>} segmentIds
     * @returns {Promise<void>}
     */
    async hideSegments(segmentIds) {
        const ids = segmentIds.map(id => parseInt(String(id))).filter(id => !isNaN(id));
        if (ids.length === 0) {
            throw new Error("No valid segment IDs provided");
        }

        // Read-modify-write against the firmware state (full-replace semantics)
        const hidden = new Set(this._getFirmwareHiddenSegmentIds());
        ids.forEach(id => hidden.add(id));

        await this._sendHiddenSegments(Array.from(hidden));
    }

    /**
     * @param {Array<string|number>} segmentIds
     * @returns {Promise<void>}
     */
    async showSegments(segmentIds) {
        const ids = segmentIds.map(id => parseInt(String(id))).filter(id => !isNaN(id));
        if (ids.length === 0) {
            throw new Error("No valid segment IDs provided");
        }

        const hidden = new Set(this._getFirmwareHiddenSegmentIds());
        ids.forEach(id => hidden.delete(id));

        await this._sendHiddenSegments(Array.from(hidden));
    }

    /**
     * @returns {Promise<void>}
     */
    async showAllSegments() {
        await this._sendHiddenSegments([]);
    }

    /**
     * @returns {Array<number>}
     */
    getHiddenSegments() {
        return this._getFirmwareHiddenSegmentIds();
    }

    /**
     * Sends the complete hidden segment list to the firmware.
     * Full-replace semantics: {"delsr": [id1, id2, ...]}, empty array un-hides all.
     *
     * Uses the same MIoT MAP edit action as wallInfoV3/doorInfoV3.
     * On success (op_ret 0) the map is polled so the regenerated app map
     * (with updated cleanset) becomes the new read-back state.
     *
     * @private
     * @param {Array<number>} hiddenIds
     * @returns {Promise<void>}
     */
    async _sendHiddenSegments(hiddenIds) {
        if (!this.miot_actions.map_edit || !this.miot_properties.mapDetails) {
            throw new NotImplementedError();
        }

        const payload = {
            delsr: hiddenIds
        };

        Logger.info(`Sending hidden segments to firmware: ${JSON.stringify(payload.delsr)}`);

        const res = await this.robot.sendCommand("action",
            {
                did: this.robot.deviceId,
                siid: this.miot_actions.map_edit.siid,
                aiid: this.miot_actions.map_edit.aiid,
                in: [
                    {
                        piid: this.miot_properties.mapDetails.piid,
                        value: JSON.stringify(payload)
                    }
                ]
            },
            {timeout: 5000}
        );

        if (
            res && res.siid === this.miot_actions.map_edit.siid &&
            res.aiid === this.miot_actions.map_edit.aiid &&
            Array.isArray(res.out) && res.out.length === 1 &&
            res.out[0].piid === this.miot_properties.actionResult.piid
        ) {
            switch (res.out[0].value) {
                case 0:
                    this.robot.pollMap();
                    return;
                case 10:
                    throw new RobotFirmwareError("Cannot save temporary hidden segments change. A persistent map exists.");
                case 11:
                    throw new RobotFirmwareError("Cannot save hidden segments. No persistent map exists. Let the robot do a full clean before saving.");
                default:
                    throw new RobotFirmwareError("Got error " + res.out[0].value + " while saving hidden segments.");
            }
        }

        throw new RobotFirmwareError("Received invalid response while saving hidden segments.");
    }
    /**
     *
     * @param {Array<import("../../../entities/core/ValetudoMapSegment")>} segments
     * @param {object} [options]
     * @param {number} [options.iterations]
     * @param {boolean} [options.customOrder]
     * @returns {Promise<void>}
     */
    async executeSegmentAction(segments, options) {
        const FanSpeedStateAttribute = this.robot.state.getFirstMatchingAttribute({
            attributeClass: entities.state.attributes.PresetSelectionStateAttribute.name,
            attributeType: entities.state.attributes.PresetSelectionStateAttribute.TYPE.FAN_SPEED
        });
        const WaterGradeAttribute = this.robot.state.getFirstMatchingAttribute({
            attributeClass: entities.state.attributes.PresetSelectionStateAttribute.name,
            attributeType: entities.state.attributes.PresetSelectionStateAttribute.TYPE.WATER_GRADE
        });

        let fanSpeed = FanSpeedStateAttribute?.metaData?.rawValue ?? 1;
        let waterGrade = WaterGradeAttribute?.metaData?.rawValue ?? 1;


        const mappedSegments = segments.map((segment, i) => {
            return [
                parseInt(segment.id),
                typeof options?.iterations === "number" ? options.iterations : 1,
                fanSpeed,
                waterGrade,
                this.newOrder ? 1 : i + 1 // on older robots, this determines the order in which the segments should be cleaned
            ];
        });

        await this.robot.miotHelper.executeAction(
            this.miot_actions.start.siid,
            this.miot_actions.start.aiid,
            [
                {
                    piid: this.miot_properties.mode.piid,
                    value: this.segmentCleaningModeId
                },
                {
                    piid: this.miot_properties.additionalCleanupParameters.piid,
                    value: JSON.stringify({"selects": mappedSegments})
                }
            ]
        );
    }

    /**
     * @returns {import("../../../core/capabilities/MapSegmentationCapability").MapSegmentationCapabilityProperties}
     */
    getProperties() {
        return {
            iterationCount: {
                min: 1,
                max: this.iterationsSupported
            },
            customOrderSupport: this.customOrderSupported,
            /*
             * hide/show shares the experimental "map structure editing" gate
             * with the other unverified issue-#8 write paths (delsr format is
             * statically reconstructed, not yet verified against a live robot).
             */
            hideShowSupported: MapStructureEditCapability.isEnabled(this.robot.config) &&
                !!this.miot_actions.map_edit
        };
    }
}

module.exports = DreameMapSegmentationCapability;
