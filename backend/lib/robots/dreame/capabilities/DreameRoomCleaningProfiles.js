const DreameMapParser = require("../DreameMapParser");
const RobotFirmwareError = require("../../../core/RobotFirmwareError");
const {createHash} = require("node:crypto");
const {StatusStateAttribute} = require("../../../entities/state/attributes");

const PROFILE_SWITCH = {siid: 4, piid: 26};
const MAP_CONFIRMATION_TIMEOUT = 30000;

/** @typedef {{suction: number, wetness: number, repetitions: number, mode: number}} RoomProfile */
/** @typedef {{mapId: number, rows: Array<[string, number[]]>, order: string[], hasOrder: boolean, revision: string,
 * segments: import("../../../entities/core/ValetudoMapSegment")[], names: Record<string, string>}} RoomSnapshot */
/** @typedef {{payload: object, confirmed: (snapshot: RoomSnapshot) => boolean}} RoomCommand */

class DreameRoomCleaningProfiles {
    /** @param {import("./DreameMapSegmentTypeCapability")} capability */
    constructor(capability) {
        this.capability = capability;
        this.robot = capability.robot;
        this.writing = false;
        /** @type {Map<number, {confirmations: RoomCommand["confirmed"][], deadline: number}>} */
        this.pending = new Map();
    }

    /** @returns {RoomSnapshot|null} */
    snapshot() {
        const map = this.robot.state.map;
        const mapId = map?.metaData?.vendorMapId;
        const cleaningData = map && DreameMapParser.getRoomCleaningData(map);

        if (!map || !Number.isSafeInteger(mapId) || mapId <= 0 ||
            map.metaData.defaultMap || map.metaData.dreamePendingMapChange || !cleaningData) {
            return null;
        }

        const segments = map.getSegments();
        const roomIds = new Set(segments.map(segment => segment.id));

        // Profiles of segments that no longer exist on the map (e.g. rooms removed
        // with the map editor) are ignored instead of invalidating all profiles.
        // The firmware does not clean up those orphaned profiles itself.
        /** @type {Array<[string, number[]]>} */
        const rows = Object.entries(cleaningData.profiles).filter(([id]) => roomIds.has(id));

        if (!rows.length || rows.some(([id, row]) =>
            !/^[1-9]\d*$/.test(id) || !Number.isSafeInteger(Number(id)) ||
            !Array.isArray(row) || row.length !== 6 || !row.every(Number.isSafeInteger)
        )) {
            return null;
        }

        const rawOrder = cleaningData.order;
        /** @type {Map<string, number>} */
        const positions = new Map();
        if (Array.isArray(rawOrder) && rawOrder.length) {
            for (const entry of rawOrder) {
                if (!entry || typeof entry !== "object") {
                    continue;
                }
                for (const [id, position] of Object.entries(entry)) {
                    if (roomIds.has(id) && Number.isSafeInteger(position) && position > 0) {
                        positions.set(id, position);
                    }
                }
            }
        } else {
            for (const [id, row] of rows) {
                if (row[3] > 0) {
                    positions.set(id, row[3]);
                }
            }
        }
        const order = rows.map(([id]) => id).sort((a, b) => {
            return (positions.get(a) ?? Infinity) - (positions.get(b) ?? Infinity) || Number(a) - Number(b);
        });
        const hasOrder = positions.size > 0;
        const storedNames = this.robot.config?.get("robot")?.implementationSpecificConfig?.roomNames?.[mapId] ?? {};
        const names = Object.fromEntries([...roomIds].filter(id => typeof storedNames[id] === "string")
            .map(id => [id, storedNames[id]]));
        const revision = createHash("sha256").update(JSON.stringify([mapId, rows, order, hasOrder, names,
            segments.map(segment => [segment.id, segment.type, segment.index])])).digest("hex");

        const snapshot = {mapId: mapId, rows: rows, order: order, hasOrder: hasOrder, revision: revision, segments: segments,
            names: names};
        if (this.pending.get(mapId)?.confirmations.every(confirmed => confirmed(snapshot))) {
            this.pending.delete(mapId);
        }

        return snapshot;
    }

    /**
     * The L40 also returns legacy water settings packed alongside the mopping route.
     * Convert them for display, keeping the original encoding until wetness is edited.
     *
     * @param {number[]} row
     */
    static getWetness(row) {
        const packedWater = ((row[5] >> 8) & 0xF) || ((row[5] >> 4) & 0xF);
        return [5, 16, 27][packedWater - 1] ?? row[1];
    }

    /** @param {string} [segmentId] */
    async getProfile(segmentId) {
        const snapshot = this.snapshot();
        const id = segmentId ?? snapshot?.order[0];
        const row = snapshot?.rows.find(([room]) => room === id)?.[1];
        if (!snapshot || !row) {
            return null;
        }

        const enabled = await this.robot.miotHelper.readProperty(PROFILE_SWITCH.siid, PROFILE_SWITCH.piid);

        const waiting = this.pending.get(snapshot.mapId);
        const pending = waiting !== undefined && Date.now() < waiting.deadline;
        return {
            revision: snapshot.revision,
            pending: pending,
            unconfirmed: waiting !== undefined && !pending,
            enabled: enabled === 1,
            position: snapshot.order.indexOf(id) + 1,
            order: snapshot.order,
            names: snapshot.names,
            customOrder: snapshot.hasOrder,
            profile: {
                suction: row[0],
                wetness: DreameRoomCleaningProfiles.getWetness(row),
                repetitions: row[2],
                mode: row[4]
            }
        };
    }

    assertDocked() {
        const status = this.robot.state.getFirstMatchingAttribute({attributeClass: StatusStateAttribute.name});
        if (status?.value !== StatusStateAttribute.VALUE.DOCKED || status.flag !== StatusStateAttribute.FLAG.NONE) {
            throw new Error("The robot must be docked with no paused cleaning job.");
        }
    }

    /** @param {boolean} enabled */
    async setEnabled(enabled) {
        await this.validateEnabled(enabled);
        await this.robot.miotHelper.writeProperty(PROFILE_SWITCH.siid, PROFILE_SWITCH.piid, enabled ? 1 : 0);
    }

    /** @param {boolean} enabled */
    async validateEnabled(enabled) {
        if (typeof enabled !== "boolean") {
            throw new Error("Invalid room profiles setting.");
        }
        this.assertDocked();
        const strategy = /** @type {import("../../../core/capabilities/CleaningStrategyCapability") | undefined} */ (
            this.robot.capabilities.CleaningStrategyCapability
        );
        if (enabled && strategy && await strategy.strategy.getter() !== "off") {
            throw new Error("Turn off CleanGenius before enabling room cleaning profiles.");
        }
        this.assertDocked();
    }

    /** @param {RoomProfile} profile */
    static validateProfile(profile) {
        if (!profile || ![profile.suction, profile.wetness, profile.repetitions, profile.mode].every(Number.isInteger) ||
            profile.suction < 0 || profile.suction > 3 || profile.wetness < 1 || profile.wetness > 32 ||
            profile.repetitions < 1 || profile.repetitions > 3 || profile.mode < 0 || profile.mode > 2) {
            throw new Error("Invalid room cleaning profile.");
        }
    }

    /** @param {Map<string, RoomProfile>} profiles
     *  @param {Array<[string, number[]]>} rows
     */
    static buildProfileTable(profiles, rows) {
        return rows.map(([id, row]) => {
            const profile = profiles.get(id);
            if (!profile) {
                return [Number(id), row[0], row[1], row[2], row[4], row[5]];
            }
            const wetnessChanged = profile.wetness !== DreameRoomCleaningProfiles.getWetness(row);
            return [
                Number(id), profile.suction, wetnessChanged ? profile.wetness : row[1],
                profile.repetitions, profile.mode, wetnessChanged ? row[5] & ~0xFF0 : row[5]
            ];
        });
    }

    /**
     * @param {string} segmentId
     * @param {string} revision
     * @param {RoomProfile} profile
     */
    async setProfile(segmentId, revision, profile) {
        DreameRoomCleaningProfiles.validateProfile(profile);
        await this.write(segmentId, revision, snapshot => {
            const current = snapshot.rows.find(([id]) => id === segmentId)?.[1];
            if (current && current[0] === profile.suction && current[2] === profile.repetitions &&
                current[4] === profile.mode && DreameRoomCleaningProfiles.getWetness(current) === profile.wetness) {
                return null;
            }

            return {customeClean: DreameRoomCleaningProfiles.buildProfileTable(new Map([[segmentId, profile]]), snapshot.rows)};
        });
    }

    /**
     * @param {string} segmentId
     * @param {string} revision
     * @param {number} position
     */
    async setOrder(segmentId, revision, position) {
        await this.write(segmentId, revision, snapshot => {
            if (!Number.isInteger(position) || position < 1 || position > snapshot.order.length) {
                throw new Error("Invalid room position.");
            }
            if (snapshot.hasOrder && snapshot.order[position - 1] === segmentId) {
                return null;
            }

            const order = snapshot.order.filter(id => id !== segmentId);
            order.splice(position - 1, 0, segmentId);
            return {cleanareaorder: order.map((id, index) => ({[id]: index + 1}))};
        });
    }

    /**
     * @param {string} segmentId
     * @param {string} revision
     * @param {(snapshot: NonNullable<ReturnType<DreameRoomCleaningProfiles["snapshot"]>>) => object|null} buildPayload
     */
    async write(segmentId, revision, buildPayload) {
        this.assertDocked();
        const snapshot = this.snapshot();
        if (!snapshot || !snapshot.rows.some(([id]) => id === segmentId)) {
            throw new Error("Room settings are unavailable for this map.");
        }
        const payload = buildPayload(snapshot);
        if (!payload) {
            return;
        }
        await this.publishCommands(snapshot, revision, [{payload: payload, confirmed: current => current.revision !== revision}]);
    }

    /**
     * @param {string} revision
     * @param {{profiles?: Record<string, RoomProfile>, order?: string[], types?: Record<string, number>,
     * names?: Record<string, string>, enabled?: boolean}} draft
     */
    async publish(revision, draft) {
        this.assertDocked();
        const snapshot = this.snapshot();
        if (!snapshot) {
            throw new Error("Room settings are unavailable for this map.");
        }
        const profiles = new Map(Object.entries(draft.profiles ?? {}));
        /** @type {RoomCommand[]} */
        const commands = [];
        for (const [id, profile] of profiles) {
            if (!snapshot.order.includes(id)) {
                throw new Error("Unknown room profile.");
            }
            DreameRoomCleaningProfiles.validateProfile(profile);
        }
        if (profiles.size) {
            commands.push({
                payload: {customeClean: DreameRoomCleaningProfiles.buildProfileTable(profiles, snapshot.rows)},
                confirmed: current => [...profiles].every(([id, profile]) => {
                    const row = current.rows.find(([room]) => room === id)?.[1];
                    return row && row[0] === profile.suction && row[2] === profile.repetitions && row[4] === profile.mode &&
                        DreameRoomCleaningProfiles.getWetness(row) === profile.wetness;
                })
            });
        }
        if (draft.order !== undefined) {
            if (!Array.isArray(draft.order) || draft.order.length !== snapshot.order.length ||
                new Set(draft.order).size !== snapshot.order.length || draft.order.some(id => !snapshot.order.includes(id))) {
                throw new Error("Invalid cleaning order.");
            }
            commands.push({
                payload: {cleanareaorder: draft.order.map((id, index) => ({[id]: index + 1}))},
                confirmed: current => current.hasOrder && current.order.length === draft.order.length &&
                    draft.order.every((id, index) => id === current.order[index])
            });
        }
        const types = Object.entries(draft.types ?? {});
        const existing = snapshot.segments.map(({id, type, index}) => ({id: id, type: type, index: index}));
        for (const [id, type] of types) {
            const segment = existing.find(room => room.id === id);
            if (!segment) {
                throw new Error("Unknown room type target.");
            }
            const index = this.capability.computeTypeIndex(id, type, existing);
            commands.push({
                payload: this.capability.buildTypePayload(id, type, index, snapshot.mapId),
                confirmed: current => current.segments.some(segment => segment.id === id && segment.type === type && segment.index === index)
            });
            segment.type = type;
            segment.index = index;
        }

        const names = Object.entries(draft.names ?? {});
        for (const [id, name] of names) {
            if (!snapshot.segments.some(segment => segment.id === id) || typeof name !== "string" ||
                name.length > 64 || Array.from(name).some(character => {
                const code = character.charCodeAt(0);
                return code < 32 || (code >= 127 && code <= 159);
            })) {
                throw new Error("Invalid room name.");
            }
        }

        await this.publishCommands(snapshot, revision, commands, draft.enabled, names);
    }

    /**
     * @param {RoomSnapshot} snapshot
     * @param {string} revision
     * @param {RoomCommand[]} commands
     * @param {boolean} [enabled]
     * @param {Array<[string, string]>} [names]
     */
    async publishCommands(snapshot, revision, commands, enabled, names = []) {
        const waiting = this.pending.get(snapshot.mapId);
        if (this.writing || (waiting && Date.now() < waiting.deadline) || snapshot.revision !== revision) {
            throw new Error("Room settings have changed or are waiting for a map update. Reload them before saving.");
        }

        const {miot_actions, miot_properties} = this.capability;
        this.writing = true;
        const confirmations = [];
        try {
            if (enabled !== undefined) {
                await this.validateEnabled(enabled);
            }
            for (const {payload, confirmed} of commands) {
                this.assertDocked();
                if (this.robot.state.map?.metaData?.vendorMapId !== snapshot.mapId) {
                    throw new Error("The active map changed while publishing room settings.");
                }
                const result = await this.robot.sendCommand("action", {
                    did: this.robot.deviceId,
                    siid: miot_actions.map_edit.siid,
                    aiid: miot_actions.map_edit.aiid,
                    in: [{piid: miot_properties.mapDetails.piid, value: JSON.stringify(payload)}]
                }, {timeout: 5000});
                const response = result?.out?.find(item => item.piid === miot_properties.actionResult.piid);
                if (result?.code !== 0 || response?.value !== 0) {
                    throw new RobotFirmwareError("Room settings rejected by firmware.");
                }
                confirmations.push(confirmed);
            }
            if (enabled !== undefined) {
                this.assertDocked();
                await this.robot.miotHelper.writeProperty(PROFILE_SWITCH.siid, PROFILE_SWITCH.piid, enabled ? 1 : 0);
            }
            if (names.length) {
                if (this.robot.state.map?.metaData?.vendorMapId !== snapshot.mapId) {
                    throw new Error("The active map changed while publishing room names.");
                }
                // Firmware-native names use type 0. Keep labels separate from firmware room types.
                const config = this.robot.config.get("robot");
                const settings = config.implementationSpecificConfig ?? {};
                const roomNames = {...settings.roomNames};
                const current = {...roomNames[snapshot.mapId]};
                for (const [id, name] of names) {
                    if (name.trim()) {
                        current[id] = name.trim();
                    } else {
                        delete current[id];
                    }
                }
                roomNames[snapshot.mapId] = current;
                this.robot.config.set("robot", {...config, implementationSpecificConfig: {...settings, roomNames: roomNames}});
            }
        } finally {
            if (confirmations.length > 0) {
                this.pending.set(snapshot.mapId, {confirmations: confirmations, deadline: Date.now() + MAP_CONFIRMATION_TIMEOUT});
                this.robot.pollMap();
            }
            this.writing = false;
        }
    }
}

module.exports = DreameRoomCleaningProfiles;
