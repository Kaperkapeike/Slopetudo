const zlib = require("zlib");
const crypto = require("crypto");

/**
 * Minimal PNG codec + bounded edit application for the Dreame segment map layer
 * (DivideMap/<mapid>/segmented_map_with_obstacle_large.png).
 *
 * Layer semantics (verified 2026-12-23 against a real L40 Ultra dump):
 *   value & 0x7F = segment id (0 = no segment)
 *   value & 0x80 = obstacle/wall flag
 * The firmware loads this PNG as the active segmentation state; edits become
 * visible in the regenerated app map after a reboot (live-verified by the
 * external agent with a 9-pixel floor removal).
 *
 * Supported format: 8-bit grayscale (color type 0), non-interlaced — the
 * format of the vendor file. The decoder accepts all PNG filter types; the
 * encoder writes filter type 0 (None) rows. Re-encoding is lossless on the
 * pixel level: all pixels outside the edit mask are preserved exactly,
 * while the compressed byte stream may differ from the original.
 *
 * This module is intentionally dependency-free (Node zlib/crypto only) so it
 * runs on the robot's constrained environment.
 */
class DreameMapPngAdapter {
    /**
     * Decodes an 8-bit grayscale PNG into a pixel buffer.
     *
     * @param {Buffer} buf PNG file content
     * @returns {{width: number, height: number, bitDepth: number, colorType: number, pixels: Buffer}}
     */
    static decode(buf) {
        if (!Buffer.isBuffer(buf) || buf.length < 8 || buf.readUInt32BE(0) !== 0x89504e47) {
            throw new Error("Not a PNG file");
        }

        let offset = 8;
        let ihdr = null;
        const idatChunks = [];
        while (offset < buf.length) {
            const length = buf.readUInt32BE(offset);
            const tag = buf.toString("latin1", offset + 4, offset + 8);
            const data = buf.subarray(offset + 8, offset + 8 + length);
            if (tag === "IHDR") {
                ihdr = {
                    width: data.readUInt32BE(0),
                    height: data.readUInt32BE(4),
                    bitDepth: data[8],
                    colorType: data[9],
                    interlace: data[12]
                };
            } else if (tag === "IDAT") {
                idatChunks.push(data);
            } else if (tag === "IEND") {
                break;
            }
            offset += 12 + length;
        }

        if (!ihdr) {
            throw new Error("PNG missing IHDR");
        }
        if (ihdr.bitDepth !== 8 || ihdr.colorType !== 0 || ihdr.interlace !== 0) {
            throw new Error(
                "Unsupported PNG format: bitDepth=" + ihdr.bitDepth +
                " colorType=" + ihdr.colorType + " interlace=" + ihdr.interlace +
                " (expected 8-bit grayscale, non-interlaced)"
            );
        }

        const raw = zlib.inflateSync(Buffer.concat(idatChunks));
        const stride = ihdr.width;
        const pixels = Buffer.alloc(ihdr.width * ihdr.height);
        let prev = Buffer.alloc(stride);
        let pos = 0;

        for (let y = 0; y < ihdr.height; y++) {
            const filterType = raw[pos];
            pos += 1;
            const line = Buffer.from(raw.subarray(pos, pos + stride));
            pos += stride;

            switch (filterType) {
                case 0: // None
                    break;
                case 1: // Sub
                    for (let i = 1; i < stride; i++) {
                        line[i] = (line[i] + line[i - 1]) & 0xff;
                    }
                    break;
                case 2: // Up
                    for (let i = 0; i < stride; i++) {
                        line[i] = (line[i] + prev[i]) & 0xff;
                    }
                    break;
                case 3: // Average
                    for (let i = 0; i < stride; i++) {
                        const a = i > 0 ? line[i - 1] : 0;
                        line[i] = (line[i] + ((a + prev[i]) >> 1)) & 0xff;
                    }
                    break;
                case 4: // Paeth
                    for (let i = 0; i < stride; i++) {
                        const a = i > 0 ? line[i - 1] : 0;
                        const b = prev[i];
                        const c = i > 0 ? prev[i - 1] : 0;
                        const p = a + b - c;
                        const pa = Math.abs(p - a);
                        const pb = Math.abs(p - b);
                        const pc = Math.abs(p - c);
                        const pr = (pa <= pb && pa <= pc) ? a : (pb <= pc ? b : c);
                        line[i] = (line[i] + pr) & 0xff;
                    }
                    break;
                default:
                    throw new Error("Unsupported PNG filter type: " + filterType);
            }

            line.copy(pixels, y * stride);
            prev = line;
        }

        return {
            width: ihdr.width,
            height: ihdr.height,
            bitDepth: ihdr.bitDepth,
            colorType: ihdr.colorType,
            pixels: pixels
        };
    }

    /**
     * Encodes a pixel buffer as an 8-bit grayscale PNG (filter type 0 rows).
     *
     * @param {{width: number, height: number, pixels: Buffer}} image
     * @returns {Buffer} PNG file content
     */
    static encode(image) {
        const {width, height, pixels} = image;
        if (pixels.length !== width * height) {
            throw new Error("Pixel buffer size mismatch");
        }

        const stride = width;
        const raw = Buffer.alloc((stride + 1) * height);
        for (let y = 0; y < height; y++) {
            raw[y * (stride + 1)] = 0; // filter type None
            pixels.copy(raw, y * (stride + 1) + 1, y * stride, (y + 1) * stride);
        }

        const chunk = (tag, data) => {
            const out = Buffer.alloc(12 + data.length);
            out.writeUInt32BE(data.length, 0);
            out.write(tag, 4, "latin1");
            data.copy(out, 8);
            out.writeUInt32BE(crc32(Buffer.concat([Buffer.from(tag, "latin1"), data])), 8 + data.length);
            return out;
        };

        const ihdr = Buffer.alloc(13);
        ihdr.writeUInt32BE(width, 0);
        ihdr.writeUInt32BE(height, 4);
        ihdr[8] = 8;  // bit depth
        ihdr[9] = 0;  // color type grayscale
        ihdr[10] = 0; // compression
        ihdr[11] = 0; // filter
        ihdr[12] = 0; // interlace

        return Buffer.concat([
            Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
            chunk("IHDR", ihdr),
            chunk("IDAT", zlib.deflateSync(raw, {level: 9})),
            chunk("IEND", Buffer.alloc(0))
        ]);
    }

    /**
     * Applies bounded pixel edits to a decoded image (in place on a copy).
     *
     * Value semantics of the vendor layer (verified 2026-12-23): only 0–63 (segment id, 0 = remove pixel)
     * and 128–191 (0x80 | segment id = obstacle/wall pixel) are accepted.
     * All bytes outside the edit mask are preserved unchanged, whatever
     * values they carry.
     *
     * @param {{width: number, height: number, pixels: Buffer}} image decoded image
     * @param {Array<{x: number, y: number, value: number}>} edits
     * @param {object} [options]
     * @param {number} [options.maxEdits=100000] maximum accepted edits per call
     * @returns {{pixels: Buffer, applied: number, rejected: Array<object>}}
     */
    static applyEdits(image, edits, options = {}) {
        const maxEdits = options.maxEdits !== undefined ? options.maxEdits : 100000;
        if (!Array.isArray(edits)) {
            throw new Error("edits must be an array");
        }
        if (edits.length > maxEdits) {
            throw new Error("Too many edits: " + edits.length + " > " + maxEdits);
        }

        const pixels = Buffer.from(image.pixels); // copy — original stays untouched
        const rejected = [];
        let applied = 0;

        edits.forEach((e, idx) => {
            const x = Number(e && e.x);
            const y = Number(e && e.y);
            const value = Number(e && e.value);
            if (!Number.isInteger(x) || !Number.isInteger(y) ||
                x < 0 || y < 0 || x >= image.width || y >= image.height) {
                rejected.push({index: idx, reason: "out_of_bounds", edit: e});
                return;
            }
            const valueOk = Number.isInteger(value) &&
                ((value >= 0 && value <= 63) || (value >= 128 && value <= 191));
            if (!valueOk) {
                rejected.push({index: idx, reason: "invalid_value", edit: e});
                return;
            }
            pixels[y * image.width + x] = value;
            applied++;
        });

        return {pixels: pixels, applied: applied, rejected: rejected};
    }

    /**
     * Computes the sha256 hash of a buffer (used as optimistic concurrency
     * token: writes are only accepted against the hash of the loaded version).
     *
     * @param {Buffer} buf
     * @returns {string} hex digest
     */
    static sha256(buf) {
        return crypto.createHash("sha256").update(buf).digest("hex");
    }
}

// CRC32 (PNG chunk checksums), table-driven
let CRC_TABLE = null;
function crc32(buf) {
    if (!CRC_TABLE) {
        CRC_TABLE = new Int32Array(256);
        for (let n = 0; n < 256; n++) {
            let c = n;
            for (let k = 0; k < 8; k++) {
                c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
            }
            CRC_TABLE[n] = c;
        }
    }
    let crc = -1;
    for (let i = 0; i < buf.length; i++) {
        crc = (crc >>> 8) ^ CRC_TABLE[(crc ^ buf[i]) & 0xff];
    }
    return (crc ^ -1) >>> 0;
}

module.exports = DreameMapPngAdapter;
