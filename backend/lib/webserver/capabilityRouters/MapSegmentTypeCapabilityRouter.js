const CapabilityRouter = require("./CapabilityRouter");
const Logger = require("../../Logger");
const MapSegmentTypeCapability = require("../../core/capabilities/MapSegmentTypeCapability");
const ValetudoMapSegment = require("../../entities/core/ValetudoMapSegment");

class MapSegmentTypeCapabilityRouter extends CapabilityRouter {
    initRoutes() {
        this.router.get(["/profile", "/profile/:segmentId"], async (req, res) => {
            if (!MapSegmentTypeCapability.isEnabled(this.capability.robot.config)) {
                res.sendStatus(403);
                return;
            }

            try {
                res.json(await this.capability.cleaningProfiles?.getProfile(req.params.segmentId) ?? null);
            } catch (e) {
                this.sendErrorResponse(req, res, e);
            }
        });

        this.router.put("/", this.validator, async (req, res) => {
            if (!MapSegmentTypeCapability.isEnabled(this.capability.robot.config)) {
                Logger.warn("MapSegmentTypeCapabilityRouter: Room settings are disabled under experimental settings");
                res.sendStatus(403);
                return;
            }

            if (req.body.action === "set_segment_type") {
                if (req.body.segment_id && Number.isInteger(req.body.type)) {
                    try {
                        await this.capability.setSegmentType(
                            new ValetudoMapSegment({id: req.body.segment_id}),
                            req.body.type
                        );

                        res.sendStatus(200);
                    } catch (e) {
                        this.sendErrorResponse(req, res, e);
                    }
                } else {
                    res.sendStatus(400);
                }
                return;
            }

            const profiles = this.capability.cleaningProfiles;
            if (!profiles) {
                res.sendStatus(400);
                return;
            }

            try {
                const {action, segment_id, revision, profile, position, enabled} = req.body;
                switch (action) {
                    case "set_cleaning_profile":
                        await profiles.setProfile(segment_id, revision, profile);
                        break;
                    case "set_cleaning_order":
                        await profiles.setOrder(segment_id, revision, position);
                        break;
                    case "set_cleaning_profiles_enabled":
                        await profiles.setEnabled(enabled);
                        break;
                    case "publish_room_settings":
                        await profiles.publish(revision, req.body);
                        break;
                    default:
                        res.sendStatus(400);
                        return;
                }
                res.sendStatus(200);
            } catch (e) {
                this.sendErrorResponse(req, res, e);
            }
        });
    }
}

module.exports = MapSegmentTypeCapabilityRouter;
