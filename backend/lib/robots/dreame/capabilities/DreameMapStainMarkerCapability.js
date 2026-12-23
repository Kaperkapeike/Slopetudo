const crypto = require("crypto");
const MapStainMarkerCapability = require("../../../core/capabilities/MapStainMarkerCapability");
const DreameConst = require("../DreameConst");
const PointMapEntity = require("../../../entities/map/entities/PointMapEntity");

/**
 * Dreame implementation of the experimental stain marker simulation.
 *
 * Provides the nine stain/particle marker types of the Dreame firmware
 * (ai_obstacle type IDs, see DreameConst.STAIN_MARKER_TYPES) and overlays
 * Valetudo-local simulated markers onto the parsed map. Simulated markers
 * are display-only: no write path to the firmware is confirmed, and the
 * simulation must not pretend any cleaning effect.
 *
 * Detected markers (ai_obstacle) remain untouched and distinguishable:
 * simulated entities carry metaData.simulatedStainMarker === true.
 *
 * @extends MapStainMarkerCapability<import("../DreameValetudoRobot")>
 */
class DreameMapStainMarkerCapability extends MapStainMarkerCapability {
    /**
     * @param {object} options
     * @param {import("../DreameValetudoRobot")} options.robot
     */
    constructor(options) {
        super(options);
    }

    /**
     * @returns {{supportedMarkerTypes: Array<{id: string, label: string, origin: string, writePathConfirmed: boolean}>}}
     */
    getProperties() {
        return {
            supportedMarkerTypes: DreameConst.STAIN_MARKER_TYPES.map(type => ({
                id: type.id,
                label: DreameConst.AI_CLASSIFIER_IDS[type.id] ?? `Unknown ID ${type.id}`,
                origin: type.origin,
                writePathConfirmed: type.writePathConfirmed
            }))
        };
    }

    /**
     * Replaces the simulated markers, persists them and refreshes the map overlay.
     *
     * @param {Array<import("../../../entities/core/ValetudoStainMarker")>} markers
     * @returns {Promise<void>}
     */
    async setSimulatedMarkers(markers) {
        const supportedIds = /** @type {string[]} */ (DreameConst.STAIN_MARKER_TYPES.map(type => type.id));

        for (const marker of markers) {
            if (!supportedIds.includes(marker.type)) {
                throw new Error(`Unsupported stain marker type ${marker.type}`);
            }
        }

        await super.setSimulatedMarkers(markers);

        this.updateSimulatedMarkersOnMap(this.robot.state.map);
        this.robot.emitMapUpdated();
    }

    /**
     * Overlays the stored simulated markers onto the given map.
     *
     * Follows the Slopetudo overlay convention (cf. DreameZoneCleaningCapability
     * .updateAddedZoneOnMap): previously overlaid entities are removed first,
     * then the current simulation is added, and the map nonce is bumped.
     * Only markers matching the current vendorMapId are shown.
     *
     * @param {import("../../../entities/map/ValetudoMap")} map
     * @returns {void}
     */
    updateSimulatedMarkersOnMap(map) {
        if (!map) {
            return;
        }

        const previousCount = map.entities.length;
        map.entities = map.entities.filter(entity => {
            return entity.metaData?.simulatedStainMarker !== true;
        });
        const removedCount = previousCount - map.entities.length;

        let addedCount = 0;

        if (MapStainMarkerCapability.isEnabled(this.robot.config)) {
            const vendorMapId = map.metaData?.vendorMapId;
            const markers = this.getSimulatedMarkers().filter(marker => {
                return marker.metaData?.vendorMapId === undefined ||
                    vendorMapId === undefined ||
                    marker.metaData.vendorMapId === vendorMapId;
            });

            for (const marker of markers) {
                const typeInfo = DreameConst.STAIN_MARKER_TYPES.find(type => type.id === marker.type);
                const label = DreameConst.AI_CLASSIFIER_IDS[marker.type] ?? `Unknown ID ${marker.type}`;

                /*
                    Built separately so that the extra simulation bookkeeping keys
                    survive the PointMapEntity metaData JSDoc typing.
                 */
                const metaData = {
                    label: `Simulation: ${label}`,
                    id: marker.metaData?.id,
                    simulatedStainMarker: true,
                    simulated: true,
                    markerTypeId: marker.type,
                    markerOrigin: typeInfo?.origin
                };

                map.addEntity(new PointMapEntity({
                    points: [marker.points[0].x, marker.points[0].y],
                    type: PointMapEntity.TYPE.OBSTACLE,
                    metaData: metaData
                }));
                addedCount++;
            }
        }

        if (removedCount > 0 || addedCount > 0) {
            map.metaData.nonce = crypto.randomUUID();
        }
    }
}

module.exports = DreameMapStainMarkerCapability;
