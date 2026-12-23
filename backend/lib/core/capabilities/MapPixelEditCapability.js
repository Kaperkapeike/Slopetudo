const Capability = require("./Capability");
const NotImplementedError = require("../NotImplementedError");
const ExperimentalToggle = require("./ExperimentalToggle");

/**
 * Capability for pixel-level editing of the vendor map persistence file
 * (Dreame /data/ri/<mapid>.dat2) via the byte-preserving DreameMapFileAdapter.
 *
 * Exposes the editable frame components (outer + optional rism) and applies
 * targeted pixel edits. Distinct from MapStructureEditCapability, which edits
 * vendor metadata (walls_info/doorInfoV3) through firmware MIoT commands —
 * this capability edits the persistence file directly and therefore requires
 * a robot reboot to take effect.
 *
 * Gated behind the same experimental toggle as MapStructureEditCapability
 * because writing the persistence file directly bypasses firmware validation.
 *
 * @template {import("../ValetudoRobot")} T
 * @extends Capability<T>
 */
class MapPixelEditCapability extends Capability {
    /**
     * @param {import("../../Configuration")} config
     * @returns {boolean}
     */
    static isEnabled(config) {
        return ExperimentalToggle.isEnabled(config, MapPixelEditCapability.CONFIG_KEY);
    }

    /**
     * Returns the editable frame components of the current map persistence file.
     *
     * @returns {Promise<{outer: object, rism: object|null, filePath: string}>}
     */
    async getFrames() {
        throw new NotImplementedError();
    }

    /**
     * Applies targeted pixel edits and writes the persistence file back.
     *
     * @param {{frame: string, edits: Array<object>}} edit
     * @returns {Promise<void>}
     */
    async applyPixelEdits(edit) {
        throw new NotImplementedError();
    }

    /**
     * Returns the current vendor segment-map PNG layer (the active segmentation
     * state the firmware loads, e.g. DivideMap/<mapid>/segmented_map_with_obstacle_large.png).
     *
     * @returns {Promise<{filePath: string, width: number, height: number, sha256: string, imageBase64: string, canUndo?: boolean}>}
     */
    async getPngLayer() {
        throw new NotImplementedError();
    }

    /**
     * Dry-run: applies bounded pixel edits to the PNG layer without writing.
     * Requires the sha256 of the version the edits were computed against.
     *
     * @param {{baseSha256: string, edits: Array<{x: number, y: number, value: number}>}} edit
     * @returns {Promise<{sha256: string, imageBase64: string, applied: number, rejected: Array<object>}>}
     */
    async previewPngEdits(edit) {
        throw new NotImplementedError();
    }

    /**
     * Applies bounded pixel edits to the PNG layer and writes the file back
     * atomically. Only writes when baseSha256 matches the current file content
     * (optimistic concurrency); otherwise rejects with a conflict error.
     *
     * @param {{baseSha256: string, edits: Array<{x: number, y: number, value: number}>}} edit
     * @returns {Promise<{sha256: string, applied: number, rejected: Array<object>}>}
     */
    async applyPngEdits(edit) {
        throw new NotImplementedError();
    }

    /** @param {{baseSha256: string}} edit */
    async undoPngEdits(edit) {
        throw new NotImplementedError();
    }

    getType() {
        return MapPixelEditCapability.TYPE;
    }
}

MapPixelEditCapability.TYPE = "MapPixelEditCapability";

MapPixelEditCapability.CONFIG_KEY = "mapPixelEditEnabled";

module.exports = MapPixelEditCapability;
