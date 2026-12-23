/**
 * Codec for the firmware display-geometry file app_map.bin
 * (lidar_slam::DisplayOptimization::LoadFinalAppMap/SaveFinalAppMap,
 * Dreame L40 Ultra, firmware 4.3.9_1782).
 *
 * Format empirically verified (match 1.000 against origin_img_slam.png)
 * against real robot dumps:
 *
 *   0  16   4 x uint32 LITTLE-endian header: (originX, originY, height, width)
 *           observed: (1861, 2031, 200, 225)
 *  16  N   payload: width * height bytes, binary values 0 and 255 only
 *
 * Payload layout is COLUMN-major: app(x, y) = payload[x * height + y].
 * (Row-major interpretation yields noise; column-major yields a clean map.)
 *
 * Relation to origin_img_slam.png (DivideMap): offset +1/+1, no flips.
 * Value mapping (inverted, 100 % of samples):
 *   slam 0   -> app 255
 *   slam 255 -> app 0
 *   slam 99  -> app 0
 * The visible "geometry" of unknown regions is the app-255 mask, which the
 * app renders dark. LoadFinalAppMap loads the buffer without value
 * transformation (statically verified), so editing this file changes the
 * displayed geometry after reboot.
 *
 * relation to the DivideMap segment PNGs (222x198): app(x, y) corresponds
 * to PNG pixel (x - 1, y - 1).
 */
class DreameAppMapLayer {
    /**
     * Parses an app_map.bin buffer.
     *
     * @param {Buffer} buf
     * @returns {{originX: number, originY: number, height: number, width: number,
     *            payload: Buffer}}
     */
    static parse(buf) {
        if (buf.length < DreameAppMapLayer.HEADER_SIZE) {
            throw new Error("DreameAppMapLayer: too short");
        }
        const originX = buf.readUInt32LE(0);
        const originY = buf.readUInt32LE(4);
        const height = buf.readUInt32LE(8);
        const width = buf.readUInt32LE(12);
        const payload = buf.subarray(DreameAppMapLayer.HEADER_SIZE);
        if (payload.length !== width * height) {
            throw new Error(
                "DreameAppMapLayer: payload " + payload.length +
                " != " + width + "x" + height
            );
        }
        return {originX: originX, originY: originY, height: height, width: width, payload: payload};
    }

    /**
     * Serializes back to a complete file buffer.
     *
     * @param {object} parsed from parse() (payload may be modified in place)
     * @returns {Buffer}
     */
    static serialize(parsed) {
        const out = Buffer.alloc(DreameAppMapLayer.HEADER_SIZE + parsed.payload.length);
        out.writeUInt32LE(parsed.originX, 0);
        out.writeUInt32LE(parsed.originY, 4);
        out.writeUInt32LE(parsed.height, 8);
        out.writeUInt32LE(parsed.width, 12);
        parsed.payload.copy(out, DreameAppMapLayer.HEADER_SIZE);
        return out;
    }

    /**
     * Reads one pixel (column-major payload).
     *
     * @param {object} parsed
     * @param {number} x
     * @param {number} y
     * @returns {number} 0 or 255
     */
    static getPixel(parsed, x, y) {
        if (x < 0 || y < 0 || x >= parsed.width || y >= parsed.height) {
            throw new Error("DreameAppMapLayer: coordinate outside image: " + x + "," + y);
        }
        return parsed.payload[x * parsed.height + y];
    }

    /**
     * Writes one pixel (in place on payload).
     *
     * @param {object} parsed modified in place
     * @param {number} x
     * @param {number} y
     * @param {number} value 0 or 255
     */
    static setPixel(parsed, x, y, value) {
        if (x < 0 || y < 0 || x >= parsed.width || y >= parsed.height) {
            throw new Error("DreameAppMapLayer: coordinate outside image: " + x + "," + y);
        }
        parsed.payload[x * parsed.height + y] = value & 0xff;
    }

    /**
     * Converts a DivideMap PNG pixel coordinate to app_map coordinates.
     * Verified offset: app = png + 1 on both axes.
     *
     * @param {number} pngX
     * @param {number} pngY
     * @returns {{x: number, y: number}}
     */
    static pngToApp(pngX, pngY) {
        return {x: pngX + 1, y: pngY + 1};
    }

    /**
     * Sets every pixel inside an inclusive PNG-coordinate rectangle to the
     * given value. Rect coordinates are DivideMap PNG coordinates; the
     * +1/+1 offset to app_map is applied internally. Returns the number of
     * pixels actually changed.
     *
     * @param {object} parsed modified in place
     * @param {{x0: number, y0: number, x1: number, y1: number}} rect PNG coords, inclusive
     * @param {number} value target value (0 = invisible/free, 255 = dark mask)
     * @returns {number} changed pixel count
     */
    static nullPngRect(parsed, rect, value = 0) {
        const x0 = Math.max(rect.x0 + 1, 0);
        const y0 = Math.max(rect.y0 + 1, 0);
        const x1 = Math.min(rect.x1 + 1, parsed.width - 1);
        const y1 = Math.min(rect.y1 + 1, parsed.height - 1);
        let changed = 0;
        for (let x = x0; x <= x1; x++) {
            for (let y = y0; y <= y1; y++) {
                const idx = x * parsed.height + y;
                if (parsed.payload[idx] !== value) {
                    parsed.payload[idx] = value & 0xff;
                    changed += 1;
                }
            }
        }
        return changed;
    }
}

DreameAppMapLayer.HEADER_SIZE = 16;

module.exports = DreameAppMapLayer;
