const WALL_BIT = 0x80;
const MAX_ISLAND_PIXELS = 6;
const MAX_ISLAND_SPAN = 4;
const MAX_SPUR_LENGTH = 2;

const CARDINALS = [[1, 0], [-1, 0], [0, 1], [0, -1]];
const DIAGONALS = [[1, 1], [1, -1], [-1, 1], [-1, -1]];
const NEIGHBORS = [...CARDINALS, ...DIAGONALS];
const WALL_AXES = [[1, 0], [0, 1], [1, 1], [1, -1]];

type Raster = {width: number, height: number, pixels: Uint8Array};
type Point = {x: number, y: number};

function at(raster: Raster, x: number, y: number): number {
    return x >= 0 && x < raster.width && y >= 0 && y < raster.height ?
        raster.pixels[y * raster.width + x] : 0;
}

function isRoomWall(value: number, room: number): boolean {
    return value === WALL_BIT || value === (WALL_BIT | room);
}

function removeWallIslands(raster: Raster, room: number): void {
    const {width, height, pixels} = raster;
    const visited = new Uint8Array(pixels.length);
    for (let start = 0; start < pixels.length; start++) {
        if (visited[start] || !isRoomWall(pixels[start], room)) {
            continue;
        }
        let enclosed = true;
        let minX = start % width;
        let maxX = minX;
        let minY = Math.floor(start / width);
        let maxY = minY;
        const component = [start];
        visited[start] = 1;

        for (let i = 0; i < component.length; i++) {
            const x = component[i] % width;
            const y = Math.floor(component[i] / width);
            minX = Math.min(minX, x);
            maxX = Math.max(maxX, x);
            minY = Math.min(minY, y);
            maxY = Math.max(maxY, y);

            for (const [dx, dy] of NEIGHBORS) {
                const nx = x + dx;
                const ny = y + dy;
                if (nx < 0 || nx >= width || ny < 0 || ny >= height) {
                    enclosed = false;
                    continue;
                }
                const index = ny * width + nx;
                const value = pixels[index];
                if (isRoomWall(value, room)) {
                    if (!visited[index]) {
                        visited[index] = 1;
                        component.push(index);
                    }
                } else if (value !== room) {
                    enclosed = false;
                }
            }
        }

        if (enclosed && component.length <= MAX_ISLAND_PIXELS &&
            maxX - minX < MAX_ISLAND_SPAN && maxY - minY < MAX_ISLAND_SPAN) {
            for (const index of component) {
                pixels[index] = 0;
            }
        }
    }
}

function trimWallSpurs(raster: Raster, room: number): void {
    const {width, pixels} = raster;
    const trim = new Set<number>();

    for (let index = 0; index < pixels.length; index++) {
        if (!isRoomWall(pixels[index], room)) {
            continue;
        }
        const x = index % width;
        const y = Math.floor(index / width);
        for (const [dx, dy] of CARDINALS) {
            // The neighboring parallel wall must support the complete spur on both sides.
            const tx = -dy;
            const ty = dx;
            const current = (offset: number) => at(raster, x + offset * tx, y + offset * ty);
            const backing = (offset: number) => at(raster, x + dx + offset * tx, y + dy + offset * ty);
            if (current(-1) !== room || !isRoomWall(backing(-1), room)) {
                continue;
            }

            for (let length = 1; length <= MAX_SPUR_LENGTH; length++) {
                const offset = length - 1;
                if (!isRoomWall(current(offset), room) ||
                    !isRoomWall(backing(offset), room) ||
                    at(raster, x - dx + offset * tx, y - dy + offset * ty) !== room) {
                    break;
                }
                if (current(length) === room && isRoomWall(backing(length), room)) {
                    for (let i = 0; i < length; i++) {
                        trim.add(index + i * (tx + ty * width));
                    }
                    break;
                }
            }
        }
    }

    for (const index of trim) {
        pixels[index] = 0;
    }
}

function trimJaggedWallPixels(raster: Raster, room: number): void {
    const {width, pixels} = raster;
    const trim: number[] = [];
    for (let index = 0; index < pixels.length; index++) {
        if (!isRoomWall(pixels[index], room)) {
            continue;
        }
        const x = index % width;
        const y = Math.floor(index / width);
        const nearby = NEIGHBORS.map(([dx, dy]) => at(raster, x + dx, y + dy));
        const floorCount = nearby.filter(neighbor => neighbor === room).length;
        const voidCount = nearby.filter(neighbor => neighbor === 0).length;
        const wallCount = nearby.filter(neighbor => isRoomWall(neighbor, room)).length;
        const wall = (dx: number, dy: number) => isRoomWall(at(raster, x + dx, y + dy), room);
        const alongWall = WALL_AXES.some(([dx, dy]) => wall(dx, dy) && wall(-dx, -dy));

        if (floorCount >= 6 && !alongWall && voidCount <= 1 &&
            floorCount + voidCount + wallCount === NEIGHBORS.length &&
            !NEIGHBORS.some(([dx, dy]) => wall(dx, dy) && wall(2 * dx, 2 * dy))) {
            // Keep the ends of straight walls and trim small bends pointing into the room.
            trim.push(index);
        }
    }

    for (const index of trim) {
        pixels[index] = 0;
    }
}

/**
 * Find small wall artifacts to erase without changing the source raster.
 *
 * @param {Uint8Array} pixels map bytes in file order
 * @param {number} width map width in cells
 * @param {number} height map height in cells
 * @param {number} room ID of the selected room
 * @returns {Point[]} wall cells to erase
 */
export function cleanRoom(pixels: Uint8Array, width: number, height: number, room: number): Point[] {
    if (room < 1 || room > 63 || !pixels.includes(room)) {
        return [];
    }
    const raster = {width: width, height: height, pixels: new Uint8Array(pixels)};
    removeWallIslands(raster, room);
    trimWallSpurs(raster, room);
    trimJaggedWallPixels(raster, room);

    const edits: Point[] = [];
    raster.pixels.forEach((value, index) => {
        if (value !== pixels[index]) {
            edits.push({x: index % width, y: Math.floor(index / width)});
        }
    });
    return edits;
}
