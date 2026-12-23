const CapabilityRouter = require("./CapabilityRouter");
const MapStructureEditCapability = require("../../core/capabilities/MapStructureEditCapability");
const Logger = require("../../Logger");

class MapStructureEditCapabilityRouter extends CapabilityRouter {
    initRoutes() {
        this.router.put("/walls", this.validator, async (req, res) => {
            if (!MapStructureEditCapability.isEnabled(this.capability.robot.config)) {
                Logger.warn("MapStructureEditCapabilityRouter: Rejected setDetectedWalls, feature is disabled under experimental settings");
                res.sendStatus(403);
                return;
            }

            if (!Array.isArray(req.body)) {
                return res.sendStatus(400);
            }

            const walls = [];
            for (const rawWall of req.body) {
                if (!Array.isArray(rawWall.points) || rawWall.points.length !== 4) {
                    return res.sendStatus(400);
                }

                walls.push({
                    type: "detected_wall",
                    points: rawWall.points,
                    metaData: rawWall.metaData ?? {}
                });
            }

            try {
                await this.capability.setDetectedWalls(walls);
                res.sendStatus(200);
            } catch (e) {
                this.sendErrorResponse(req, res, e);
            }
        });

        this.router.put("/doors", this.validator, async (req, res) => {
            if (!MapStructureEditCapability.isEnabled(this.capability.robot.config)) {
                Logger.warn("MapStructureEditCapabilityRouter: Rejected setDetectedDoors, feature is disabled under experimental settings");
                res.sendStatus(403);
                return;
            }

            if (!Array.isArray(req.body)) {
                return res.sendStatus(400);
            }

            const doors = [];
            for (const rawDoor of req.body) {
                if (!Array.isArray(rawDoor.points) || rawDoor.points.length !== 4) {
                    return res.sendStatus(400);
                }

                doors.push({
                    type: "door",
                    points: rawDoor.points,
                    metaData: rawDoor.metaData ?? {}
                });
            }

            try {
                await this.capability.setDetectedDoors(doors);
                res.sendStatus(200);
            } catch (e) {
                this.sendErrorResponse(req, res, e);
            }
        });
    }
}

module.exports = MapStructureEditCapabilityRouter;
