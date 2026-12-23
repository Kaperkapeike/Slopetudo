
/**
 * Codec for the firmware's YXMapU8 layer blobs (magic "NEWMV001_RI_V001").
 *
 * Format and geometry live-verified on L40 Ultra (firmware 4.3.9_1782):
 *
 * Blob layout (little-endian):
 *   0   16  magic "NEWMV001_RI_V001"
 *   16   2  uint16 N = number of block records
 *   18   2  uint16 reserved (0 in all observed blobs)
 *   20  16  4 x uint32 dims = (xmax, xmin, ymax, ymin) active extent
 *   36   1  uint8 flag
 *   37   N*1026  block records: int16 LE block index + 1024 bytes cell data
 *
 * Geometry (calibrated with 99.94% floor-pixel accuracy against the rism
 * ground truth, statically confirmed via ExtrStrAdd in findings-addclean.md):
 *   cellX = 1800 + floor(x_mm / 50)   (50 mm cells, origin offset 1800)
 *   cellY = 1800 + floor(y_mm / 50)
 *   block index is X-major:  bx = blockIndex div 64, by = blockIndex mod 64
 *   a block covers cells x in [bx*32, bx*32+31], y in [by*32, by*32+31]
 *   cell offset within a block is row-major: o = cy*32 + cx
 *
 * Relation to the app/rism frame (header left/top in mm, 50 mm/px):
 *   col = cellX - (1800 + left/50)
 *   row = cellY - (1800 + top/50)
 *   (no axis flips)
 *
 * Serialization preserves the original block order and header bytes so
 * unmodified layers round-trip byte-identically. New blocks (created by
 * setCell on previously empty regions) are appended.
 */
class DreameYxmapLayer {
    /**
     * Parses a YXMap blob.
     *
     * @param {Buffer} buf
     * @returns {{n: number, res: number, dims: Array<number>, flag: number,
     *            blocks: Array<{index: number, data: Buffer}>,
     *            blockByIndex: Map<number, {index: number, data: Buffer}>}}
     */
    static parse(buf) {
        if (buf.length < DreameYxmapLayer.HEADER_SIZE ||
            !buf.subarray(0, 16).equals(DreameYxmapLayer.MAGIC)) {
            throw new Error("DreameYxmapLayer: bad magic or too short");
        }
        const n = buf.readUInt16LE(16);
        const res = buf.readUInt16LE(18);
        const dims = [buf.readUInt32LE(20), buf.readUInt32LE(24), buf.readUInt32LE(28), buf.readUInt32LE(32)];
        const flag = buf.readUInt8(36);

        const blocks = [];
        const blockByIndex = new Map();
        let off = DreameYxmapLayer.HEADER_SIZE;
        for (let i = 0; i < n; i++) {
            const index = buf.readInt16LE(off);
            const data = Buffer.from(buf.subarray(off + 2, off + 2 + DreameYxmapLayer.BLOCK_DATA_SIZE));
            const block = {index: index, data: data};
            blocks.push(block);
            blockByIndex.set(index, block);
            off += 2 + DreameYxmapLayer.BLOCK_DATA_SIZE;
        }
        if (off !== buf.length) {
            throw new Error("DreameYxmapLayer: size mismatch, consumed " + off + " of " + buf.length);
        }

        return {n: n, res: res, dims: dims, flag: flag, blocks: blocks, blockByIndex: blockByIndex};
    }

    /**
     * Serializes a parsed layer back to a blob. Unmodified layers are
     * byte-identical to the input.
     *
     * @param {object} parsed from parse()
     * @returns {Buffer}
     */
    static serialize(parsed) {
        const header = Buffer.alloc(DreameYxmapLayer.HEADER_SIZE);
        DreameYxmapLayer.MAGIC.copy(header, 0);
        header.writeUInt16LE(parsed.blocks.length, 16);
        header.writeUInt16LE(parsed.res, 18);
        header.writeUInt32LE(parsed.dims[0], 20);
        header.writeUInt32LE(parsed.dims[1], 24);
        header.writeUInt32LE(parsed.dims[2], 28);
        header.writeUInt32LE(parsed.dims[3], 32);
        header.writeUInt8(parsed.flag, 36);

        const parts = [header];
        for (const block of parsed.blocks) {
            const record = Buffer.alloc(2 + DreameYxmapLayer.BLOCK_DATA_SIZE);
            record.writeInt16LE(block.index, 0);
            block.data.copy(record, 2);
            parts.push(record);
        }
        return Buffer.concat(parts);
    }

    /**
     * Maps a cell coordinate to (block index, offset within block data).
     *
     * @param {number} cellX
     * @param {number} cellY
     * @returns {{blockIndex: number, offset: number}}
     */
    static cellToBlock(cellX, cellY) {
        const bx = Math.floor(cellX / DreameYxmapLayer.BLOCK_EDGE);
        const by = Math.floor(cellY / DreameYxmapLayer.BLOCK_EDGE);
        const cx = cellX - bx * DreameYxmapLayer.BLOCK_EDGE;
        const cy = cellY - by * DreameYxmapLayer.BLOCK_EDGE;
        return {
            blockIndex: bx * DreameYxmapLayer.BLOCKS_PER_ROW + by,
            offset: cy * DreameYxmapLayer.BLOCK_EDGE + cx
        };
    }

    /**
     * Converts app-frame pixel coordinates to cell coordinates.
     * left/top are the frame header values in mm (pixelSize 50 mm/px).
     *
     * @param {number} col pixel column
     * @param {number} row pixel row
     * @param {number} left frame header left (mm)
     * @param {number} top frame header top (mm)
     * @returns {{cellX: number, cellY: number}}
     */
    static pixelToCell(col, row, left, top) {
        return {
            cellX: DreameYxmapLayer.ORIGIN_OFFSET + Math.floor(left / DreameYxmapLayer.CELL_SIZE_MM) + col,
            cellY: DreameYxmapLayer.ORIGIN_OFFSET + Math.floor(top / DreameYxmapLayer.CELL_SIZE_MM) + row
        };
    }

    /**
     * Converts cell coordinates to app-frame pixel coordinates.
     *
     * @param {number} cellX
     * @param {number} cellY
     * @param {number} left frame header left (mm)
     * @param {number} top frame header top (mm)
     * @returns {{col: number, row: number}}
     */
    static cellToPixel(cellX, cellY, left, top) {
        return {
            col: cellX - (DreameYxmapLayer.ORIGIN_OFFSET + Math.floor(left / DreameYxmapLayer.CELL_SIZE_MM)),
            row: cellY - (DreameYxmapLayer.ORIGIN_OFFSET + Math.floor(top / DreameYxmapLayer.CELL_SIZE_MM))
        };
    }

    /**
     * Reads one cell value. Cells in missing blocks read as 0.
     *
     * @param {object} parsed from parse()
     * @param {number} cellX
     * @param {number} cellY
     * @returns {number}
     */
    static getCell(parsed, cellX, cellY) {
        const {blockIndex, offset} = DreameYxmapLayer.cellToBlock(cellX, cellY);
        const block = parsed.blockByIndex.get(blockIndex);
        return block ? block.data[offset] : 0;
    }

    /**
     * Writes one cell value, creating the block (zero-initialized) if missing.
     *
     * @param {object} parsed from parse() (modified in place)
     * @param {number} cellX
     * @param {number} cellY
     * @param {number} value 0..255
     */
    static setCell(parsed, cellX, cellY, value) {
        const {blockIndex, offset} = DreameYxmapLayer.cellToBlock(cellX, cellY);
        let block = parsed.blockByIndex.get(blockIndex);
        if (!block) {
            block = {index: blockIndex, data: Buffer.alloc(DreameYxmapLayer.BLOCK_DATA_SIZE)};
            parsed.blocks.push(block);
            parsed.blockByIndex.set(blockIndex, block);
            parsed.n = parsed.blocks.length;
        }
        block.data[offset] = value & 0xFF;
    }

    /**
     * Iterates all cells of a layer with their coordinates.
     * Cells in missing blocks are skipped (they read as 0).
     *
     * @param {object} parsed from parse()
     * @param {(cellX: number, cellY: number, value: number) => void} callback
     */
    static forEachCell(parsed, callback) {
        for (const block of parsed.blocks) {
            const bx = Math.floor(block.index / DreameYxmapLayer.BLOCKS_PER_ROW);
            const by = block.index % DreameYxmapLayer.BLOCKS_PER_ROW;
            for (let o = 0; o < DreameYxmapLayer.BLOCK_DATA_SIZE; o++) {
                const value = block.data[o];
                if (value === 0) {
                    continue;
                }
                const cx = o % DreameYxmapLayer.BLOCK_EDGE;
                const cy = Math.floor(o / DreameYxmapLayer.BLOCK_EDGE);
                callback(bx * DreameYxmapLayer.BLOCK_EDGE + cx, by * DreameYxmapLayer.BLOCK_EDGE + cy, value);
            }
        }
    }

    /**
     * Returns the number of cells with a given value (e.g. a segment id).
     *
     * @param {object} parsed from parse()
     * @param {number} value
     * @returns {number}
     */
    static countCells(parsed, value) {
        let count = 0;
        DreameYxmapLayer.forEachCell(parsed, (cellX, cellY, v) => {
            if (v === value) {
                count++;
            }
        });
        return count;
    }
}

DreameYxmapLayer.MAGIC = Buffer.from("NEWMV001_RI_V001", "ascii");
DreameYxmapLayer.HEADER_SIZE = 37;
DreameYxmapLayer.BLOCK_DATA_SIZE = 1024;
DreameYxmapLayer.BLOCK_EDGE = 32;
DreameYxmapLayer.BLOCKS_PER_ROW = 64;
DreameYxmapLayer.ORIGIN_OFFSET = 1800;
DreameYxmapLayer.CELL_SIZE_MM = 50;

module.exports = DreameYxmapLayer;
