const DreameMapParser = require("./DreameMapParser");
const DreameYxmapLayer = require("./DreameYxmapLayer");
const fs = require("fs");
const Logger = require("../../Logger");
const zlib = require("zlib");

/**
 * Adapter for the Dreame map persistence file (/data/ri/<mapid>.dat2).
 *
 * Format (live verified on L40 Ultra, firmware 4.3.9_1782):
 *
 * The file is JSON whose map values are Base64-encoded (URL-safe alphabet
 * -_, padding omitted). Relevant keys:
 *   - last_app_map:        Base64 -> zlib -> app map frame. On cleaning-log
 *                          frames (iscleanlog=true, ris=2) the actual map is
 *                          nested in the "rism" key (Base64 -> zlib again).
 *   - cleanarea_order:     JSON list of {<roomId>: <position>} — rooms missing
 *                          here are hidden (delsr), verified live.
 *   - extend_msgs:         list of {key,type,value}; "door_reuse_info" holds
 *                          doors as plain JSON, several YXMapU8 layers as
 *                          Base64 blobs with magic "NEWMV001_RI_V001".
 *   - virtual_wall_lines / virtual_wall_rects / ...: plain JSON lists.
 *
 * Read path is implemented and tested against a real 336.dat2.
 * Write path is NOT implemented yet — serializing the app map frame back
 * (deflate + Base64 + container preservation incl. rism nesting) is the
 * next step. Do not use this adapter to write files until then.
 */
class DreameMapFileAdapter {
    /**
     * Decodes the firmware's Base64 variant (URL-safe alphabet, no padding).
     *
     * @param {string} s
     * @returns {Buffer}
     */
    static decodeBase64Url(s) {
        let normalized = String(s).trim().replace(/-/g, "+").replace(/_/g, "/");
        const pad = normalized.length % 4;
        if (pad) {
            normalized += "=".repeat(4 - pad);
        }
        return Buffer.from(normalized, "base64");
    }

    /**
     * Encodes a buffer in the firmware's Base64 variant (URL-safe, no padding).
     *
     * @param {Buffer} buf
     * @returns {string}
     */
    static encodeBase64Url(buf) {
        return buf.toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
    }

    /**
     * Reads and parses the persistence file JSON.
     *
     * @param {string} filePath e.g. /data/ri/336.dat2
     * @returns {{raw: object, filePath: string}}
     */
    static loadRaw(filePath) {
        const content = fs.readFileSync(filePath, "utf8");
        return {raw: JSON.parse(content), filePath: filePath};
    }

    /**
     * Extracts the inflated app map frame from a parsed persistence file.
     * Handles the rism nesting: on cleaning-log frames the returned buffer
     * is the INNER map (from rism), otherwise the outer frame.
     *
     * @param {object} raw parsed persistence JSON
     * @returns {{frame: Buffer, nested: boolean, outerFrame: Buffer}}
     */
    static extractMapFrame(raw) {
        const outerFrame = zlib.inflateSync(DreameMapFileAdapter.decodeBase64Url(raw.last_app_map));

        const isCleanLog = raw.last_app_map && DreameMapFileAdapter._frameIsCleanLog(outerFrame);
        if (isCleanLog) {
            const outerJson = DreameMapFileAdapter._parseFrameTrailingJson(outerFrame);
            if (outerJson && typeof outerJson.rism === "string" && outerJson.rism.length > 0) {
                const innerFrame = zlib.inflateSync(DreameMapFileAdapter.decodeBase64Url(outerJson.rism));
                return {frame: innerFrame, nested: true, outerFrame: outerFrame};
            }
        }

        return {frame: outerFrame, nested: false, outerFrame: outerFrame};
    }

    /**
     * Parses a persistence file into a ValetudoMap using the existing parser.
     *
     * IMPORTANT: The OUTER frame is passed to the parser, not the nested rism
     * frame. Live verified: the outer cleaning-log frame's image data is EMPTY;
     * the actual pixel map (segments 1-7, wall flags) and walls_info live in the
     * nested rism frame. The parser resolves rism itself and merges both.
     * DreameMapParser.PARSE resolves the rism nesting itself (MAP_DATA_TYPES.RISM)
     * and merges both — passing only the rism frame yields just 3 segment layers
     * (IDs 1, 32, 33) and is wrong for map display.
     *
     * @param {string} filePath
     * @returns {Promise<import("../../entities/map/ValetudoMap")>}
     */
    static async parseMapFile(filePath) {
        const {raw} = DreameMapFileAdapter.loadRaw(filePath);
        const outerFrame = zlib.inflateSync(DreameMapFileAdapter.decodeBase64Url(raw.last_app_map));
        const map = await DreameMapParser.PARSE(outerFrame);
        if (!map) {
            throw new Error("DreameMapParser returned null for " + filePath);
        }
        return map;
    }

    /**
     * Returns the room IDs present in cleanarea_order (rooms missing here are
     * hidden via delsr — live verified).
     *
     * @param {object} raw parsed persistence JSON
     * @returns {Array<string>}
     */
    static getCleanAreaOrderRoomIds(raw) {
        return (raw.cleanarea_order || []).map(entry => Object.keys(entry)[0]);
    }

    /**
     * Returns the doors from extend_msgs "door_reuse_info" as plain object.
     *
     * @param {object} raw parsed persistence JSON
     * @returns {object|null} parsed door_reuse_info JSON or null
     */
    static getDoorReuseInfo(raw) {
        const entry = (raw.extend_msgs || []).find(e => e && e.key === "door_reuse_info");
        if (!entry || typeof entry.value !== "string") {
            return null;
        }
        try {
            return JSON.parse(entry.value);
        } catch (e) {
            Logger.warn("DreameMapFileAdapter: could not parse door_reuse_info", e);
            return null;
        }
    }

    /**
     * Serializes a (possibly modified) persistence JSON back to file content.
     *
     * JSON-level write path: plain fields (cleanarea_order, virtual_wall_*,
     * extend_msgs/door_reuse_info, ...) round-trip through JSON.stringify.
     * NOTE: last_app_map / rism frames are passed through unchanged here —
     * re-serializing edited map frames (deflate + container) is not implemented
     * yet. Only use this for JSON-field edits until the frame writer exists.
     *
     * @param {object} raw parsed (and possibly modified) persistence JSON
     * @returns {string} file content
     */
    static serializeRaw(raw) {
        return JSON.stringify(raw);
    }

    // ---------------------------------------------------------------------
    // Frame writer (byte-preserving). Works on the original frame bytes so
    // round-trips are lossless; edits happen as targeted pixel changes.
    // ---------------------------------------------------------------------

    /**
     * Splits an inflated app map frame into editable components.
     * Header bytes are kept original; imageData is a mutable copy.
     *
     * @param {Buffer} frame inflated frame
     * @returns {{headerBytes: Buffer, width: number, height: number, pixelSize: number,
     *            imageData: Buffer, trailingJson: object, mapType: string}}
     */
    static parseFrameBuffer(frame) {
        const width = frame.readInt16LE(19);
        const height = frame.readInt16LE(21);
        const pixelSize = Math.round(frame.readInt16LE(17) / 10);
        const imageEnd = 27 + width * height;

        // rism nesting is signalled in the trailing JSON (iscleanlog/ris + rism key)
        let trailingJson = {};
        try {
            trailingJson = JSON.parse(frame.subarray(imageEnd).toString());
        } catch (e) {
            Logger.warn("DreameMapFileAdapter: trailing JSON unparsable", e);
        }
        const mapType = (trailingJson.iscleanlog === true || trailingJson.ris === 2) && typeof trailingJson.rism === "string" ?
            "regular-cleanlog" :
            "regular";

        return {
            headerBytes: Buffer.from(frame.subarray(0, 27)),
            width: width,
            height: height,
            pixelSize: pixelSize,
            imageData: Buffer.from(frame.subarray(27, imageEnd)),
            trailingJson: trailingJson,
            mapType: mapType
        };
    }

    /**
     * Loads a persistence file and splits outer frame (+ nested rism frame if present)
     * into editable components.
     *
     * @param {string} filePath
     * @returns {{raw: object, outer: object, rism: object|null}}
     */
    static loadFrames(filePath) {
        const {raw} = DreameMapFileAdapter.loadRaw(filePath);
        const outerFrame = zlib.inflateSync(DreameMapFileAdapter.decodeBase64Url(raw.last_app_map));
        const outer = DreameMapFileAdapter.parseFrameBuffer(outerFrame);

        let rism = null;
        if (typeof outer.trailingJson.rism === "string" && outer.trailingJson.rism.length > 0) {
            const rismFrame = zlib.inflateSync(DreameMapFileAdapter.decodeBase64Url(outer.trailingJson.rism));
            rism = DreameMapFileAdapter.parseFrameBuffer(rismFrame);
            rism.mapType = "rism";
        }

        return {raw: raw, outer: outer, rism: rism};
    }

    /**
     * Rebuilds an inflated frame buffer from (possibly edited) components.
     *
     * @param {object} components from parseFrameBuffer
     * @returns {Buffer}
     */
    static buildFrameBuffer(components) {
        const trailing = Buffer.from(JSON.stringify(components.trailingJson), "utf8");
        return Buffer.concat([components.headerBytes, components.imageData, trailing]);
    }

    /**
     * Sets one pixel in a REGULAR frame (outer frame layout).
     * px = (segmentId << 2) | type; type: 0=NONE, 1=FLOOR, 2=WALL, 3=CARPET.
     * segmentId 0 with a type set means unsegmented floor/wall.
     *
     * @param {object} components REGULAR frame components (imageData is modified in place)
     * @param {number} x pixel column (0..width-1)
     * @param {number} y pixel row (0..height-1)
     * @param {{segmentId?: number, type?: number}} value
     */
    static setPixelRegular(components, x, y, value) {
        if (x < 0 || y < 0 || x >= components.width || y >= components.height) {
            throw new Error("pixel out of bounds: " + x + "," + y);
        }
        const idx = y * components.width + x;
        const old = components.imageData[idx];
        const segmentId = value.segmentId !== undefined ? value.segmentId : (old >> 2);
        const type = value.type !== undefined ? value.type : (old & 0x03);
        components.imageData[idx] = ((segmentId & 0x3F) << 2) | (type & 0x03);
    }

    /**
     * Sets one pixel in a RISM frame (nested frame layout).
     * px = (isWall << 7) | (isCarpet << 6) | segmentId.
     *
     * @param {object} components RISM frame components (imageData is modified in place)
     * @param {number} x
     * @param {number} y
     * @param {{isWall?: number, isCarpet?: number, segmentId?: number}} value
     */
    static setPixelRism(components, x, y, value) {
        if (x < 0 || y < 0 || x >= components.width || y >= components.height) {
            throw new Error("pixel out of bounds: " + x + "," + y);
        }
        const idx = y * components.width + x;
        const old = components.imageData[idx];
        const isWall = value.isWall !== undefined ? value.isWall : (old >> 7);
        const isCarpet = value.isCarpet !== undefined ? value.isCarpet : ((old >> 6) & 1);
        const segmentId = value.segmentId !== undefined ? value.segmentId : (old & 0x3F);
        components.imageData[idx] = ((isWall & 1) << 7) | ((isCarpet & 1) << 6) | (segmentId & 0x3F);
    }

    /**
     * Writes components back into a persistence file.
     * Re-deflates and re-encodes the outer frame (and the nested rism frame if edited).
     *
     * @param {string} filePath target file (use a COPY for tests, never the original)
     * @param {{raw: object, outer: object, rism: object|null}} frames from loadFrames
     */
    static writeFrames(filePath, frames) {
        const raw = frames.raw;

        if (frames.rism) {
            // rism lives inside the outer trailing JSON — update it there first
            const rismBuffer = DreameMapFileAdapter.buildFrameBuffer(frames.rism);
            frames.outer.trailingJson.rism = DreameMapFileAdapter.encodeBase64Url(zlib.deflateSync(rismBuffer));
        }

        const outerBuffer = DreameMapFileAdapter.buildFrameBuffer(frames.outer);
        raw.last_app_map = DreameMapFileAdapter.encodeBase64Url(zlib.deflateSync(outerBuffer));

        fs.writeFileSync(filePath, JSON.stringify(raw));
    }

    /**
     * Returns a deep copy of a parsed persistence JSON for safe modification.
     *
     * @param {object} raw
     * @returns {object}
     */
    static cloneRaw(raw) {
        return JSON.parse(JSON.stringify(raw));
    }

    // ---------------------------------------------------------------------
    // YXMap layer access (authoritative layers, e.g. history_decomposed_map).
    // Geometry and format: see DreameYxmapLayer.
    // ---------------------------------------------------------------------

    /**
     * Finds the raw Base64 holder of a YXMap layer in the persistence JSON.
     * Top-level keys (yxmap_value, history_decomposed_map, ...) are checked
     * first, then extend_msgs entries whose type mentions YXMapU8.
     *
     * @param {object} raw parsed persistence JSON
     * @param {string} key layer key, e.g. "history_decomposed_map" or "reuse_laser_map"
     * @returns {{container: object, field: string}|null} holder of the Base64 string
     * @private
     */
    static _findYxmapHolder(raw, key) {
        if (typeof raw[key] === "string") {
            return {container: raw, field: key};
        }
        for (const entry of raw.extend_msgs || []) {
            if (entry && entry.key === key && typeof entry.value === "string" &&
                String(entry.type).includes("YXMapU8")) {
                return {container: entry, field: "value"};
            }
        }
        return null;
    }

    /**
     * Parses a YXMap layer from the persistence JSON.
     *
     * @param {object} raw parsed persistence JSON
     * @param {string} key layer key
     * @returns {object|null} parsed layer from DreameYxmapLayer.parse or null if absent
     */
    static getYxmapLayer(raw, key) {
        const holder = DreameMapFileAdapter._findYxmapHolder(raw, key);
        if (!holder) {
            return null;
        }
        const buf = DreameMapFileAdapter.decodeBase64Url(holder.container[holder.field]);
        if (!buf.subarray(0, 16).equals(DreameYxmapLayer.MAGIC)) {
            Logger.warn("DreameMapFileAdapter: layer " + key + " has no YXMap magic");
            return null;
        }
        return DreameYxmapLayer.parse(buf);
    }

    /**
     * Writes a parsed YXMap layer back into the persistence JSON (in place).
     * The caller persists raw via serializeRaw / fs.writeFileSync.
     *
     * @param {object} raw parsed persistence JSON (modified in place)
     * @param {string} key layer key
     * @param {object} parsed layer from DreameYxmapLayer.parse (possibly edited)
     * @returns {boolean} true if the layer was found and updated
     */
    static setYxmapLayer(raw, key, parsed) {
        const holder = DreameMapFileAdapter._findYxmapHolder(raw, key);
        if (!holder) {
            return false;
        }
        holder.container[holder.field] = DreameMapFileAdapter.encodeBase64Url(DreameYxmapLayer.serialize(parsed));
        return true;
    }

    /**
     * @param {Buffer} frame inflated app map frame
     * @returns {boolean} true if this is a cleaning-log frame (iscleanlog/ris)
     * @private
     */
    static _frameIsCleanLog(frame) {
        const json = DreameMapFileAdapter._parseFrameTrailingJson(frame);
        return !!(json && (json.iscleanlog === true || json.ris === 2) && typeof json.rism === "string");
    }

    /**
     * Parses the trailing JSON of an app map frame using the same offset
     * logic as DreameMapParser (HEADER_SIZE=27 + width*height).
     *
     * @param {Buffer} frame
     * @returns {object|null}
     * @private
     */
    static _parseFrameTrailingJson(frame) {
        try {
            const width = frame.readInt16LE(19);
            const height = frame.readInt16LE(21);
            const jsonStart = 27 + width * height;
            return JSON.parse(frame.subarray(jsonStart).toString());
        } catch (e) {
            return null;
        }
    }
}

module.exports = DreameMapFileAdapter;
