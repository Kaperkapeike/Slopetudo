const CapabilityRouter = require("./CapabilityRouter");
const ValetudoMapFurniture = require("../../entities/core/ValetudoMapFurniture");
const MapFurnitureCapability = require("../../core/capabilities/MapFurnitureCapability");
const Logger = require("../../Logger");

class MapFurnitureCapabilityRouter extends CapabilityRouter {
    initRoutes() {
        this.router.put("/", this.validator, async (req, res) => {
            if (!MapFurnitureCapability.isEnabled(this.capability.robot.config)) {
                Logger.warn("MapFurnitureCapabilityRouter: Rejected setMapFurniture, feature is disabled under experimental settings");
                res.sendStatus(403);
                return;
            }

            if (!Array.isArray(req.body)) {
                return res.sendStatus(400);
            }

            const furniture = [];
            for (const rawFurniture of req.body) {
                if (!rawFurniture.type || !Array.isArray(rawFurniture.points) || rawFurniture.points.length < 2) {
                    return res.sendStatus(400);
                }

                furniture.push(new ValetudoMapFurniture({
                    type: rawFurniture.type,
                    points: rawFurniture.points.map(p => ({ x: p.x, y: p.y })),
                    metaData: rawFurniture.metaData ?? {}
                }));
            }

            try {
                await this.capability.setMapFurniture(furniture);
                res.sendStatus(200);
            } catch (e) {
                this.sendErrorResponse(req, res, e);
            }
        });
    }
}

module.exports = MapFurnitureCapabilityRouter;
