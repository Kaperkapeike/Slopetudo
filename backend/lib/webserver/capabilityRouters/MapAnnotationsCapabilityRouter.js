const CapabilityRouter = require("./CapabilityRouter");
const ValetudoMapAnnotation = require("../../entities/core/ValetudoMapAnnotation");

class MapAnnotationsCapabilityRouter extends CapabilityRouter {
    initRoutes() {
        this.router.put("/", this.validator, async (req, res) => {
            if (!Array.isArray(req.body)) {
                return res.status(400).json("Map annotations must be an array");
            }

            const supportedAnnotationTypes = this.capability.supportedAnnotationTypes ?? [];

            const mapAnnotations = [];
            for (const [index, rawAnnotation] of req.body.entries()) {
                if (rawAnnotation === null || typeof rawAnnotation !== "object" || Array.isArray(rawAnnotation)) {
                    return res.status(400).json(`Annotation at index ${index} must be an object`);
                }

                if (typeof rawAnnotation.type !== "string" || !supportedAnnotationTypes.includes(rawAnnotation.type)) {
                    return res.status(400).json(
                        `Annotation at index ${index} has unsupported type "${rawAnnotation.type}". ` +
                        `Supported types: ${supportedAnnotationTypes.join(", ")}`
                    );
                }

                if (
                    !Array.isArray(rawAnnotation.points) ||
                    rawAnnotation.points.length < 2 ||
                    !rawAnnotation.points.every(p => {
                        return p !== null && typeof p === "object" &&
                            typeof p.x === "number" && Number.isFinite(p.x) &&
                            typeof p.y === "number" && Number.isFinite(p.y);
                    })
                ) {
                    return res.status(400).json(
                        `Annotation at index ${index} must contain an array of at least 2 points with numeric x and y coordinates`
                    );
                }

                if (
                    rawAnnotation.metaData !== undefined &&
                    (rawAnnotation.metaData === null || typeof rawAnnotation.metaData !== "object" || Array.isArray(rawAnnotation.metaData))
                ) {
                    return res.status(400).json(`Annotation at index ${index} has invalid metaData: expected an object`);
                }

                /*
                    Ramps are written as rotated rectangles and consume exactly 4 points.
                    Anything below that would produce NaN coordinates that the
                    firmware would silently discard.
                 */
                if (rawAnnotation.type === ValetudoMapAnnotation.TYPE.RAMP && rawAnnotation.points.length !== 4) {
                    return res.status(400).json(
                        `Annotation at index ${index} is a ramp and must contain exactly 4 points, got ${rawAnnotation.points.length}`
                    );
                }

                mapAnnotations.push(new ValetudoMapAnnotation({
                    type: rawAnnotation.type,
                    points: rawAnnotation.points.map(p => ({x: p.x, y: p.y})),
                    metaData: rawAnnotation.metaData
                }));
            }

            try {
                await this.capability.setMapAnnotations(mapAnnotations);
                res.sendStatus(200);
            } catch (e) {
                this.sendErrorResponse(req, res, e);
            }
        });
    }
}

module.exports = MapAnnotationsCapabilityRouter;
