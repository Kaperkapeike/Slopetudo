const DreameAppMapLayer = require("../DreameAppMapLayer");
const DreameFineLargeLayer = require("../DreameFineLargeLayer");
const DreameMapFileAdapter = require("../DreameMapFileAdapter");
const DreameMapPngAdapter = require("../DreameMapPngAdapter");
const DreameYxmapLayer = require("../DreameYxmapLayer");
const fs = require("fs");
const Logger = require("../../../Logger");
const MapPixelEditCapability = require("../../../core/capabilities/MapPixelEditCapability");
const path = require("path");
const {randomUUID} = require("node:crypto");

/**
 * Verified coordinate transforms between the DivideMap segment PNG (222x198,
 * 50 mm/px) and the other persistence layers. All empirically calibrated on
 * L40 Ultra firmware 4.3.9_1782:
 *
 * - PNG -> YXMap (history_decomposed_map): pixelToCell(x, y, -950, -9450),
 *   99.94 % forward / 100 % reverse against the original ri.
 * - PNG -> app_map.bin: (x+1, y+1), column-major payload, 944/944 ghost px.
 * - PNG -> fine_large.bin: 2x2 cell block gx=4058+2x(+1), gy=3718+2y(+1),
 *   reproduces the independent fine_large calibration metrics exactly
 *   (empty->v0 94.4 %, floor->v1 70.2 % vs. reference 94.4 %/70.3 %).
 *
 * Note: PNG row 0 is the BOTTOM edge (y-min), same orientation as rism.
 */
const PNG_TO_YXMAP_LEFT_MM = -950;
const PNG_TO_YXMAP_TOP_MM = -9450;
const PNG_TO_FINE_GX_BASE = 4058;
const PNG_TO_FINE_GY_BASE = 3718;

/** @typedef {{file: string, before: Buffer|null, after: Buffer|null}} MapFileChange */
/** @typedef {{file: string, before: string, sha256: string}} UndoFile */

/**
 * Dreame implementation of MapPixelEditCapability.
 *
 * Edits the map persistence file /data/ri/<mapid>.dat2 directly via
 * DreameMapFileAdapter (byte-preserving frame writer).
 *
 * LIVE FINDING (2026-12-23, see findings-map-persistence.md section 11):
 * the file IS loaded at boot and deleted (one-shot, _LoadRIV2), but
 * last_app_map/rism is a DERIVED app frame that the firmware regenerates
 * from the authoritative YXMap layers (yxmap_value, extend_msgs) on save.
 * Edits limited to the rism frame therefore do NOT persist on the robot.
 * Authoritative-layer editing is work in progress.
 *
 * The target file is derived from the current vendor map id when available,
 * otherwise overridable via robot.implementationSpecificConfig.mapFilePath
 * (used for local development against file copies).
 *
 * @template {import("../../../core/ValetudoRobot")} T
 * @extends MapPixelEditCapability<T>
 */
class DreameMapPixelEditCapability extends MapPixelEditCapability {
    /**
     * @param {object} options
     * @param {T} options.robot
     */
    constructor(options) {
        super(options);
        this.configuredFilePath = options.robot.config.get("robot")?.implementationSpecificConfig?.mapFilePath;
    }

    /**
     * @returns {string} absolute path of the persistence file to edit
     * @private
     */
    _resolveFilePath() {
        if (this.configuredFilePath) {
            return this.configuredFilePath;
        }
        const mapId = this.robot.state.map?.metaData?.vendorMapId;
        if (mapId === undefined || mapId === null) {
            throw new Error("No vendor map id available and no mapFilePath configured");
        }
        return path.join("/data/ri", mapId + ".dat2");
    }

    /**
     * @returns {Promise<{outer: object, rism: object|null, filePath: string}>}
     */
    async getFrames() {
        const filePath = this._resolveFilePath();
        const frames = DreameMapFileAdapter.loadFrames(filePath);

        const serialize = (components) => components && ({
            width: components.width,
            height: components.height,
            pixelSize: components.pixelSize,
            mapType: components.mapType,
            imageBase64: components.imageData.toString("base64"),
            headerBase64: components.headerBytes.toString("base64")
        });

        return {
            filePath: filePath,
            outer: serialize(frames.outer),
            rism: serialize(frames.rism)
        };
    }

    /**
     * @param {{frame: string, edits: Array<{x: number, y: number, type?: number, segmentId?: number, isWall?: number, isCarpet?: number}>}} edit
     * @returns {Promise<void>}
     */
    async applyPixelEdits(edit) {
        if (!edit || (edit.frame !== "outer" && edit.frame !== "rism") || !Array.isArray(edit.edits)) {
            throw new Error("Invalid pixel edit payload");
        }

        const filePath = this._resolveFilePath();
        const frames = DreameMapFileAdapter.loadFrames(filePath);
        const components = edit.frame === "rism" ? frames.rism : frames.outer;

        if (!components) {
            throw new Error("Requested frame not present: " + edit.frame);
        }

        const setter = edit.frame === "rism" ?
            DreameMapFileAdapter.setPixelRism :
            DreameMapFileAdapter.setPixelRegular;

        for (const e of edit.edits) {
            setter(components, e.x, e.y, e);
        }

        DreameMapFileAdapter.writeFrames(filePath, frames);
        Logger.info("MapPixelEdit: applied " + edit.edits.length + " pixel edits to " + edit.frame + " in " + filePath);
    }

    // ------------------------------------------------------------------
    // PNG segment-map layer (active segmentation state, live-verified:
    // edits here become visible in the regenerated app map after reboot)
    // ------------------------------------------------------------------

    /**
     * @returns {string} absolute path of the segment-map PNG layer to edit
     * @private
     */
    _resolvePngPath() {
        const configured = this.robot.config.get("robot")?.implementationSpecificConfig?.mapSegmentPngPath;
        if (configured) {
            return configured;
        }
        const mapId = this.robot.state.map?.metaData?.vendorMapId;
        if (mapId === undefined || mapId === null) {
            throw new Error("No vendor map id available and no mapSegmentPngPath configured");
        }
        return path.join("/data/DivideMap", String(mapId), "segmented_map_with_obstacle_large.png");
    }

    /**
     * Loads and decodes the current PNG layer.
     *
     * @returns {{filePath: string, buf: Buffer, image: object, sha256: string}}
     * @private
     */
    _loadPngLayer() {
        const filePath = this._resolvePngPath();
        const buf = fs.readFileSync(filePath);
        return {
            filePath: filePath,
            buf: buf,
            image: DreameMapPngAdapter.decode(buf),
            sha256: DreameMapPngAdapter.sha256(buf)
        };
    }

    /**
     * Validates the edit payload and the optimistic-concurrency hash.
     *
     * @param {{baseSha256: string, edits: Array<object>}} edit
     * @param {string} currentSha256
     * @private
     */
    _validatePngEdit(edit, currentSha256) {
        if (!edit || typeof edit.baseSha256 !== "string" || !Array.isArray(edit.edits)) {
            throw new Error("Invalid PNG edit payload: baseSha256 and edits[] required");
        }
        if (edit.baseSha256 !== currentSha256) {
            const err = new Error(
                "PNG layer changed since load (baseSha256 mismatch). Reload the layer and re-apply your edits."
            );
            /** @type {{code?: string}} */ (err).code = "PNG_LAYER_CONFLICT";
            throw err;
        }
    }

    /**
     * @returns {Promise<{filePath: string, width: number, height: number, sha256: string, imageBase64: string, canUndo: boolean}>}
     */
    async getPngLayer() {
        const layer = this._loadPngLayer();
        const undo = this._readUndo();
        return {
            filePath: layer.filePath,
            width: layer.image.width,
            height: layer.image.height,
            sha256: layer.sha256,
            imageBase64: layer.buf.toString("base64"),
            canUndo: undo?.files[0]?.file === layer.filePath && undo.files[0].sha256 === layer.sha256
        };
    }

    _undoPath() {
        const config = this.robot.config.get("robot")?.implementationSpecificConfig;
        const root = config?.mapPixelEditDataRoot ?? (config?.mapSegmentPngPath ? path.dirname(config.mapSegmentPngPath) : "/data");
        return path.join(root, ".valetudo-map-editor-undo.json");
    }

    /** @returns {{buffer: Buffer, files: UndoFile[]}|null} */
    _readUndo() {
        try {
            const buffer = fs.readFileSync(this._undoPath());
            return {buffer: buffer, files: JSON.parse(buffer.toString())};
        } catch (error) {
            if (error.code === "ENOENT") {
                return null;
            }
            throw error;
        }
    }

    /** @param {MapFileChange[]} changes */
    _replaceFiles(changes) {
        const suffix = ".valetudo-tmp-" + randomUUID();
        const staged = [];
        const activated = [];
        try {
            for (const change of changes) {
                const stat = fs.statSync(change.file, {throwIfNoEntry: false});
                const current = stat ? fs.readFileSync(change.file) : null;
                if (current === null ? change.before !== null : !change.before?.equals(current)) {
                    throw Object.assign(new Error("Map files changed since the edit. Reload the map before continuing."), {code: "PNG_LAYER_CONFLICT"});
                }
                const replacement = change.file + suffix;
                const backup = replacement + ".previous";
                const mode = stat?.mode ?? 0o600;
                staged.push({change: change, replacement: replacement, backup: backup});
                if (change.after !== null) {
                    fs.writeFileSync(replacement, change.after, {mode: mode, flag: "wx"});
                }
                if (current !== null) {
                    fs.writeFileSync(backup, current, {mode: mode, flag: "wx"});
                }
            }

            for (const entry of staged) {
                if (entry.change.after === null) {
                    fs.unlinkSync(entry.change.file);
                } else {
                    fs.renameSync(entry.replacement, entry.change.file);
                }
                activated.push(entry);
            }
        } catch (error) {
            for (const entry of activated.reverse()) {
                try {
                    if (entry.change.before === null) {
                        fs.unlinkSync(entry.change.file);
                    } else {
                        fs.renameSync(entry.backup, entry.change.file);
                    }
                } catch (rollbackError) {
                    Logger.error("Map edit rollback failed. Recovery file retained at " + entry.backup, rollbackError);
                    staged.splice(staged.indexOf(entry), 1);
                }
            }
            throw error;
        } finally {
            for (const {replacement, backup} of staged) {
                fs.rmSync(replacement, {force: true});
                fs.rmSync(backup, {force: true});
            }
        }
    }

    /** @param {{baseSha256: string}} edit */
    async undoPngEdits(edit) {
        const layer = this._loadPngLayer();
        const undo = this._readUndo();
        if (edit?.baseSha256 !== layer.sha256 || undo?.files[0]?.file !== layer.filePath || undo.files[0].sha256 !== layer.sha256) {
            throw Object.assign(new Error("The last saved edit is no longer available for this map."), {code: "PNG_LAYER_CONFLICT"});
        }

        /** @type {MapFileChange[]} */
        const changes = undo.files.map(entry => {
            const current = fs.existsSync(entry.file) ? fs.readFileSync(entry.file) : null;
            if (!current || DreameMapPngAdapter.sha256(current) !== entry.sha256) {
                throw Object.assign(new Error("A map layer changed after the last edit."), {code: "PNG_LAYER_CONFLICT"});
            }
            return {file: entry.file, before: current, after: Buffer.from(entry.before, "base64")};
        });
        changes.push({file: this._undoPath(), before: undo.buffer, after: null});
        this._replaceFiles(changes);
    }

    /**
     * @param {{baseSha256: string, edits: Array<{x: number, y: number, value: number}>}} edit
     * @returns {Promise<{sha256: string, imageBase64: string, applied: number, rejected: Array<object>}>}
     */
    async previewPngEdits(edit) {
        const layer = this._loadPngLayer();
        this._validatePngEdit(edit, layer.sha256);

        const result = DreameMapPngAdapter.applyEdits(layer.image, edit.edits);
        const outBuf = DreameMapPngAdapter.encode({
            width: layer.image.width,
            height: layer.image.height,
            pixels: result.pixels
        });

        return {
            sha256: DreameMapPngAdapter.sha256(outBuf),
            imageBase64: outBuf.toString("base64"),
            applied: result.applied,
            rejected: result.rejected
        };
    }

    /**
     * Whether the multi-layer pipeline is enabled. When enabled, null edits
     * (value === 0) from the existing editor delete function are written
     * SIMULTANEOUSLY to all persistence layers the firmware derives the map
     * from, so a deleted area stays deleted across reboot AND clean start.
     *
     * Disabled by default; enable via
     * robot.implementationSpecificConfig.mapPixelEditMultiLayer = true.
     *
     * @returns {boolean}
     * @private
     */
    _isMultiLayerEnabled() {
        return this.robot.config.get("robot")?.implementationSpecificConfig?.mapPixelEditMultiLayer === true;
    }

    /**
     * Resolves the paths of the additional layers relative to the vendor map id.
     *
     * @returns {{mapId: string, divideMapDir: string, slamDir: string, riFile: string}}
     * @private
     */
    _resolveMultiLayerPaths() {
        const mapId = this.robot.state.map?.metaData?.vendorMapId;
        if (mapId === undefined || mapId === null) {
            throw new Error("No vendor map id available for multi-layer edit");
        }
        // Data root overridable for local development/tests against file copies
        // (same pattern as mapFilePath / mapSegmentPngPath).
        const root = this.robot.config.get("robot")?.implementationSpecificConfig?.mapPixelEditDataRoot || "/data";
        return {
            mapId: String(mapId),
            divideMapDir: path.join(root, "DivideMap", String(mapId)),
            slamDir: path.join(root, "map", String(mapId)),
            riFile: path.join(root, "ri", String(mapId) + ".dat2")
        };
    }

    /**
     * Writes null edits (value === 0) to one additional segment PNG.
     * Only pixels whose current value is non-zero are changed.
     *
     * @param {string} filePath
     * @param {Array<{x: number, y: number, value: number}>} nullEdits
     * @param {MapFileChange[]} changes
     * @returns {{file: string, changed: number}}
     * @private
     */
    _nullSegmentPng(filePath, nullEdits, changes) {
        const buf = fs.readFileSync(filePath);
        const image = DreameMapPngAdapter.decode(buf);
        const edits = nullEdits
            .filter(e => e.x >= 0 && e.y >= 0 && e.x < image.width && e.y < image.height)
            .map(e => ({x: e.x, y: e.y, value: 0}));
        if (edits.length === 0) {
            return {file: filePath, changed: 0};
        }
        const result = DreameMapPngAdapter.applyEdits(image, edits);
        if (result.applied === 0) {
            return {file: filePath, changed: 0};
        }
        const outBuf = DreameMapPngAdapter.encode({
            width: image.width,
            height: image.height,
            pixels: result.pixels
        });
        changes.push({file: filePath, before: buf, after: outBuf});
        return {file: filePath, changed: result.applied};
    }

    /**
     * Applies the null edits to all additional persistence layers.
     * Each layer is attempted independently; failures are collected and
     * returned instead of aborting the whole operation, so a partially
     * writable robot never loses the primary PNG edit.
     *
     * Scope (phase 1): only null edits (value === 0) are propagated.
     * cleanarea_order and ori_instance_sgm_map.png (different resolution,
     * transform not calibrated) are intentionally not touched yet.
     *
     * @param {Array<{x: number, y: number, value: number}>} edits all draft edits
     * @param {MapFileChange[]} changes
     * @returns {{layers: Array<{file: string, changed?: number, error?: string}>}}
     * @private
     */
    _prepareNullEditsToAdditionalLayers(edits, changes) {
        const nullEdits = edits.filter(e => e.value === 0);
        const layers = [];
        if (nullEdits.length === 0) {
            return {layers: layers};
        }

        const paths = this._resolveMultiLayerPaths();

        // 1) Additional segment PNGs (same 222x198 geometry as the primary layer)
        for (const name of ["segmented_map_large.png", "dec_map_large.png", "last_seg_map_large.png"]) {
            const filePath = path.join(paths.divideMapDir, name);
            if (filePath === changes[0].file) {
                continue;
            }
            try {
                if (!fs.existsSync(filePath)) {
                    layers.push({file: filePath, error: "missing"});
                    continue;
                }
                layers.push(this._nullSegmentPng(filePath, nullEdits, changes));
            } catch (err) {
                layers.push({file: filePath, error: err.message});
            }
        }

        // 2) app_map.bin display geometry (column-major, PNG +1/+1)
        const appMapPath = path.join(paths.slamDir, "app_map.bin");
        try {
            const before = fs.readFileSync(appMapPath);
            const parsed = DreameAppMapLayer.parse(Buffer.from(before));
            let changed = 0;
            for (const e of nullEdits) {
                const app = DreameAppMapLayer.pngToApp(e.x, e.y);
                if (app.x < parsed.width && app.y < parsed.height &&
                    DreameAppMapLayer.getPixel(parsed, app.x, app.y) !== 0) {
                    DreameAppMapLayer.setPixel(parsed, app.x, app.y, 0);
                    changed++;
                }
            }
            if (changed > 0) {
                changes.push({file: appMapPath, before: before, after: DreameAppMapLayer.serialize(parsed)});
            }
            layers.push({file: appMapPath, changed: changed});
        } catch (err) {
            layers.push({file: appMapPath, error: err.message});
        }

        // 3) fine_large.bin SLAM grid (2x2 cell block per PNG pixel -> 0/unknown)
        const finePath = path.join(paths.slamDir, "fine_large.bin");
        try {
            const before = fs.readFileSync(finePath);
            const {hdr, raw} = DreameFineLargeLayer.parse(before);
            let changed = 0;
            for (const e of nullEdits) {
                for (const [gx, gy] of [
                    [PNG_TO_FINE_GX_BASE + 2 * e.x, PNG_TO_FINE_GY_BASE + 2 * e.y],
                    [PNG_TO_FINE_GX_BASE + 2 * e.x + 1, PNG_TO_FINE_GY_BASE + 2 * e.y],
                    [PNG_TO_FINE_GX_BASE + 2 * e.x, PNG_TO_FINE_GY_BASE + 2 * e.y + 1],
                    [PNG_TO_FINE_GX_BASE + 2 * e.x + 1, PNG_TO_FINE_GY_BASE + 2 * e.y + 1]
                ]) {
                    if (gx < hdr.xmin || gx > hdr.xmax || gy < hdr.ymin || gy > hdr.ymax) {
                        continue;
                    }
                    if (DreameFineLargeLayer.getProbability(hdr, raw, gx, gy) !== 0) {
                        DreameFineLargeLayer.setProbability(hdr, raw, gx, gy, 0);
                        changed++;
                    }
                }
            }
            if (changed > 0) {
                changes.push({file: finePath, before: before, after: DreameFineLargeLayer.serialize(hdr, raw)});
            }
            layers.push({file: finePath, changed: changed});
        } catch (err) {
            layers.push({file: finePath, error: err.message});
        }

        // 4) ri persistence: history_decomposed_map (authoritative segment layer)
        try {
            const before = fs.readFileSync(paths.riFile);
            const rawJson = JSON.parse(before.toString("utf8"));
            const parsedLayer = DreameMapFileAdapter.getYxmapLayer(rawJson, "history_decomposed_map");
            if (!parsedLayer) {
                layers.push({file: paths.riFile + "#history_decomposed_map", error: "layer absent"});
            } else {
                let changed = 0;
                for (const e of nullEdits) {
                    const cell = DreameYxmapLayer.pixelToCell(e.x, e.y, PNG_TO_YXMAP_LEFT_MM, PNG_TO_YXMAP_TOP_MM);
                    if (DreameYxmapLayer.getCell(parsedLayer, cell.cellX, cell.cellY) !== 0) {
                        DreameYxmapLayer.setCell(parsedLayer, cell.cellX, cell.cellY, 0);
                        changed++;
                    }
                }
                if (changed > 0) {
                    DreameMapFileAdapter.setYxmapLayer(rawJson, "history_decomposed_map", parsedLayer);
                    changes.push({file: paths.riFile, before: before, after: Buffer.from(DreameMapFileAdapter.serializeRaw(rawJson))});
                }
                layers.push({file: paths.riFile + "#history_decomposed_map", changed: changed});
            }
        } catch (err) {
            layers.push({file: paths.riFile + "#history_decomposed_map", error: err.message});
        }

        return {layers: layers};
    }

    /**
     * @param {{baseSha256: string, edits: Array<{x: number, y: number, value: number}>}} edit
     * @returns {Promise<{sha256: string, applied: number, rejected: Array<object>, layers?: Array<object>}>}
     */
    async applyPngEdits(edit) {
        const layer = this._loadPngLayer();
        this._validatePngEdit(edit, layer.sha256);

        const result = DreameMapPngAdapter.applyEdits(layer.image, edit.edits);
        if (result.applied === 0) {
            throw new Error("No valid edits to apply");
        }

        const outBuf = DreameMapPngAdapter.encode({
            width: layer.image.width,
            height: layer.image.height,
            pixels: result.pixels
        });

        /** @type {MapFileChange[]} */
        const changes = [{file: layer.filePath, before: layer.buf, after: outBuf}];

        const response = {
            sha256: DreameMapPngAdapter.sha256(outBuf),
            applied: result.applied,
            rejected: result.rejected
        };

        // Multi-layer pipeline (phase 1): propagate null edits to all layers
        if (this._isMultiLayerEnabled()) {
            try {
                const multi = this._prepareNullEditsToAdditionalLayers(edit.edits, changes);
                response.layers = multi.layers;
                const failed = multi.layers.filter(l => l.error && l.error !== "missing");
                Logger.info(
                    "MapPixelEdit: multi-layer null propagation done, " +
                    multi.layers.length + " layers attempted, " + failed.length + " failed"
                );
                for (const l of multi.layers) {
                    if (l.error && l.error !== "missing") {
                        Logger.warn("MapPixelEdit: layer " + l.file + " failed: " + l.error);
                    }
                }
            } catch (err) {
                Logger.warn("MapPixelEdit: multi-layer propagation aborted: " + err.message);
                response.layers = [{error: err.message}];
            }
        }

        if (changes.every(change => change.before.equals(change.after))) {
            return response;
        }
        const undoFiles = changes.map(change => ({
            file: change.file,
            before: change.before.toString("base64"),
            sha256: DreameMapPngAdapter.sha256(change.after)
        }));
        changes.push({file: this._undoPath(), before: this._readUndo()?.buffer ?? null, after: Buffer.from(JSON.stringify(undoFiles))});
        this._replaceFiles(changes);

        Logger.info(
            "MapPixelEdit: applied " + result.applied + " PNG layer edits to " + layer.filePath +
            (result.rejected.length > 0 ? " (" + result.rejected.length + " rejected)" : "")
        );
        return response;
    }
}

module.exports = DreameMapPixelEditCapability;
