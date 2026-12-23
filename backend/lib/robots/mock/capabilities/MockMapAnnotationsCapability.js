const MapAnnotationsCapability = require("../../../core/capabilities/MapAnnotationsCapability");
const ValetudoMapAnnotation = require("../../../entities/core/ValetudoMapAnnotation");
const { LineMapEntity, PolygonMapEntity } = require("../../../entities/map/entities");

/**
 * Mock implementation of the MapAnnotationsCapability.
 *
 * Stores annotations in RAM and renders them as map entities on the mock
 * robot's map, so that the full round trip
 * PUT annotations -> map polling -> map entities
 * can be exercised without a real robot.
 *
 * @extends MapAnnotationsCapability<import("../MockValetudoRobot")>
 */
class MockMapAnnotationsCapability extends MapAnnotationsCapability {
    /**
     * @param {object} options
     * @param {import("../MockValetudoRobot")} options.robot
     * @param {Array<import("../../../entities/core/ValetudoMapAnnotation").ValetudoMapAnnotationType>} [options.supportedAnnotationTypes]
     */
    constructor(options) {
        super({
            ...options,
            supportedAnnotationTypes: options.supportedAnnotationTypes ?? [
                ValetudoMapAnnotation.TYPE.THRESHOLD,
                ValetudoMapAnnotation.TYPE.UNPASSABLE_THRESHOLD,
                ValetudoMapAnnotation.TYPE.CURTAIN,
                ValetudoMapAnnotation.TYPE.RAMP,
            ]
        });

        /** @type {Array<ValetudoMapAnnotation>} */
        this.annotations = [];
    }

    /**
     * @param {Array<ValetudoMapAnnotation>} mapAnnotations
     * @returns {Promise<void>}
     */
    async setMapAnnotations(mapAnnotations) {
        this.annotations = mapAnnotations.map(annotation => {
            return new ValetudoMapAnnotation({
                type: annotation.type,
                points: annotation.points.map(p => ({x: p.x, y: p.y})),
                metaData: annotation.metaData
            });
        });

        // Rebuild the mock map so the annotations show up in the next map poll
        if (typeof this.robot.buildMap === "function") {
            await this.robot.buildMap();
        }
    }

    /**
     * @returns {Array<ValetudoMapAnnotation>}
     */
    getMapAnnotations() {
        return this.annotations;
    }

    /**
     * Converts the stored annotations into map entities for the mock robot's map.
     *
     * @returns {Array<import("../../../entities/map/entities/MapEntity")>}
     */
    getMapEntities() {
        const entities = [];

        for (const annotation of this.annotations) {
            switch (annotation.type) {
                case ValetudoMapAnnotation.TYPE.THRESHOLD:
                case ValetudoMapAnnotation.TYPE.UNPASSABLE_THRESHOLD:
                case ValetudoMapAnnotation.TYPE.CURTAIN: {
                    entities.push(new LineMapEntity({
                        type: annotation.type,
                        points: [
                            Math.round(annotation.points[0].x), Math.round(annotation.points[0].y),
                            Math.round(annotation.points[1].x), Math.round(annotation.points[1].y)
                        ],
                        metaData: annotation.metaData
                    }));
                    break;
                }

                case ValetudoMapAnnotation.TYPE.RAMP: {
                    const points = annotation.points.slice(0, 8);

                    entities.push(new PolygonMapEntity({
                        type: PolygonMapEntity.TYPE.RAMP,
                        points: points.flatMap(p => [Math.round(p.x), Math.round(p.y)]),
                        metaData: annotation.metaData
                    }));
                    break;
                }
            }
        }

        return entities;
    }
}

module.exports = MockMapAnnotationsCapability;
