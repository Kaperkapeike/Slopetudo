const Logger = require("../../../Logger");
const MapStructureEditCapability = require("../../../core/capabilities/MapStructureEditCapability");
const {LineMapEntity, ValetudoMap} = require("../../../entities/map");

/**
 * Mock implementation of MapStructureEditCapability for UI development.
 * Actually updates the robot's map state so that changes are visible in the UI.
 *
 * @extends MapStructureEditCapability<import("../MockValetudoRobot")>
 */
class MockMapStructureEditCapability extends MapStructureEditCapability {
    /**
     * @param {object} options
     * @param {import("../MockValetudoRobot")} options.robot
     */
    constructor(options) {
        super(options);
    }

    /**
     * Replaces all detected_wall entities in the map with the provided walls.
     *
     * @param {Array<{type: string, points: number[], metaData: object}>} walls
     * @returns {Promise<void>}
     */
    async setDetectedWalls(walls) {
        Logger.debug(`Mock: setDetectedWalls called with ${walls.length} walls`);

        const currentMap = this.robot.state.map;
        const otherEntities = currentMap.entities.filter(e => {
            return e.type !== LineMapEntity.TYPE.DETECTED_WALL && e.type !== LineMapEntity.TYPE.DOOR;
        });

        // Keep existing doors, replace walls
        const existingDoors = currentMap.entities.filter(e => e.type === LineMapEntity.TYPE.DOOR);

        const wallEntities = walls.map(w => new LineMapEntity({
            type: LineMapEntity.TYPE.DETECTED_WALL,
            points: w.points,
            metaData: w.metaData ?? {}
        }));

        this.robot.state.map = new ValetudoMap({
            metaData: currentMap.metaData,
            size: currentMap.size,
            pixelSize: currentMap.pixelSize,
            layers: currentMap.layers,
            entities: [...otherEntities, ...wallEntities, ...existingDoors]
        });

        this.robot.emitMapUpdated();
    }

    /**
     * Replaces all door entities in the map with the provided doors.
     *
     * @param {Array<{type: string, points: number[], metaData: object}>} doors
     * @returns {Promise<void>}
     */
    async setDetectedDoors(doors) {
        Logger.debug(`Mock: setDetectedDoors called with ${doors.length} doors`);

        const currentMap = this.robot.state.map;
        const otherEntities = currentMap.entities.filter(e => {
            return e.type !== LineMapEntity.TYPE.DETECTED_WALL && e.type !== LineMapEntity.TYPE.DOOR;
        });

        // Keep existing walls, replace doors
        const existingWalls = currentMap.entities.filter(e => e.type === LineMapEntity.TYPE.DETECTED_WALL);

        const doorEntities = doors.map(d => new LineMapEntity({
            type: LineMapEntity.TYPE.DOOR,
            points: d.points,
            metaData: d.metaData ?? {}
        }));

        this.robot.state.map = new ValetudoMap({
            metaData: currentMap.metaData,
            size: currentMap.size,
            pixelSize: currentMap.pixelSize,
            layers: currentMap.layers,
            entities: [...otherEntities, ...existingWalls, ...doorEntities]
        });

        this.robot.emitMapUpdated();
    }

    getProperties() {
        return {
            supportedWallTypes: [0, 1],
            supportedDoorTypes: [0]
        };
    }
}

module.exports = MockMapStructureEditCapability;
