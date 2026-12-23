const QuirksCapability = require("./QuirksCapability");

class ExperimentalSettingsCapability extends QuirksCapability {
    async getQuirks() {
        const available = new Map((await super.getQuirks()).map(setting => [setting.id, setting]));

        return this.quirks.map(quirk => {
            return available.get(quirk.id) ?? {
                id: quirk.id,
                title: quirk.title,
                description: quirk.description,
                options: quirk.options,
                value: "",
            };
        });
    }

    async setQuirkValue(id, value) {
        const quirk = this.quirks.find(candidate => candidate.id === id);

        if (!quirk?.options.includes(value)) {
            throw new Error("Unknown experimental setting or value");
        }

        // Failed firmware reads leave a visible but disabled control in the UI.
        await quirk.getter();
        await quirk.setter(value);
    }

    getType() {
        return ExperimentalSettingsCapability.TYPE;
    }
}

ExperimentalSettingsCapability.TYPE = "ExperimentalSettingsCapability";

module.exports = ExperimentalSettingsCapability;
