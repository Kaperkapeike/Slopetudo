const ExperimentalSettingsCapability = require("./ExperimentalSettingsCapability");
const Quirk = require("../Quirk");

class CleaningStrategyCapability extends ExperimentalSettingsCapability {
    /**
     * @param {object} options
     * @param {import("../ValetudoRobot")} options.robot
     * @param {Array<Quirk>} options.quirks
     * @param {Quirk} options.strategy
     */
    constructor(options) {
        super(options);
        this.strategy = options.strategy;
        this.pendingUpdate = Promise.resolve();
    }

    /**
     * @param {import("../../Configuration")} config
     * @returns {boolean}
     */
    static isEnabled(config) {
        return config.get("robot")?.implementationSpecificConfig?.showCleanGeniusOnHome === true;
    }

    async getQuirks() {
        if (!CleaningStrategyCapability.isEnabled(this.robot.config)) {
            return [];
        }

        const quirks = await super.getQuirks();

        return CleaningStrategyCapability.isEnabled(this.robot.config) ? quirks : [];
    }

    /**
     * @param {() => Promise<void>} update
     * @returns {Promise<void>}
     */
    enqueueUpdate(update) {
        const pending = this.pendingUpdate.then(update);
        this.pendingUpdate = pending.catch(() => {});
        return pending;
    }

    /**
     * @param {string} id
     * @param {string} value
     * @returns {Promise<void>}
     */
    setQuirkValue(id, value) {
        return this.enqueueUpdate(async () => {
            if (!CleaningStrategyCapability.isEnabled(this.robot.config)) {
                throw new Error("Enable CleanGenius on the home screen under Experimental first");
            }

            await super.setQuirkValue(id, value);
        });
    }

    getVisibilityQuirk() {
        return new Quirk({
            id: "show-clean-genius-on-home",
            title: "CleanGenius on the home screen",
            description: "Show the cleaning strategy on the home screen. Turning this off restores manual cleaning.",
            options: ["off", "on"],
            getter: async () => CleaningStrategyCapability.isEnabled(this.robot.config) ? "on" : "off",
            setter: async (value) => {
                if (value !== "on" && value !== "off") {
                    throw new Error("Invalid CleanGenius visibility setting");
                }

                await this.enqueueUpdate(async () => {
                    const enabled = value === "on";

                    if (enabled === CleaningStrategyCapability.isEnabled(this.robot.config)) {
                        return;
                    }

                    if (!enabled) {
                        // Stock polling still resets the mode if the firmware is temporarily unreachable.
                        const strategy = await this.strategy.getter().catch(() => undefined);

                        if (strategy !== undefined && strategy !== "off") {
                            await this.strategy.setter("off");
                        }
                    }

                    const robot = this.robot.config.get("robot");

                    this.robot.config.set("robot", {
                        ...robot,
                        implementationSpecificConfig: {
                            ...robot?.implementationSpecificConfig,
                            showCleanGeniusOnHome: enabled
                        }
                    });
                });
            }
        });
    }

    getType() {
        return CleaningStrategyCapability.TYPE;
    }
}

CleaningStrategyCapability.TYPE = "CleaningStrategyCapability";

module.exports = CleaningStrategyCapability;
