const assert = require("node:assert");
const DreameMapPngAdapter = require("../../../../lib/robots/dreame/DreameMapPngAdapter");
const fs = require("fs");
const os = require("os");
const path = require("path");
const test = require("node:test");

/**
 * Tests for the DreameMapPngAdapter (PNG codec + bounded edits).
 * All fixtures are synthetic and generated in-test — no real map data.
 */

function makeFixtureImage(width, height) {
    // deterministic synthetic pattern: segment ids + obstacle flags
    const pixels = Buffer.alloc(width * height);
    for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
            const v = (x * 7 + y * 13) % 8;
            pixels[y * width + x] = (x + y) % 5 === 0 ? (0x80 | v) : v;
        }
    }
    return {width: width, height: height, pixels: pixels};
}

test("encode/decode roundtrip is pixel-identical", () => {
    const img = makeFixtureImage(37, 23);
    const png = DreameMapPngAdapter.encode(img);
    const decoded = DreameMapPngAdapter.decode(png);

    assert.strictEqual(decoded.width, 37);
    assert.strictEqual(decoded.height, 23);
    assert.strictEqual(decoded.bitDepth, 8);
    assert.strictEqual(decoded.colorType, 0);
    assert.deepStrictEqual(decoded.pixels, img.pixels);
});

test("decode accepts all PNG filter types", () => {
    // build a PNG manually using each filter type for one row each
    const width = 8, height = 5;
    const img = makeFixtureImage(width, height);
    const zlib = require("zlib");

    const encodeRow = (row, prev, filterType) => {
        const out = Buffer.alloc(width);
        for (let i = 0; i < width; i++) {
            const a = i > 0 ? row[i - 1] : 0;
            const b = prev ? prev[i] : 0;
            const c = (i > 0 && prev) ? prev[i - 1] : 0;
            let val = row[i];
            switch (filterType) {
                case 1: val = (val - a) & 0xff; break;
                case 2: val = (val - b) & 0xff; break;
                case 3: val = (val - ((a + b) >> 1)) & 0xff; break;
                case 4: {
                    const p = a + b - c;
                    const pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c);
                    const pr = (pa <= pb && pa <= pc) ? a : (pb <= pc ? b : c);
                    val = (val - pr) & 0xff;
                    break;
                }
            }
            out[i] = val;
        }
        return out;
    };

    const raw = Buffer.alloc((width + 1) * height);
    let prev = null;
    for (let y = 0; y < height; y++) {
        const row = img.pixels.subarray(y * width, (y + 1) * width);
        const filterType = y; // 0..4
        raw[y * (width + 1)] = filterType;
        encodeRow(row, prev, filterType).copy(raw, y * (width + 1) + 1);
        prev = row;
    }

    const chunk = (tag, data) => {
        const out = Buffer.alloc(12 + data.length);
        out.writeUInt32BE(data.length, 0);
        out.write(tag, 4, "latin1");
        data.copy(out, 8);
        // reuse adapter's crc via a tiny local implementation
        out.writeUInt32BE(crc32Local(Buffer.concat([Buffer.from(tag, "latin1"), data])), 8 + data.length);
        return out;
    };
    const crcTable = (() => {
        const t = new Int32Array(256);
        for (let n = 0; n < 256; n++) {
            let c = n;
            for (let k = 0; k < 8; k++) {
                c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
            }
            t[n] = c;
        }
        return t;
    })();
    function crc32Local(buf) {
        let crc = -1;
        for (let i = 0; i < buf.length; i++) {
            crc = (crc >>> 8) ^ crcTable[(crc ^ buf[i]) & 0xff];
        }
        return (crc ^ -1) >>> 0;
    }

    const ihdr = Buffer.alloc(13);
    ihdr.writeUInt32BE(width, 0);
    ihdr.writeUInt32BE(height, 4);
    ihdr[8] = 8; ihdr[9] = 0;

    const png = Buffer.concat([
        Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
        chunk("IHDR", ihdr),
        chunk("IDAT", zlib.deflateSync(raw)),
        chunk("IEND", Buffer.alloc(0))
    ]);

    const decoded = DreameMapPngAdapter.decode(png);
    assert.deepStrictEqual(decoded.pixels, img.pixels);
});

test("decode rejects non-grayscale or interlaced PNGs", () => {
    const img = makeFixtureImage(4, 4);
    const png = DreameMapPngAdapter.encode(img);
    // corrupt color type byte in IHDR (offset 8+8+9 = 25)
    const corrupted = Buffer.from(png);
    corrupted[25] = 2; // color type RGB
    assert.throws(() => DreameMapPngAdapter.decode(corrupted), /Unsupported PNG format/);
    assert.throws(() => DreameMapPngAdapter.decode(Buffer.from("not a png")), /Not a PNG/);
});

test("applyEdits preserves all pixels outside the edit mask", () => {
    const img = makeFixtureImage(16, 16);
    const edits = [
        {x: 0, y: 0, value: 0},
        {x: 15, y: 15, value: 0x83},
        {x: 7, y: 3, value: 5}
    ];
    const result = DreameMapPngAdapter.applyEdits(img, edits);

    assert.strictEqual(result.applied, 3);
    assert.strictEqual(result.rejected.length, 0);

    const expected = Buffer.from(img.pixels);
    expected[0] = 0;
    expected[15 * 16 + 15] = 0x83;
    expected[3 * 16 + 7] = 5;
    assert.deepStrictEqual(result.pixels, expected);

    // original image untouched (copy semantics)
    assert.notDeepStrictEqual(result.pixels, img.pixels);
    assert.strictEqual(img.pixels[0], 0x80); // (0*7+0*13)%8===0 && (0+0)%5===0
});

test("applyEdits rejects out-of-bounds and invalid values", () => {
    const img = makeFixtureImage(8, 8);
    const result = DreameMapPngAdapter.applyEdits(img, [
        {x: -1, y: 0, value: 1},
        {x: 8, y: 0, value: 1},
        {x: 0, y: 8, value: 1},
        {x: 0, y: 0, value: 256},
        {x: 0, y: 0, value: -1},
        {x: 1.5, y: 0, value: 1},
        {x: 2, y: 2, value: 7}
    ]);

    assert.strictEqual(result.applied, 1);
    assert.strictEqual(result.rejected.length, 6);
    assert.strictEqual(result.rejected[0].reason, "out_of_bounds");
    assert.strictEqual(result.rejected[3].reason, "invalid_value");
    assert.strictEqual(result.pixels[2 * 8 + 2], 7);
});

test("applyEdits accepts only 0-63 and 128-191 as values (vendor layer semantics)", () => {
    const img = makeFixtureImage(8, 8);
    const result = DreameMapPngAdapter.applyEdits(img, [
        {x: 0, y: 0, value: 0},     // remove pixel
        {x: 1, y: 0, value: 63},    // max segment id
        {x: 2, y: 0, value: 128},   // obstacle flag, segment 0
        {x: 3, y: 0, value: 191},   // 0x80 | 63
        {x: 4, y: 0, value: 64},    // invalid: gap between ranges
        {x: 5, y: 0, value: 127},   // invalid
        {x: 6, y: 0, value: 192},   // invalid
        {x: 7, y: 0, value: 255}    // invalid
    ]);

    assert.strictEqual(result.applied, 4);
    assert.strictEqual(result.rejected.length, 4);
    assert.ok(result.rejected.every(r => r.reason === "invalid_value"));
    assert.strictEqual(result.pixels[0], 0);
    assert.strictEqual(result.pixels[1], 63);
    assert.strictEqual(result.pixels[2], 128);
    assert.strictEqual(result.pixels[3], 191);
});

test("applyEdits enforces the edit count limit", () => {
    const img = makeFixtureImage(4, 4);
    const manyEdits = Array.from({length: 11}, (_, i) => ({x: i % 4, y: 0, value: 1}));
    assert.throws(
        () => DreameMapPngAdapter.applyEdits(img, manyEdits, {maxEdits: 10}),
        /Too many edits/
    );
});

test("edited image re-encodes to a valid PNG with preserved format", () => {
    const img = makeFixtureImage(21, 17);
    const result = DreameMapPngAdapter.applyEdits(img, [{x: 3, y: 4, value: 0x81}]);
    const png = DreameMapPngAdapter.encode({
        width: img.width,
        height: img.height,
        pixels: result.pixels
    });
    const decoded = DreameMapPngAdapter.decode(png);

    assert.strictEqual(decoded.width, 21);
    assert.strictEqual(decoded.height, 17);
    assert.strictEqual(decoded.bitDepth, 8);
    assert.strictEqual(decoded.colorType, 0);
    assert.strictEqual(decoded.pixels[4 * 21 + 3], 0x81);
    // outside pixels preserved
    for (let i = 0; i < decoded.pixels.length; i++) {
        if (i !== 4 * 21 + 3) {
            assert.strictEqual(decoded.pixels[i], img.pixels[i], "pixel " + i + " changed unexpectedly");
        }
    }
});

test("sha256 is stable and differs for different content", () => {
    const a = DreameMapPngAdapter.encode(makeFixtureImage(8, 8));
    const b = DreameMapPngAdapter.encode(makeFixtureImage(8, 9));
    assert.strictEqual(DreameMapPngAdapter.sha256(a), DreameMapPngAdapter.sha256(a));
    assert.notStrictEqual(DreameMapPngAdapter.sha256(a), DreameMapPngAdapter.sha256(b));
    assert.match(DreameMapPngAdapter.sha256(a), /^[0-9a-f]{64}$/);
});

test("roundtrip against a real-world-shaped fixture file (write/read via fs)", () => {
    // simulate the capability flow: write fixture, read back, edit, write atomically
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "png-adapter-test-"));
    const filePath = path.join(tmpDir, "segmented_map_with_obstacle_large.png");
    try {
        const img = makeFixtureImage(32, 24);
        fs.writeFileSync(filePath, DreameMapPngAdapter.encode(img));

        const loaded = DreameMapPngAdapter.decode(fs.readFileSync(filePath));
        const baseHash = DreameMapPngAdapter.sha256(fs.readFileSync(filePath));
        assert.deepStrictEqual(loaded.pixels, img.pixels);

        const result = DreameMapPngAdapter.applyEdits(loaded, [{x: 5, y: 6, value: 0}]);
        const tmpPath = filePath + ".tmp";
        fs.writeFileSync(tmpPath, DreameMapPngAdapter.encode({
            width: loaded.width, height: loaded.height, pixels: result.pixels
        }));
        fs.renameSync(tmpPath, filePath);

        const reloaded = DreameMapPngAdapter.decode(fs.readFileSync(filePath));
        assert.strictEqual(reloaded.pixels[6 * 32 + 5], 0);
        assert.notStrictEqual(DreameMapPngAdapter.sha256(fs.readFileSync(filePath)), baseHash);
        // everything else preserved
        for (let i = 0; i < reloaded.pixels.length; i++) {
            if (i !== 6 * 32 + 5) {
                assert.strictEqual(reloaded.pixels[i], img.pixels[i]);
            }
        }
    } finally {
        fs.rmSync(tmpDir, {recursive: true, force: true});
    }
});
