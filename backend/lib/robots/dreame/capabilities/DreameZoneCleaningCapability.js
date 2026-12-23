const CallbackAttributeSubscriber = require("../../../entities/CallbackAttributeSubscriber");
const crypto = require("crypto");
const DreameMapParser = require("../DreameMapParser");
const entities = require("../../../entities");
const PolygonMapEntity = require("../../../entities/map/entities/PolygonMapEntity");
const RobotFirmwareError = require("../../../core/RobotFirmwareError");
const ZoneCleaningCapability = require("../../../core/capabilities/ZoneCleaningCapability");

/**
 * @extends ZoneCleaningCapability<import("../DreameValetudoRobot")>
 */
class DreameZoneCleaningCapability extends ZoneCleaningCapability {
    /**
     *
     * @param {object} options
     * @param {import("../DreameValetudoRobot")} options.robot
     *
     * @param {object} options.miot_actions
     * @param {object} options.miot_actions.start
     * @param {number} options.miot_actions.start.siid
     * @param {number} options.miot_actions.start.aiid
     *
     * @param {object} options.miot_properties
     * @param {object} options.miot_properties.mode
     * @param {object} options.miot_properties.mode.piid
     * @param {object} options.miot_properties.additionalCleanupParameters
     * @param {number} options.miot_properties.additionalCleanupParameters.piid
     *
     * @param {number} options.zoneCleaningModeId
     * 
     * @param {number} [options.maxZoneCount]
     * @param {boolean} [options.addToActiveCleaning]
     */
    constructor(options) {
        super(options);

        this.miot_actions = options.miot_actions;
        this.miot_properties = options.miot_properties;

        this.zoneCleaningModeId = options.zoneCleaningModeId;
        this.maxZoneCount = options.maxZoneCount ?? 1;
        this.addToActiveCleaning = options.addToActiveCleaning ?? false;
        /** @type {Array<number>|null} */
        this.addedZonePoints = null;
        if (this.addToActiveCleaning) {
            this.robot.state.subscribe(new CallbackAttributeSubscriber((eventType, attribute) => {
                // A pause or a resumable dock visit can be part of the same cleaning.
                if (attribute instanceof entities.state.attributes.StatusStateAttribute &&
                    ["idle", "docked", "returning", "error"].includes(attribute.value) &&
                    attribute.flag !== "resumable" && this.addedZonePoints) {
                    this.addedZonePoints = null;
                    this.updateAddedZoneOnMap(this.robot.state.map);
                    this.robot.emitMapUpdated();
                }
            }), {attributeClass: entities.state.attributes.StatusStateAttribute.name});
        }
    }

    async start(options) {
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

        const zones = [];

        options.zones.forEach((vZ, i) => {
            const pA = DreameMapParser.CONVERT_TO_DREAME_COORDINATES(vZ.points.pA.x, vZ.points.pA.y);
            const pC = DreameMapParser.CONVERT_TO_DREAME_COORDINATES(vZ.points.pC.x, vZ.points.pC.y);

            zones.push([
                pA.x,
                pA.y,

                pC.x,
                pC.y,

                options.iterations ?? 1,
                fanSpeed,
                waterGrade
            ]);
        });

        await this.robot.miotHelper.executeAction(
            this.miot_actions.start.siid,
            this.miot_actions.start.aiid,
            [
                {
                    piid: this.miot_properties.mode.piid,
                    value: this.zoneCleaningModeId
                },
                {
                    piid: this.miot_properties.additionalCleanupParameters.piid,
                    value: JSON.stringify({"areas": zones})
                }
            ]
        );
    }

    /**
     * @param {Array<import("../../../entities/core/ValetudoZone")>} zones
     * @returns {Promise<void>}
     */
    async addZones(zones) {
        if (!this.addToActiveCleaning || zones.length !== 1) {
            throw new Error("Exactly one additional zone is supported on this robot");
        }
        const status = this.robot.state.getFirstMatchingAttribute({
            attributeClass: entities.state.attributes.StatusStateAttribute.name
        });
        if (status?.value !== entities.state.attributes.StatusStateAttribute.VALUE.CLEANING) {
            throw new Error("The robot is not cleaning");
        }
        const a = DreameMapParser.CONVERT_TO_DREAME_COORDINATES(zones[0].points.pA.x, zones[0].points.pA.y);
        const c = DreameMapParser.CONVERT_TO_DREAME_COORDINATES(zones[0].points.pC.x, zones[0].points.pC.y);
        const res = await this.robot.sendCommand("action", {
            did: this.robot.deviceId,
            siid: 6,
            aiid: 2,
            in: [{piid: 4, value: JSON.stringify({addclean: [[a.x, a.y, c.x, c.y]]})}]
        }, {timeout: 5000});
        if (res?.code !== 0 || res.siid !== 6 || res.aiid !== 2 ||
            !Array.isArray(res.out) || res.out.length !== 1 || res.out[0].piid !== 6 || res.out[0].value !== 0) {
            throw new RobotFirmwareError("Adding the zone failed or returned an invalid response");
        }
        const p = zones[0].points;
        this.addedZonePoints = [p.pA.x, p.pA.y, p.pB.x, p.pB.y, p.pC.x, p.pC.y, p.pD.x, p.pD.y];
        this.updateAddedZoneOnMap(this.robot.state.map);
        this.robot.emitMapUpdated();
    }

    /**
     * @param {import("../../../entities/map/ValetudoMap")} map
     * @returns {void}
     */
    updateAddedZoneOnMap(map) {
        if (!map) {
            return;
        }
        map.entities = map.entities.filter(entity => {
            return entity.metaData?.simulatedAddedZone !== true;
        });
        if (this.addedZonePoints) {
            map.addEntity(new PolygonMapEntity({
                type: PolygonMapEntity.TYPE.ACTIVE_ZONE,
                points: this.addedZonePoints,
                metaData: {simulatedAddedZone: true}
            }));
        }
        map.metaData.nonce = crypto.randomUUID();
    }

    /**
     * @returns {import("../../../core/capabilities/ZoneCleaningCapability").ZoneCleaningCapabilityProperties}
     */
    getProperties() {
        return {
            addToActiveCleaning: this.addToActiveCleaning,
            zoneCount: {
                min: 1,
                max: this.maxZoneCount
            },
            iterationCount: {
                min: 1,
                max: 4
            }
        };
    }
}

module.exports = DreameZoneCleaningCapability;
