const crypto = require("crypto");

const BasicControlCapability = require("./BasicControlCapability");
const Capability = require("./Capability");
const CleanRouteControlCapability = require("./CleanRouteControlCapability");
const CollisionAvoidantNavigationControlCapability = require("./CollisionAvoidantNavigationControlCapability");
const FanSpeedControlCapability = require("./FanSpeedControlCapability");
const MapSegmentationCapability = require("./MapSegmentationCapability");
const MopExtensionControlCapability = require("./MopExtensionControlCapability");
const MopExtensionFurnitureLegHandlingControlCapability = require("./MopExtensionFurnitureLegHandlingControlCapability");
const MopTwistControlCapability = require("./MopTwistControlCapability");
const ObstacleAvoidanceControlCapability = require("./ObstacleAvoidanceControlCapability");
const OperationModeControlCapability = require("./OperationModeControlCapability");
const PetObstacleAvoidanceControlCapability = require("./PetObstacleAvoidanceControlCapability");
const QuirksCapability = require("./QuirksCapability");
const WaterUsageControlCapability = require("./WaterUsageControlCapability");
const ZoneCleaningCapability = require("./ZoneCleaningCapability");

const Logger = require("../../Logger");
const ValetudoMapSegment = require("../../entities/core/ValetudoMapSegment");
const ValetudoZoneCleanupTimerAction = require("../../scheduler/actions/ValetudoZoneCleanupTimerAction");
const {PresetSelectionStateAttribute, StatusStateAttribute} = require("../../entities/state/attributes");

/**
 * Toggle settings a template can store, mapped to the capability that reads/writes them.
 * Includes mop extension family (mop extension, mop twist,
 * furniture leg handling) next to the three obstacle avoidance toggles.
 */
const TOGGLE_CAPABILITY_BY_KEY = Object.freeze({
    obstacleAvoidance: ObstacleAvoidanceControlCapability.TYPE,
    petObstacleAvoidance: PetObstacleAvoidanceControlCapability.TYPE,
    collisionAvoidantNavigation: CollisionAvoidantNavigationControlCapability.TYPE,
    mopExtension: MopExtensionControlCapability.TYPE,
    mopTwist: MopTwistControlCapability.TYPE,
    mopExtensionFurnitureLegHandling: MopExtensionFurnitureLegHandlingControlCapability.TYPE
});

/**
 * Cleaning templates: named, persisted cleaning jobs that can be
 * executed from a quick-access UI. A template stores the cleaning action
 * (full map, segments or zones) plus the presets and persistent robot settings
 * that should apply to that single cleanup.
 *
 * Execution model (decided with the user):
 *   1. snapshot the current values of everything the template touches
 *   2. apply the template values (quirks, clean route, toggles, presets)
 *   3. wait for firmware feedback, then start the existing cleaning function
 *   4. restore the snapshot once the cleanup has ended (status back to
 *      docked/idle/error), watched by a status poller
 *
 * All settings are applied through the existing capabilities, so this capabilty
 * works for every robot that features them; nothing is Dreame-specific here.
 *
 * @template {import("../ValetudoRobot")} T
 * @extends Capability<T>
 */
class CleaningTemplatesCapability extends Capability {
    /**
     * @param {object} options
     * @param {T} options.robot
     * @param {number} [options.presetSettleMs] wait for firmware preset feedback before starting
     * @param {number} [options.statusPollIntervalMs] restore watcher poll interval
     * @param {number} [options.restoreTimeoutMs] safety timeout for the restore watcher
     */
    constructor(options) {
        super(options);

        this.configKey = "cleaningTemplates";
        this.presetSettleMs = options.presetSettleMs ?? 5000;
        this.statusPollIntervalMs = options.statusPollIntervalMs ?? 5000;
        this.restoreTimeoutMs = options.restoreTimeoutMs ?? 6 * 60 * 60 * 1000;

        this.restoreWatcher = null;
    }

    getType() {
        return CleaningTemplatesCapability.TYPE;
    }

    /**
     * Static properties for the generic /properties route.
     * Live data (presets, quirks, ...) is served via getState().
     *
     * @returns {object}
     */
    getProperties() {
        return {
            supportedActionTypes: this.getSupportedActionTypes(),
            supportedPreActionTypes: this.getSupportedPreActionTypes()
        };
    }

    getSupportedActionTypes() {
        const types = [CleaningTemplatesCapability.ACTION_TYPE.FULL_CLEANUP];

        if (this.robot.hasCapability(MapSegmentationCapability.TYPE)) {
            types.push(CleaningTemplatesCapability.ACTION_TYPE.SEGMENT_CLEANUP);
        }
        if (this.robot.hasCapability(ZoneCleaningCapability.TYPE)) {
            types.push(CleaningTemplatesCapability.ACTION_TYPE.ZONE_CLEANUP);
        }

        return types;
    }

    getSupportedPreActionTypes() {
        const types = [];

        if (this.robot.hasCapability(FanSpeedControlCapability.TYPE)) {
            types.push(CleaningTemplatesCapability.PRE_ACTION_TYPE.FAN_SPEED_CONTROL);
        }
        if (this.robot.hasCapability(WaterUsageControlCapability.TYPE)) {
            types.push(CleaningTemplatesCapability.PRE_ACTION_TYPE.WATER_USAGE_CONTROL);
        }
        if (this.robot.hasCapability(OperationModeControlCapability.TYPE)) {
            types.push(CleaningTemplatesCapability.PRE_ACTION_TYPE.OPERATION_MODE_CONTROL);
        }

        return types;
    }

    /**
     * Full state for the router: templates plus live properties.
     *
     * @returns {Promise<{templates: Array<object>, properties: object}>}
     */
    async getState() {
        const presetCapabilityByType = {
            [CleaningTemplatesCapability.PRE_ACTION_TYPE.FAN_SPEED_CONTROL]: FanSpeedControlCapability.TYPE,
            [CleaningTemplatesCapability.PRE_ACTION_TYPE.WATER_USAGE_CONTROL]: WaterUsageControlCapability.TYPE,
            [CleaningTemplatesCapability.PRE_ACTION_TYPE.OPERATION_MODE_CONTROL]: OperationModeControlCapability.TYPE
        };

        const presets = {};
        for (const [preActionType, capabilityType] of Object.entries(presetCapabilityByType)) {
            presets[preActionType] = this.robot.hasCapability(capabilityType) ?
                this.robot.capabilities[capabilityType].getPresets() : [];
        }

        let quirks = [];
        if (this.robot.hasCapability(QuirksCapability.TYPE)) {
            try {
                quirks = await this.robot.capabilities[QuirksCapability.TYPE].getQuirks();
            } catch (e) {
                Logger.warn("CleaningTemplatesCapability: Failed to fetch quirks", e);
            }
        }

        let supportedRoutes = [];
        if (this.robot.hasCapability(CleanRouteControlCapability.TYPE)) {
            supportedRoutes = this.robot.capabilities[CleanRouteControlCapability.TYPE].getProperties().supportedRoutes;
        }

        let iterationCount = {min: 1, max: 1};
        let customOrderSupport = false;
        if (this.robot.hasCapability(MapSegmentationCapability.TYPE)) {
            const props = this.robot.capabilities[MapSegmentationCapability.TYPE].getProperties();
            iterationCount = props.iterationCount;
            customOrderSupport = props.customOrderSupport;
        }

        let zoneCount = {min: 1, max: 1};
        if (this.robot.hasCapability(ZoneCleaningCapability.TYPE)) {
            zoneCount = this.robot.capabilities[ZoneCleaningCapability.TYPE].getProperties().zoneCount;
        }

        return {
            templates: this.getTemplates(),
            properties: {
                supportedActionTypes: this.getSupportedActionTypes(),
                supportedPreActionTypes: this.getSupportedPreActionTypes(),
                presets: presets,
                quirks: quirks,
                supportedRoutes: supportedRoutes,
                toggles: Object.fromEntries(
                    Object.entries(TOGGLE_CAPABILITY_BY_KEY).map(([key, capabilityType]) => {
                        return [key, this.robot.hasCapability(capabilityType)];
                    })
                ),
                iterationCount: iterationCount,
                customOrderSupport: customOrderSupport,
                zoneCount: zoneCount
            }
        };
    }

    /**
     * @returns {Array<object>} stored templates
     */
    getTemplates() {
        const stored = this.robot.config.get(this.configKey);

        return stored && Array.isArray(stored.templates) ? stored.templates : [];
    }

    persistTemplates(templates) {
        this.robot.config.set(this.configKey, {templates: templates});
    }

    /**
     * Creates or updates a template. Validates against the robot's capabilities.
     *
     * @param {object} template
     * @returns {Promise<object>} the stored template
     */
    async saveTemplate(template) {
        const validated = await this.validateTemplate(template);

        const templates = this.getTemplates();
        const now = new Date().toISOString();

        let stored;
        const existingIndex = validated.id ? templates.findIndex(t => t.id === validated.id) : -1;
        if (existingIndex >= 0) {
            stored = {
                ...templates[existingIndex],
                ...validated,
                id: templates[existingIndex].id,
                created: templates[existingIndex].created ?? now,
                modified: now
            };
            templates[existingIndex] = stored;
        } else {
            stored = {
                ...validated,
                id: validated.id ?? crypto.randomUUID(),
                created: now,
                modified: now
            };
            templates.push(stored);
        }

        this.persistTemplates(templates);

        return stored;
    }

    /**
     * @param {string} id
     * @param {string} label
     * @returns {Promise<object>} the updated template
     */
    async renameTemplate(id, label) {
        if (typeof label !== "string" || label.trim().length === 0 || label.length > 24) {
            throw this.badRequest("Invalid label");
        }

        const templates = this.getTemplates();
        const template = templates.find(t => t.id === id);
        if (!template) {
            throw this.notFound(`No template with id ${id}`);
        }

        template.label = label.trim();
        template.modified = new Date().toISOString();
        this.persistTemplates(templates);

        return template;
    }

    /**
     * @param {string} id
     * @returns {Promise<void>}
     */
    async deleteTemplate(id) {
        const templates = this.getTemplates();
        const remaining = templates.filter(t => t.id !== id);

        if (remaining.length === templates.length) {
            throw this.notFound(`No template with id ${id}`);
        }

        this.persistTemplates(remaining);
    }

    /**
     * Validates a template against this robot's capabilities.
     *
     * @param {object} template
     * @returns {Promise<object>} sanitized template
     */
    async validateTemplate(template) {
        if (!template || typeof template !== "object") {
            throw this.badRequest("Missing template");
        }
        if (typeof template.label !== "string" || template.label.trim().length === 0 || template.label.length > 24) {
            throw this.badRequest("Invalid label");
        }
        if (template.id !== undefined && typeof template.id !== "string") {
            throw this.badRequest("Invalid id");
        }
        let vendorMapId;
        if (template.vendorMapId !== undefined && template.vendorMapId !== null) {
            // Dreame map metadata delivers vendorMapId as a number; accept both and normalize to string
            if (typeof template.vendorMapId === "number" && Number.isFinite(template.vendorMapId)) {
                vendorMapId = String(template.vendorMapId);
            } else if (typeof template.vendorMapId === "string" && template.vendorMapId.length > 0) {
                vendorMapId = template.vendorMapId;
            } else {
                throw this.badRequest("Invalid vendorMapId");
            }
        }

        const supportedActionTypes = this.getSupportedActionTypes();
        const action = template.action;
        if (!action || !supportedActionTypes.includes(action.type)) {
            throw this.badRequest(`Unsupported action type ${action?.type}`);
        }

        const params = action.params ?? {};
        const sanitizedParams = {};

        switch (action.type) {
            case CleaningTemplatesCapability.ACTION_TYPE.SEGMENT_CLEANUP: {
                if (!Array.isArray(params.segment_ids) || params.segment_ids.length === 0 ||
                    !params.segment_ids.every(id => typeof id === "string" && id.length > 0)) {
                    throw this.badRequest("Invalid segment_ids");
                }
                sanitizedParams.segment_ids = [...params.segment_ids];
                sanitizedParams.iterations = this.validateIterations(params.iterations, "segment");
                sanitizedParams.custom_order = params.custom_order === true;
                break;
            }
            case CleaningTemplatesCapability.ACTION_TYPE.ZONE_CLEANUP: {
                const zoneCount = this.robot.hasCapability(ZoneCleaningCapability.TYPE) ?
                    this.robot.capabilities[ZoneCleaningCapability.TYPE].getProperties().zoneCount :
                    {min: 1, max: 1};

                if (!Array.isArray(params.zones) || params.zones.length < zoneCount.min ||
                    params.zones.length > zoneCount.max) {
                    throw this.badRequest(`Invalid zone count (allowed ${zoneCount.min}..${zoneCount.max})`);
                }
                sanitizedParams.zones = params.zones.map(z => this.validateZone(z));
                sanitizedParams.iterations = this.validateIterations(params.iterations, "zone");
                break;
            }
            case CleaningTemplatesCapability.ACTION_TYPE.FULL_CLEANUP:
                break;
        }

        const preActions = this.validatePreActions(template.pre_actions);
        const settings = await this.validateSettings(template.settings);

        return {
            id: template.id,
            label: template.label.trim(),
            vendorMapId: vendorMapId,
            action: {type: action.type, params: sanitizedParams},
            pre_actions: preActions,
            settings: settings
        };
    }

    validateIterations(iterations, kind) {
        const capabilityType = kind === "zone" ? ZoneCleaningCapability.TYPE : MapSegmentationCapability.TYPE;
        let max = 1;
        if (this.robot.hasCapability(capabilityType)) {
            max = this.robot.capabilities[capabilityType].getProperties().iterationCount.max;
        }

        const value = iterations ?? 1;
        if (!Number.isInteger(value) || value < 1 || value > max) {
            throw this.badRequest(`Invalid iterations (allowed 1..${max})`);
        }

        return value;
    }

    validateZone(zone) {
        const points = zone?.points;
        const isPoint = p => p && typeof p.x === "number" && isFinite(p.x) &&
            typeof p.y === "number" && isFinite(p.y);

        if (!points || !["pA", "pB", "pC", "pD"].every(k => isPoint(points[k]))) {
            throw this.badRequest("Invalid zone points");
        }

        return {
            points: {
                pA: {x: points.pA.x, y: points.pA.y},
                pB: {x: points.pB.x, y: points.pB.y},
                pC: {x: points.pC.x, y: points.pC.y},
                pD: {x: points.pD.x, y: points.pD.y}
            }
        };
    }

    validatePreActions(preActions) {
        if (preActions === undefined) {
            return [];
        }
        if (!Array.isArray(preActions)) {
            throw this.badRequest("Invalid pre_actions");
        }

        const capabilityByType = {
            [CleaningTemplatesCapability.PRE_ACTION_TYPE.FAN_SPEED_CONTROL]: FanSpeedControlCapability.TYPE,
            [CleaningTemplatesCapability.PRE_ACTION_TYPE.WATER_USAGE_CONTROL]: WaterUsageControlCapability.TYPE,
            [CleaningTemplatesCapability.PRE_ACTION_TYPE.OPERATION_MODE_CONTROL]: OperationModeControlCapability.TYPE
        };

        return preActions.map(pa => {
            const capabilityType = capabilityByType[pa?.type];
            if (!capabilityType || !this.robot.hasCapability(capabilityType)) {
                throw this.badRequest(`Unsupported pre_action type ${pa?.type}`);
            }

            const value = pa.params?.value;
            const presets = this.robot.capabilities[capabilityType].getPresets();
            if (typeof value !== "string" || !presets.includes(value)) {
                throw this.badRequest(`Invalid preset value ${value} for ${pa.type}`);
            }

            return {type: pa.type, params: {value: value}};
        });
    }

    async validateSettings(settings) {
        if (settings === undefined) {
            return {quirks: []};
        }
        if (typeof settings !== "object") {
            throw this.badRequest("Invalid settings");
        }

        const sanitized = {quirks: []};

        if (settings.quirks !== undefined) {
            if (!Array.isArray(settings.quirks)) {
                throw this.badRequest("Invalid settings.quirks");
            }
            if (settings.quirks.length > 0 && !this.robot.hasCapability(QuirksCapability.TYPE)) {
                throw this.badRequest("Robot is missing the QuirksCapability");
            }

            let availableQuirks = [];
            if (settings.quirks.length > 0) {
                availableQuirks = await this.robot.capabilities[QuirksCapability.TYPE].getQuirks();
            }

            sanitized.quirks = settings.quirks.map(q => {
                const quirk = availableQuirks.find(aq => aq.id === q?.id);
                if (!quirk) {
                    throw this.badRequest(`Unknown quirk id ${q?.id}`);
                }
                if (typeof q.value !== "string" || !quirk.options.includes(q.value)) {
                    throw this.badRequest(`Invalid value ${q.value} for quirk ${quirk.title}`);
                }
                if (quirk.options.includes("trigger")) {
                    throw this.badRequest(`Quirk ${quirk.title} is a trigger and cannot be stored`);
                }

                return {id: q.id, value: q.value};
            });
        }

        if (settings.cleanRoute !== undefined) {
            if (!this.robot.hasCapability(CleanRouteControlCapability.TYPE)) {
                throw this.badRequest("Robot is missing the CleanRouteControlCapability");
            }
            const supported = this.robot.capabilities[CleanRouteControlCapability.TYPE].getProperties().supportedRoutes;
            if (!supported.includes(settings.cleanRoute)) {
                throw this.badRequest(`Invalid cleanRoute ${settings.cleanRoute}`);
            }
            sanitized.cleanRoute = settings.cleanRoute;
        }

        const toggleCapabilityByKey = TOGGLE_CAPABILITY_BY_KEY;
        for (const [key, capabilityType] of Object.entries(toggleCapabilityByKey)) {
            if (settings[key] !== undefined) {
                if (typeof settings[key] !== "boolean") {
                    throw this.badRequest(`Invalid settings.${key}`);
                }
                if (!this.robot.hasCapability(capabilityType)) {
                    throw this.badRequest(`Robot is missing the ${capabilityType}`);
                }
                sanitized[key] = settings[key];
            }
        }

        return sanitized;
    }

    /**
     * Executes a stored template: snapshot current values, apply the template,
     * start the cleaning, restore the snapshot when the cleanup has ended.
     *
     * @param {string} id
     * @returns {Promise<void>} resolves once the cleaning has been started
     */
    async executeTemplate(id) {
        const template = this.getTemplates().find(t => t.id === id);
        if (!template) {
            throw this.notFound(`No template with id ${id}`);
        }

        this.assertRobotReady();

        const statusAttribute = this.getStatusAttribute();
        if (statusAttribute && [
            StatusStateAttribute.VALUE.CLEANING,
            StatusStateAttribute.VALUE.MANUAL_CONTROL,
            StatusStateAttribute.VALUE.MOVING
        ].includes(statusAttribute.value)) {
            throw this.conflict("Robot is busy");
        }

        this.assertMapMatches(template);

        const snapshot = await this.snapshotCurrentValues(template);

        try {
            await this.applyTemplateValues(template);

            if (template.pre_actions.length > 0) {
                // Give the firmware time to report preset changes back to Valetudo
                // before the cleaning start reads them from the state attributes.
                await new Promise(resolve => setTimeout(resolve, this.presetSettleMs));
            }

            await this.runAction(template);
        } catch (e) {
            await this.restoreSnapshot(snapshot);
            throw e;
        }

        this.watchForRestore(snapshot);
    }

    assertRobotReady() {
        if (!this.robot.state) {
            throw this.conflict("Robot state unavailable");
        }
    }

    getStatusAttribute() {
        if (!this.robot.state || typeof this.robot.state.getFirstMatchingAttribute !== "function") {
            return null;
        }

        return this.robot.state.getFirstMatchingAttribute({
            attributeClass: StatusStateAttribute
        });
    }

    assertMapMatches(template) {
        const map = this.robot.state?.map;
        const currentVendorMapId = map?.metaData?.vendorMapId;

        if (template.vendorMapId !== undefined && template.vendorMapId !== null &&
            String(currentVendorMapId) !== String(template.vendorMapId)) {
            throw this.conflict(
                `Template references map ${template.vendorMapId} but the current map is ${currentVendorMapId}`
            );
        }

        if (template.action.type === CleaningTemplatesCapability.ACTION_TYPE.SEGMENT_CLEANUP) {
            const segments = map && typeof map.getSegments === "function" ? map.getSegments() : [];
            const existingIds = new Set(segments.map(s => String(s.id)));
            const missing = template.action.params.segment_ids.filter(id => !existingIds.has(String(id)));

            if (missing.length > 0) {
                throw this.conflict(`Segments no longer on the map: ${missing.join(", ")}`);
            }
        }
    }

    /**
     * Reads the current values of everything the template would change.
     *
     * @param {object} template
     * @returns {Promise<object>} snapshot
     */
    async snapshotCurrentValues(template) {
        const snapshot = {quirks: [], presets: []};

        if (template.settings.quirks.length > 0 && this.robot.hasCapability(QuirksCapability.TYPE)) {
            const quirks = await this.robot.capabilities[QuirksCapability.TYPE].getQuirks();
            for (const stored of template.settings.quirks) {
                const current = quirks.find(q => q.id === stored.id);
                if (current) {
                    snapshot.quirks.push({id: stored.id, value: current.value});
                }
            }
        }

        if (template.settings.cleanRoute !== undefined && this.robot.hasCapability(CleanRouteControlCapability.TYPE)) {
            snapshot.cleanRoute = await this.robot.capabilities[CleanRouteControlCapability.TYPE].getRoute();
        }

        const toggleCapabilityByKey = TOGGLE_CAPABILITY_BY_KEY;
        snapshot.toggles = {};
        for (const [key, capabilityType] of Object.entries(toggleCapabilityByKey)) {
            if (template.settings[key] !== undefined && this.robot.hasCapability(capabilityType)) {
                snapshot.toggles[key] = await this.robot.capabilities[capabilityType].isEnabled();
            }
        }

        const presetStateTypeByPreAction = {
            [CleaningTemplatesCapability.PRE_ACTION_TYPE.FAN_SPEED_CONTROL]: PresetSelectionStateAttribute.TYPE.FAN_SPEED,
            [CleaningTemplatesCapability.PRE_ACTION_TYPE.WATER_USAGE_CONTROL]: PresetSelectionStateAttribute.TYPE.WATER_GRADE,
            [CleaningTemplatesCapability.PRE_ACTION_TYPE.OPERATION_MODE_CONTROL]: PresetSelectionStateAttribute.TYPE.OPERATION_MODE
        };
        for (const preAction of template.pre_actions) {
            const attribute = this.robot.state?.getFirstMatchingAttribute({
                attributeClass: PresetSelectionStateAttribute,
                attributeType: presetStateTypeByPreAction[preAction.type]
            });
            if (attribute) {
                snapshot.presets.push({type: preAction.type, value: attribute.value});
            }
        }

        return snapshot;
    }

    async applyTemplateValues(template) {
        if (template.settings.quirks.length > 0) {
            const quirksCapability = this.robot.capabilities[QuirksCapability.TYPE];
            for (const quirk of template.settings.quirks) {
                await quirksCapability.setQuirkValue(quirk.id, quirk.value);
            }
        }

        if (template.settings.cleanRoute !== undefined) {
            await this.robot.capabilities[CleanRouteControlCapability.TYPE].setRoute(template.settings.cleanRoute);
        }

        const toggleCapabilityByKey = TOGGLE_CAPABILITY_BY_KEY;
        for (const [key, capabilityType] of Object.entries(toggleCapabilityByKey)) {
            if (template.settings[key] !== undefined) {
                const capability = this.robot.capabilities[capabilityType];
                if (template.settings[key]) {
                    await capability.enable();
                } else {
                    await capability.disable();
                }
            }
        }

        const presetCapabilityByType = {
            [CleaningTemplatesCapability.PRE_ACTION_TYPE.FAN_SPEED_CONTROL]: FanSpeedControlCapability.TYPE,
            [CleaningTemplatesCapability.PRE_ACTION_TYPE.WATER_USAGE_CONTROL]: WaterUsageControlCapability.TYPE,
            [CleaningTemplatesCapability.PRE_ACTION_TYPE.OPERATION_MODE_CONTROL]: OperationModeControlCapability.TYPE
        };
        for (const preAction of template.pre_actions) {
            await this.robot.capabilities[presetCapabilityByType[preAction.type]]
                .selectPreset(preAction.params.value);
        }
    }

    async runAction(template) {
        switch (template.action.type) {
            case CleaningTemplatesCapability.ACTION_TYPE.FULL_CLEANUP:
                if (!this.robot.hasCapability(BasicControlCapability.TYPE)) {
                    throw new Error("Robot is missing the BasicControlCapability");
                }
                return this.robot.capabilities[BasicControlCapability.TYPE].start();

            case CleaningTemplatesCapability.ACTION_TYPE.SEGMENT_CLEANUP:
                return this.robot.capabilities[MapSegmentationCapability.TYPE].executeSegmentAction(
                    template.action.params.segment_ids.map(id => new ValetudoMapSegment({id: id})),
                    {
                        iterations: template.action.params.iterations,
                        customOrder: template.action.params.custom_order
                    }
                );

            case CleaningTemplatesCapability.ACTION_TYPE.ZONE_CLEANUP:
                return new ValetudoZoneCleanupTimerAction({
                    robot: this.robot,
                    zones: template.action.params.zones,
                    iterations: template.action.params.iterations
                }).run();

            default:
                throw new Error(`Unsupported action type ${template.action.type}`);
        }
    }

    /**
     * Restores a snapshot once the cleanup has ended (status docked/idle/error).
     *
     * @param {object} snapshot
     */
    watchForRestore(snapshot) {
        if (this.isSnapshotEmpty(snapshot)) {
            return;
        }

        this.stopRestoreWatcher();

        const startedAt = Date.now();
        this.restoreWatcher = setInterval(() => {
            const statusAttribute = this.getStatusAttribute();
            const value = statusAttribute?.value;

            if (value === StatusStateAttribute.VALUE.DOCKED ||
                value === StatusStateAttribute.VALUE.IDLE ||
                value === StatusStateAttribute.VALUE.ERROR ||
                Date.now() - startedAt > this.restoreTimeoutMs) {

                this.stopRestoreWatcher();
                this.restoreSnapshot(snapshot).catch(e => {
                    Logger.warn("CleaningTemplatesCapability: Failed to restore snapshot", e);
                });
            }
        }, this.statusPollIntervalMs);

        if (typeof this.restoreWatcher.unref === "function") {
            this.restoreWatcher.unref();
        }
    }

    stopRestoreWatcher() {
        if (this.restoreWatcher) {
            clearInterval(this.restoreWatcher);
            this.restoreWatcher = null;
        }
    }

    isSnapshotEmpty(snapshot) {
        return snapshot.quirks.length === 0 &&
            snapshot.presets.length === 0 &&
            snapshot.cleanRoute === undefined &&
            Object.keys(snapshot.toggles).length === 0;
    }

    async restoreSnapshot(snapshot) {
        if (this.isSnapshotEmpty(snapshot)) {
            return;
        }

        Logger.info("CleaningTemplatesCapability: Restoring previous settings after cleanup");

        if (snapshot.quirks.length > 0 && this.robot.hasCapability(QuirksCapability.TYPE)) {
            const quirksCapability = this.robot.capabilities[QuirksCapability.TYPE];
            for (const quirk of snapshot.quirks) {
                await quirksCapability.setQuirkValue(quirk.id, quirk.value);
            }
        }

        if (snapshot.cleanRoute !== undefined && this.robot.hasCapability(CleanRouteControlCapability.TYPE)) {
            await this.robot.capabilities[CleanRouteControlCapability.TYPE].setRoute(snapshot.cleanRoute);
        }

        const toggleCapabilityByKey = TOGGLE_CAPABILITY_BY_KEY;
        for (const [key, capabilityType] of Object.entries(toggleCapabilityByKey)) {
            if (snapshot.toggles[key] !== undefined && this.robot.hasCapability(capabilityType)) {
                const capability = this.robot.capabilities[capabilityType];
                if (snapshot.toggles[key]) {
                    await capability.enable();
                } else {
                    await capability.disable();
                }
            }
        }

        const presetCapabilityByType = {
            [CleaningTemplatesCapability.PRE_ACTION_TYPE.FAN_SPEED_CONTROL]: FanSpeedControlCapability.TYPE,
            [CleaningTemplatesCapability.PRE_ACTION_TYPE.WATER_USAGE_CONTROL]: WaterUsageControlCapability.TYPE,
            [CleaningTemplatesCapability.PRE_ACTION_TYPE.OPERATION_MODE_CONTROL]: OperationModeControlCapability.TYPE
        };
        for (const preset of snapshot.presets) {
            const capabilityType = presetCapabilityByType[preset.type];
            if (capabilityType && this.robot.hasCapability(capabilityType)) {
                await this.robot.capabilities[capabilityType].selectPreset(preset.value);
            }
        }
    }

    badRequest(message) {
        const err = /** @type {Error & {statusCode: number}} */ (new Error(message));
        err.statusCode = 400;
        return err;
    }

    notFound(message) {
        const err = /** @type {Error & {statusCode: number}} */ (new Error(message));
        err.statusCode = 404;
        return err;
    }

    conflict(message) {
        const err = /** @type {Error & {statusCode: number}} */ (new Error(message));
        err.statusCode = 409;
        return err;
    }
}

CleaningTemplatesCapability.TYPE = "CleaningTemplatesCapability";

CleaningTemplatesCapability.ACTION_TYPE = Object.freeze({
    FULL_CLEANUP: "full_cleanup",
    SEGMENT_CLEANUP: "segment_cleanup",
    ZONE_CLEANUP: "zone_cleanup"
});

CleaningTemplatesCapability.PRE_ACTION_TYPE = Object.freeze({
    FAN_SPEED_CONTROL: "fan_speed_control",
    WATER_USAGE_CONTROL: "water_usage_control",
    OPERATION_MODE_CONTROL: "operation_mode_control"
});

module.exports = CleaningTemplatesCapability;
