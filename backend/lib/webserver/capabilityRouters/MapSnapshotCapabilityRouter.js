const CapabilityRouter = require("./CapabilityRouter");
const ValetudoMapSnapshot = require("../../entities/core/ValetudoMapSnapshot");

class MapSnapshotCapabilityRouter extends CapabilityRouter {
    initRoutes() {
        this.router.get("/", async (req, res) => {
            try {
                res.json(await this.capability.getSnapshots());
            } catch (e) {
                this.sendErrorResponse(req, res, e);
            }
        });

        this.router.put("/", this.validator, async (req, res) => {
            if (req.body.action === "restore" && req.body.id !== undefined) {
                try {
                    const result = await this.capability.restoreSnapshot(new ValetudoMapSnapshot({id: req.body.id}));
                    if (result === undefined) {
                        res.sendStatus(200);
                    } else {
                        res.json(result);
                    }
                } catch (e) {
                    this.sendErrorResponse(req, res, e);
                }
            } else if (req.body.action === "create" && typeof this.capability.createSnapshot === "function") {
                try {
                    const snapshot = await this.capability.createSnapshot();
                    res.json(snapshot);
                } catch (e) {
                    this.sendErrorResponse(req, res, e);
                }
            } else {
                res.sendStatus(400);
            }
        });
    }
}

module.exports = MapSnapshotCapabilityRouter;
