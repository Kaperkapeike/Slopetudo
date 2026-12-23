const CapabilityRouter = require("./CapabilityRouter");
const ValetudoMapCarpet = require("../../entities/core/ValetudoMapCarpet");
const Logger = require("../../Logger");

class MapCarpetCapabilityRouter extends CapabilityRouter {
    initRoutes() {
        this.router.put("/", this.validator, async (req, res) => {
            if (!Array.isArray(req.body)) {
                return res.sendStatus(400);
            }

            const carpets = [];

            for (const rawCarpet of req.body) {
                if (!Array.isArray(rawCarpet.points) || rawCarpet.points.length < 2) {
                    return res.sendStatus(400);
                }

                if (rawCarpet.metaData?.noCarpet === true) {
                    Logger.warn("MapCarpetCapabilityRouter: Rejected no-carpet zone in setMapCarpets (read-only)");
                    return res.sendStatus(400);
                }

                carpets.push(new ValetudoMapCarpet({
                    points: rawCarpet.points.map(p => ({x: p.x, y: p.y})),
                    metaData: rawCarpet.metaData ?? {}
                }));
            }

            try {
                await this.capability.setMapCarpets(carpets);
                res.sendStatus(200);
            } catch (e) {
                this.sendErrorResponse(req, res, e);
            }
        });
    }
}

module.exports = MapCarpetCapabilityRouter;
