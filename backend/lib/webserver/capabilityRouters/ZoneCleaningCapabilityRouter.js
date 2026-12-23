const CapabilityRouter = require("./CapabilityRouter");
const ValetudoZone = require("../../entities/core/ValetudoZone");

class ZoneCleaningCapabilityRouter extends CapabilityRouter {
    initRoutes() {
        this.router.put("/", this.validator, async (req, res) => {
            if (["clean", "add_to_active_cleaning"].includes(req.body.action) && Array.isArray(req.body.zones)) {
                if (req.body.action === "add_to_active_cleaning" &&
                    (!this.capability.getProperties().addToActiveCleaning || req.body.zones.length !== 1)) {
                    return res.sendStatus(400);
                }
                try {
                    const zones = req.body.zones.map(z => {
                        if (!(z.points)) {
                            throw new Error("Invalid Zone");
                        }

                        return new ValetudoZone({
                            points: {
                                pA: {
                                    x: z.points.pA?.x,
                                    y: z.points.pA?.y,
                                },
                                pB: {
                                    x: z.points.pB?.x,
                                    y: z.points.pB?.y,
                                },
                                pC: {
                                    x: z.points.pC?.x,
                                    y: z.points.pC?.y,
                                },
                                pD: {
                                    x: z.points.pD?.x,
                                    y: z.points.pD?.y,
                                },
                            },
                        });
                    });
                    if (req.body.action === "add_to_active_cleaning") {
                        await this.capability.addZones(zones);
                    } else {
                        await this.capability.start({zones: zones, iterations: req.body.iterations ?? 1});
                    }

                    res.sendStatus(200);
                } catch (e) {
                    this.sendErrorResponse(req, res, e);
                }
            } else {
                res.sendStatus(400);
            }
        });
    }
}

module.exports = ZoneCleaningCapabilityRouter;
