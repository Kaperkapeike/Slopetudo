const ValetudoStainMarker = require("../../entities/core/ValetudoStainMarker");
const Quirk = require("../Quirk");
const Capability = require("./Capability");
const ExperimentalToggle = require("./ExperimentalToggle");

/**
 * Experimental capability for simulated stain/particle markers on the map.
 *
 * The Dreame firmware uses internal ai_obstacle marker types (e.g. 139 stain,
 * 206 stubborn stain, 205 particle area and the internally reclassified
 * variants 173/214-217). No write path to create such markers on the robot
 * is confirmed. This capability
 * therefore provides a Valetudo-local simulation: markers can be placed on
 * the map for display purposes only. They are clearly marked as simulation
 * and are distinct from markers detected by the robot's AI camera.
 *
 * This is deliberately gated behind an experimental settings toggle (default:
 * off), as any influence of such markers on cleaning behavior is unconfirmed.
 * If a write path to the firmware gets confirmed later, this capability can
 * be extended to offer it per marker type.
 *
 * @template {import("../ValetudoRobot")} T
 * @extends Capability<T>
 */
class MapStainMarkerCapability extends Capability {
    /**
     * @param {import("../../Configuration")} config
     * @returns {boolean}
     */
    static isEnabled(config) {
        return ExperimentalToggle.isEnabled(config, MapStainMarkerCapability.CONFIG_KEY);
    }

    /**
     * @returns {{supportedMarkerTypes: Array<object>}}
     */
    getProperties() {
        return {
            supportedMarkerTypes: []
        };
    }

    /**
     * Returns the currently stored simulated markers.
     *
     * @returns {Array<ValetudoStainMarker>}
     */
    getSimulatedMarkers() {
        const stored = this.robot.config.get("robot")?.implementationSpecificConfig?.simulatedStainMarkers;

        if (!Array.isArray(stored)) {
            return [];
        }

        return stored.map(entry => new ValetudoStainMarker({
            type: entry.type,
            points: entry.points,
            metaData: entry.metaData ?? {}
        }));
    }

    /**
     * Replaces all simulated markers with the given list and persists them
     * in the Valetudo configuration.
     *
     * @param {Array<ValetudoStainMarker>} markers
     * @returns {Promise<void>}
     */
    async setSimulatedMarkers(markers) {
        if (!Array.isArray(markers)) {
            throw new Error("markers must be an array");
        }

        for (const marker of markers) {
            if (!(marker instanceof ValetudoStainMarker)) {
                throw new Error("markers must only contain ValetudoStainMarker instances");
            }
        }

        const robot = this.robot.config.get("robot");

        this.robot.config.set("robot", {
            ...robot,
            implementationSpecificConfig: {
                ...robot?.implementationSpecificConfig,
                simulatedStainMarkers: markers.map(marker => ({
                    type: marker.type,
                    points: marker.points,
                    metaData: marker.metaData
                }))
            }
        });
    }

    /**
     * Experimental settings toggle for this feature.
     *
     * @returns {Quirk}
     */
    getVisibilityQuirk() {
        return ExperimentalToggle.buildVisibilityQuirk({
            id: "stain-marker-simulation",
            title: "Stain marker simulation",
            description: "Place simulated stain/particle markers on the map (display only). " +
                "Simulated markers are a Valetudo-local simulation and have no confirmed effect " +
                "on the robot. Markers detected by the robot remain visible and distinguishable.",
            configKey: MapStainMarkerCapability.CONFIG_KEY,
            robot: this.robot,
            invalidValueError: "Invalid stain marker simulation setting"
        });
    }

    getType() {
        return MapStainMarkerCapability.TYPE;
    }
}

MapStainMarkerCapability.TYPE = "MapStainMarkerCapability";

MapStainMarkerCapability.CONFIG_KEY = "stainMarkerSimulationEnabled";

module.exports = MapStainMarkerCapability;
