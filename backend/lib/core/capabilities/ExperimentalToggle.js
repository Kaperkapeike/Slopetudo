const Quirk = require("../Quirk");

/**
 * Shared implementation of the experimental feature toggles used by the
 * Slopetudo map capabilities.
 *
 * Every toggle stores a single boolean under
 * `robot.implementationSpecificConfig.<configKey>` and is exposed as an
 * off/on quirk in the experimental settings. The config key, the isEnabled
 * check and the quirk were previously duplicated per capability.
 */
class ExperimentalToggle {
    /**
     * @param {import("../../Configuration")} config
     * @param {string} configKey key inside `implementationSpecificConfig`
     * @returns {boolean}
     */
    static isEnabled(config, configKey) {
        return config.get("robot")?.implementationSpecificConfig?.[configKey] === true;
    }

    /**
     * @param {import("../ValetudoRobot")} robot
     * @param {string} configKey key inside `implementationSpecificConfig`
     * @param {boolean} enabled
     * @returns {void}
     */
    static setEnabled(robot, configKey, enabled) {
        const config = robot.config.get("robot");

        robot.config.set("robot", {
            ...config,
            implementationSpecificConfig: {
                ...config?.implementationSpecificConfig,
                [configKey]: enabled
            }
        });
    }

    /**
     * Builds the experimental settings quirk for this feature.
     *
     * @param {object} options
     * @param {string} options.id quirk id
     * @param {string} options.title quirk title
     * @param {string} options.description quirk description
     * @param {string} options.configKey key inside `implementationSpecificConfig`
     * @param {import("../ValetudoRobot")} options.robot
     * @param {string} options.invalidValueError error message thrown for values other than "on"/"off"
     * @returns {Quirk}
     */
    static buildVisibilityQuirk(options) {
        return new Quirk({
            id: options.id,
            title: options.title,
            description: options.description,
            options: ["off", "on"],
            getter: async () => {
                return ExperimentalToggle.isEnabled(options.robot.config, options.configKey) ? "on" : "off";
            },
            setter: async (value) => {
                if (value !== "on" && value !== "off") {
                    throw new Error(options.invalidValueError);
                }

                ExperimentalToggle.setEnabled(options.robot, options.configKey, value === "on");
            }
        });
    }
}

module.exports = ExperimentalToggle;
