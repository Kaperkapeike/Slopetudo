const CapabilityRouter = require("./CapabilityRouter");
const ValetudoMapSegment = require("../../entities/core/ValetudoMapSegment");
const fs = require("fs");

class MapSegmentationCapabilityRouter extends CapabilityRouter {
    initRoutes() {
        this.router.get("/", async (req, res) => {
            try {
                // Use robot's segments if available, otherwise fall back to imported map
                const segments = await this.capability.getSegments();
                if (segments && segments.length > 0) {
                    res.json(segments);
                    return;
                }
                // Check for imported map file (for testing/development)
                const importedMapPath = "/tmp/imported_map.json";
                if (fs.existsSync(importedMapPath)) {
                    const importedMap = JSON.parse(fs.readFileSync(importedMapPath, "utf8"));
                    // Extract segments from imported map layers
                    const importedSegments = [];
                    if (importedMap.layers) {
                        importedMap.layers.forEach(layer => {
                            if (layer.type === "segment" && layer.metaData?.segmentId) {
                                importedSegments.push({
                                    __class: "ValetudoMapSegment",
                                    metaData: {},
                                    id: layer.metaData.segmentId,
                                    name: layer.metaData.name,
                                    material: layer.metaData.material || "generic",
                                    type: layer.metaData.type,
                                    index: layer.metaData.index
                                });
                            }
                        });
                    }
                    res.json(importedSegments);
                    return;
                }
                res.json(segments);
            } catch (e) {
                this.sendErrorResponse(req, res, e);
            }
        });

        this.router.put("/", this.validator, async (req, res) => {
            if (req.body.action === "start_segment_action") {
                if (Array.isArray(req.body.segment_ids)) {
                    try {
                        const options = {};

                        if (typeof req.body.iterations === "number") {
                            options.iterations = req.body.iterations;
                        }

                        if (req.body.customOrder === true) {
                            options.customOrder = true;
                        }

                        await this.capability.executeSegmentAction(req.body.segment_ids.map(sid => {
                            return new ValetudoMapSegment({
                                id: sid
                            });
                        }), options);

                        res.sendStatus(200);
                    } catch (e) {
                        this.sendErrorResponse(req, res, e);
                    }
                } else {
                    res.sendStatus(400);
                }
            } else if (req.body.action === "hide_segments") {
                if (Array.isArray(req.body.segment_ids)) {
                    try {
                        await this.capability.hideSegments(req.body.segment_ids);
                        res.sendStatus(200);
                    } catch (e) {
                        this.sendErrorResponse(req, res, e);
                    }
                } else {
                    res.sendStatus(400);
                }
            } else if (req.body.action === "show_segments") {
                if (Array.isArray(req.body.segment_ids)) {
                    try {
                        await this.capability.showSegments(req.body.segment_ids);
                        res.sendStatus(200);
                    } catch (e) {
                        this.sendErrorResponse(req, res, e);
                    }
                } else {
                    res.sendStatus(400);
                }
            } else if (req.body.action === "show_all_segments") {
                try {
                    await this.capability.showAllSegments();
                    res.sendStatus(200);
                } catch (e) {
                    this.sendErrorResponse(req, res, e);
                }
            } else {
                res.sendStatus(400);
            }
        });

        this.router.get("/hidden", async (req, res) => {
            try {
                res.json({
                    hidden_segments: this.capability.getHiddenSegments()
                });
            } catch (e) {
                this.sendErrorResponse(req, res, e);
            }
        });
    }
}

module.exports = MapSegmentationCapabilityRouter;
