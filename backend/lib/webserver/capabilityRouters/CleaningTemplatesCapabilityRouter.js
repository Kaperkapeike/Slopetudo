const CapabilityRouter = require("./CapabilityRouter");

class CleaningTemplatesCapabilityRouter extends CapabilityRouter {
    initRoutes() {
        this.router.get("/", async (req, res) => {
            try {
                res.json(await this.capability.getState());
            } catch (e) {
                this.sendErrorResponse(req, res, e);
            }
        });

        this.router.put("/", this.validator, async (req, res) => {
            try {
                switch (req.body.action) {
                    case "save":
                        res.json(await this.capability.saveTemplate(req.body.template));
                        break;
                    case "rename":
                        res.json(await this.capability.renameTemplate(req.body.id, req.body.label));
                        break;
                    case "delete":
                        await this.capability.deleteTemplate(req.body.id);
                        res.sendStatus(200);
                        break;
                    case "execute":
                        await this.capability.executeTemplate(req.body.id);
                        res.sendStatus(200);
                        break;
                    default:
                        res.sendStatus(400);
                }
            } catch (e) {
                if (typeof e.statusCode === "number") {
                    res.status(e.statusCode).json({message: e.message});
                } else {
                    this.sendErrorResponse(req, res, e);
                }
            }
        });
    }
}

module.exports = CleaningTemplatesCapabilityRouter;
