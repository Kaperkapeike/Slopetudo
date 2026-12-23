/**
 * Codec for the firmware SLAM persistence file fine_large.bin
 * (the firmware's probability grid, Dreame L40 Ultra, firmware 4.3.9_1782).
 *
 * Format and value semantics live-verified against real robot dumps:
 *
 *   0   2   magic AA BB
 *   2   4   BE uint32 payload length (= file size - 8)
 *   6   2   BE uint16 constant 0x0106
 *   8   2   BE uint16 resolution in mm (25)
 *   10  2   BE uint16 total grid width  (8192)
 *   12  2   BE uint16 total grid height (8192)
 *   14  2   BE uint16 bytes per cell    (5)
 *   16  8   4 x BE uint16 ROI bounds: xmin, ymin, xmax, ymax (inclusive)
 *   24  1   uint8 RLE flag (1 = stream is RLE compressed)
 *   25  4   BE uint32 RLE stream length
 *   29  N   cell stream (RLE), row-major over the ROI (y outer, x inner)
 *   end 2   trailer EE FF
 *
 * RLE scheme: token < 0x80 -> literal byte; token >= 0x80 -> the next byte
 * repeated (token & 0x7f) times. Bytes >= 0x80 MUST be encoded as runs
 * (even run length 1 -> token 0x81), otherwise the decoder would
 * misinterpret them as run tokens. Max run length 127.
 *
 * Cell layout (cell_bytes = 5): BE uint16 probability + 3 opaque bytes.
 * Probability semantics (empirically reconstructed):
 *   0     = unknown (never measured)
 *   1     = definitely free (clamped)
 *   16384 = 50 % transition
 *   32767 = definitely occupied (clamped)
 *
 * Editing strategy (minimal-invasive): decode the cell stream, change ONLY
 * the BE uint16 probability of selected cells, re-encode. All other bytes
 * (the 3 opaque bytes per cell, header fields, trailer) are preserved.
 * Unmodified content round-trips semantically identical.
 */
class DreameFineLargeLayer {
    /**
     * Parses the header of a fine_large.bin buffer.
     *
     * @param {Buffer} buf
     * @returns {object} header fields including roi_w/roi_h/n_cells
     */
    static parseHeader(buf) {
        if (buf.length < DreameFineLargeLayer.HEADER_SIZE + 2 ||
            !buf.subarray(0, 2).equals(DreameFineLargeLayer.MAGIC)) {
            throw new Error("DreameFineLargeLayer: bad magic or too short");
        }
        if (!buf.subarray(buf.length - 2).equals(DreameFineLargeLayer.TRAILER)) {
            throw new Error("DreameFineLargeLayer: bad trailer");
        }
        const payloadLen = buf.readUInt32BE(2);
        if (payloadLen + 8 !== buf.length) {
            throw new Error("DreameFineLargeLayer: payload length mismatch");
        }
        const hdr = {
            payloadLen: payloadLen,
            unk6: buf.readUInt16BE(6),
            resMm: buf.readUInt16BE(8),
            totalW: buf.readUInt16BE(10),
            totalH: buf.readUInt16BE(12),
            cellBytes: buf.readUInt16BE(14),
            xmin: buf.readUInt16BE(16),
            ymin: buf.readUInt16BE(18),
            xmax: buf.readUInt16BE(20),
            ymax: buf.readUInt16BE(22),
            flag: buf.readUInt8(24),
            streamLen: buf.readUInt32BE(25)
        };
        if (DreameFineLargeLayer.HEADER_SIZE + hdr.streamLen + 2 !== buf.length) {
            throw new Error("DreameFineLargeLayer: stream length mismatch");
        }
        hdr.roiW = hdr.xmax - hdr.xmin + 1;
        hdr.roiH = hdr.ymax - hdr.ymin + 1;
        hdr.nCells = hdr.roiW * hdr.roiH;
        return hdr;
    }

    /**
     * Decodes the RLE cell stream.
     *
     * @param {Buffer} stream
     * @returns {Buffer} raw cell stream (n_cells * cell_bytes bytes)
     */
    static rleDecode(stream) {
        const out = [];
        let i = 0;
        while (i < stream.length) {
            const tok = stream[i];
            if (tok < 0x80) {
                out.push(tok);
                i += 1;
            } else {
                const count = tok & 0x7f;
                const val = stream[i + 1];
                for (let k = 0; k < count; k++) {
                    out.push(val);
                }
                i += 2;
            }
        }
        return Buffer.from(out);
    }

    /**
     * Encodes a raw cell stream with the firmware RLE scheme.
     *
     * @param {Buffer} raw
     * @returns {Buffer} RLE stream
     */
    static rleEncode(raw) {
        const out = [];
        let i = 0;
        const n = raw.length;
        while (i < n) {
            let run = 1;
            while (i + run < n && raw[i + run] === raw[i] && run < 127) {
                run += 1;
            }
            const b = raw[i];
            if (b >= 0x80 || run >= 3) {
                out.push(0x80 | run, b);
                i += run;
            } else {
                out.push(b);
                i += 1;
            }
        }
        return Buffer.from(out);
    }

    /**
     * Parses a complete fine_large.bin buffer.
     *
     * @param {Buffer} buf
     * @returns {{hdr: object, raw: Buffer}} header + raw cell stream
     */
    static parse(buf) {
        const hdr = DreameFineLargeLayer.parseHeader(buf);
        const stream = buf.subarray(DreameFineLargeLayer.HEADER_SIZE,
            DreameFineLargeLayer.HEADER_SIZE + hdr.streamLen);
        const raw = hdr.flag === 1 ? DreameFineLargeLayer.rleDecode(stream) : Buffer.from(stream);
        if (raw.length !== hdr.nCells * hdr.cellBytes) {
            throw new Error(
                "DreameFineLargeLayer: decompressed " + raw.length +
                " != cells " + hdr.nCells + " x " + hdr.cellBytes
            );
        }
        return {hdr: hdr, raw: raw};
    }

    /**
     * Serializes header + raw cell stream back to a complete file buffer.
     *
     * @param {object} hdr from parseHeader/parse
     * @param {Buffer} raw raw cell stream
     * @returns {Buffer} complete fine_large.bin
     */
    static serialize(hdr, raw) {
        const stream = hdr.flag === 1 ? DreameFineLargeLayer.rleEncode(raw) : raw;
        const payloadLen = DreameFineLargeLayer.HEADER_SIZE + stream.length + 2 - 8;
        const out = Buffer.alloc(DreameFineLargeLayer.HEADER_SIZE + stream.length + 2);
        DreameFineLargeLayer.MAGIC.copy(out, 0);
        out.writeUInt32BE(payloadLen, 2);
        out.writeUInt16BE(hdr.unk6, 6);
        out.writeUInt16BE(hdr.resMm, 8);
        out.writeUInt16BE(hdr.totalW, 10);
        out.writeUInt16BE(hdr.totalH, 12);
        out.writeUInt16BE(hdr.cellBytes, 14);
        out.writeUInt16BE(hdr.xmin, 16);
        out.writeUInt16BE(hdr.ymin, 18);
        out.writeUInt16BE(hdr.xmax, 20);
        out.writeUInt16BE(hdr.ymax, 22);
        out.writeUInt8(hdr.flag, 24);
        out.writeUInt32BE(stream.length, 25);
        stream.copy(out, DreameFineLargeLayer.HEADER_SIZE);
        DreameFineLargeLayer.TRAILER.copy(out, out.length - 2);
        return out;
    }

    /**
     * Converts grid coordinates to a cell index in the raw stream.
     *
     * @param {object} hdr
     * @param {number} gx grid x (absolute, e.g. 4061..4498)
     * @param {number} gy grid y
     * @returns {number} cell index (row-major over the ROI)
     */
    static cellIndex(hdr, gx, gy) {
        const cx = gx - hdr.xmin;
        const cy = gy - hdr.ymin;
        if (cx < 0 || cy < 0 || cx >= hdr.roiW || cy >= hdr.roiH) {
            throw new Error("DreameFineLargeLayer: coordinate outside ROI: " + gx + "," + gy);
        }
        return cy * hdr.roiW + cx;
    }

    /**
     * Reads the BE uint16 probability of one cell.
     *
     * @param {object} hdr
     * @param {Buffer} raw
     * @param {number} gx
     * @param {number} gy
     * @returns {number} probability 0..65535
     */
    static getProbability(hdr, raw, gx, gy) {
        const idx = DreameFineLargeLayer.cellIndex(hdr, gx, gy);
        return raw.readUInt16BE(idx * hdr.cellBytes);
    }

    /**
     * Writes the BE uint16 probability of one cell (in place on raw).
     * The 3 opaque bytes of the cell are preserved.
     *
     * @param {object} hdr
     * @param {Buffer} raw modified in place
     * @param {number} gx
     * @param {number} gy
     * @param {number} prob 0..65535 (0 = unknown)
     */
    static setProbability(hdr, raw, gx, gy, prob) {
        const idx = DreameFineLargeLayer.cellIndex(hdr, gx, gy);
        raw.writeUInt16BE(prob & 0xffff, idx * hdr.cellBytes);
    }

    /**
     * Sets the probability of every cell inside an inclusive grid rectangle
     * to 0 (unknown). Returns the number of cells actually changed.
     *
     * @param {object} hdr
     * @param {Buffer} raw modified in place
     * @param {{x0: number, y0: number, x1: number, y1: number}} rect grid coords, inclusive
     * @param {number} [prob] target probability, default 0 (unknown)
     * @returns {number} changed cell count
     */
    static nullRect(hdr, raw, rect, prob = 0) {
        const x0 = Math.max(rect.x0, hdr.xmin);
        const y0 = Math.max(rect.y0, hdr.ymin);
        const x1 = Math.min(rect.x1, hdr.xmax);
        const y1 = Math.min(rect.y1, hdr.ymax);
        let changed = 0;
        for (let gy = y0; gy <= y1; gy++) {
            for (let gx = x0; gx <= x1; gx++) {
                const idx = (gy - hdr.ymin) * hdr.roiW + (gx - hdr.xmin);
                const off = idx * hdr.cellBytes;
                if (raw.readUInt16BE(off) !== prob) {
                    raw.writeUInt16BE(prob & 0xffff, off);
                    changed += 1;
                }
            }
        }
        return changed;
    }
}

DreameFineLargeLayer.MAGIC = Buffer.from([0xaa, 0xbb]);
DreameFineLargeLayer.TRAILER = Buffer.from([0xee, 0xff]);
DreameFineLargeLayer.HEADER_SIZE = 29;
DreameFineLargeLayer.CELL_SIZE_MM = 25;

module.exports = DreameFineLargeLayer;
