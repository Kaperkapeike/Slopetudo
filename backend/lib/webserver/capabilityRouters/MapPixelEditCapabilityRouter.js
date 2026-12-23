const CapabilityRouter = require("./CapabilityRouter");
const Logger = require("../../Logger");
const MapPixelEditCapability = require("../../core/capabilities/MapPixelEditCapability");

/**
 * HTTP routes for MapPixelEditCapability.
 *
 * GET  /frames       -> editable frame components (outer + optional rism) as Base64
 * PUT  /pixels       -> apply targeted pixel edits and write the persistence file
 * GET  /png          -> current segment-map PNG layer (active segmentation state)
 * PUT  /png/preview  -> dry-run PNG edits (no write), returns edited image + hash
 * PUT  /png          -> apply PNG edits with optimistic-concurrency hash gate,
 *                       atomic write (409 on baseSha256 mismatch)
 * PUT  /png/undo     -> restore the files changed by the most recent PNG edit
 *
 * All are gated behind the experimental mapPixelEditEnabled toggle because
 * they write vendor map files directly (reboot required to take effect).
 */
class MapPixelEditCapabilityRouter extends CapabilityRouter {
    initRoutes() {
        this.router.get("/frames", this.validator, async (req, res) => {
            if (!MapPixelEditCapability.isEnabled(this.capability.robot.config)) {
                Logger.warn("MapPixelEditCapabilityRouter: rejected getFrames, feature disabled");
                res.sendStatus(403);
                return;
            }
            try {
                res.json(await this.capability.getFrames());
            } catch (e) {
                this.sendErrorResponse(req, res, e);
            }
        });

        this.router.put("/pixels", this.validator, async (req, res) => {
            if (!MapPixelEditCapability.isEnabled(this.capability.robot.config)) {
                Logger.warn("MapPixelEditCapabilityRouter: rejected applyPixelEdits, feature disabled");
                res.sendStatus(403);
                return;
            }
            try {
                await this.capability.applyPixelEdits(req.body);
                res.sendStatus(200);
            } catch (e) {
                this.sendErrorResponse(req, res, e);
            }
        });

        // --- PNG segment-map layer (additive; active segmentation state) ---

        this.router.get("/png", this.validator, async (req, res) => {
            if (!MapPixelEditCapability.isEnabled(this.capability.robot.config)) {
                Logger.warn("MapPixelEditCapabilityRouter: rejected getPngLayer, feature disabled");
                res.sendStatus(403);
                return;
            }
            try {
                res.json(await this.capability.getPngLayer());
            } catch (e) {
                this.sendErrorResponse(req, res, e);
            }
        });

        this.router.put("/png/preview", this.validator, async (req, res) => {
            if (!MapPixelEditCapability.isEnabled(this.capability.robot.config)) {
                Logger.warn("MapPixelEditCapabilityRouter: rejected previewPngEdits, feature disabled");
                res.sendStatus(403);
                return;
            }
            try {
                res.json(await this.capability.previewPngEdits(req.body));
            } catch (e) {
                this._sendPngError(req, res, e);
            }
        });

        this.router.put("/png", this.validator, async (req, res) => {
            if (!MapPixelEditCapability.isEnabled(this.capability.robot.config)) {
                Logger.warn("MapPixelEditCapabilityRouter: rejected applyPngEdits, feature disabled");
                res.sendStatus(403);
                return;
            }
            try {
                res.json(await this.capability.applyPngEdits(req.body));
            } catch (e) {
                this._sendPngError(req, res, e);
            }
        });

        this.router.put("/png/undo", this.validator, async (req, res) => {
            if (!MapPixelEditCapability.isEnabled(this.capability.robot.config)) {
                res.sendStatus(403);
                return;
            }
            if (typeof req.body?.baseSha256 !== "string") {
                res.sendStatus(400);
                return;
            }
            try {
                await this.capability.undoPngEdits(req.body);
                res.sendStatus(204);
            } catch (e) {
                this._sendPngError(req, res, e);
            }
        });
    }

    /**
     * Maps PNG-layer errors to proper status codes (409 for hash conflicts).
     *
     * @param {any} req
     * @param {any} res
     * @param {Error} e
     * @private
     */
    _sendPngError(req, res, e) {
        if (e && /** @type {{code?: string}} */ (e).code === "PNG_LAYER_CONFLICT") {
            Logger.warn("MapPixelEditCapabilityRouter: PNG layer conflict", {message: e.message});
            res.status(409).json(e.message);
            return;
        }
        this.sendErrorResponse(req, res, e);
    }
}

module.exports = MapPixelEditCapabilityRouter;
