const ValetudoTimerAction = require("./ValetudoTimerAction");
const ValetudoZone = require("../../entities/core/ValetudoZone");
const ZoneCleaningCapability = require("../../core/capabilities/ZoneCleaningCapability");

/**
 * Zones cleaning action, missing in upstream Valetudo (cleaning templates).
 * Zones are passed as plain objects with points in cm, like the ZoneCleaningCapabilityRouter does.
 */
class ValetudoZoneCleanupTimerAction extends ValetudoTimerAction {
    /**
     * @param {object} options
     * @param {import("../../core/ValetudoRobot")} options.robot
     * @param {Array<{points: {pA: {x: number, y: number}, pB: {x: number, y: number}, pC: {x: number, y: number}, pD: {x: number, y: number}}}>} options.zones
     * @param {number} [options.iterations]
     */
    constructor(options) {
        super(options);

        this.zones = options.zones;
        this.iterations = options.iterations;
    }

    async run() {
        if (!(Array.isArray(this.zones) && this.zones.length > 0)) {
            throw new Error("Missing zones");
        }

        if (!this.robot.hasCapability(ZoneCleaningCapability.TYPE)) {
            throw new Error("Robot is missing the ZoneCleaningCapability");
        } else {
            return this.robot.capabilities[ZoneCleaningCapability.TYPE].start({
                zones: this.zones.map(z => {
                    return new ValetudoZone({
                        points: z.points
                    });
                }),
                iterations: this.iterations ?? 1
            });
        }
    }
}

module.exports = ValetudoZoneCleanupTimerAction;
