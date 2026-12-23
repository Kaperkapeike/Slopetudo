const CapabilityRouter = require("./CapabilityRouter");
const MapStainMarkerCapability = require("../../core/capabilities/MapStainMarkerCapability");
const ValetudoStainMarker = require("../../entities/core/ValetudoStainMarker");
const Logger = require("../../Logger");

class MapStainMarkerCapabilityRouter extends CapabilityRouter {
    initRoutes() {
        this.router.get("/", (req, res) => {
            res.json({
                ...this.capability.getProperties(),
                simulatedMarkers: this.capability.getSimulatedMarkers()
            });
        });

        this.router.put("/", this.validator, async (req, res) => {
            if (!MapStainMarkerCapability.isEnabled(this.capability.robot.config)) {
                Logger.warn("MapStainMarkerCapabilityRouter: Rejected setSimulatedMarkers, feature is disabled under experimental settings");
                res.sendStatus(403);
                return;
            }

            if (!Array.isArray(req.body)) {
                return res.sendStatus(400);
            }

            const markers = [];
            for (const rawMarker of req.body) {
                if (
                    typeof rawMarker.type !== "string" ||
                    !Array.isArray(rawMarker.points) ||
                    rawMarker.points.length !== 1 ||
                    typeof rawMarker.points[0]?.x !== "number" ||
                    typeof rawMarker.points[0]?.y !== "number" ||
                    !isFinite(rawMarker.points[0].x) ||
                    !isFinite(rawMarker.points[0].y)
                ) {
                    return res.sendStatus(400);
                }

                markers.push(new ValetudoStainMarker({
                    type: rawMarker.type,
                    points: [{x: rawMarker.points[0].x, y: rawMarker.points[0].y}],
                    metaData: rawMarker.metaData ?? {}
                }));
            }

            try {
                await this.capability.setSimulatedMarkers(markers);
                res.sendStatus(200);
            } catch (e) {
                this.sendErrorResponse(req, res, e);
            }
        });
    }
}

module.exports = MapStainMarkerCapabilityRouter;
