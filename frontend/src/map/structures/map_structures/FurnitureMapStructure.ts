import MapStructure from "./MapStructure";
import {Canvas2DContextTrackingWrapper} from "../../utils/Canvas2DContextTrackingWrapper";
import {considerHiDPI} from "../../utils/helpers";

/**
 * Renders a furniture marker on the map.
 *
 * Furniture is drawn as a semi-transparent filled rectangle with a dashed border
 * and a label showing the furniture type. This is visually distinct from
 * obstacles (which are drawn as circles with icons) and carpets (which use a
 * hatched pattern).
 */
class FurnitureMapStructure extends MapStructure {
    public static readonly TYPE = "FurnitureMapStructure";

    private readonly points: Array<{x: number, y: number}>;
    private readonly furnitureType: string;
    private readonly angle: number;

    constructor(
        points: Array<{x: number, y: number}>,
        furnitureType: string,
        angle: number = 0
    ) {
        super(points[0].x, points[0].y);
        this.points = points;
        this.furnitureType = furnitureType;
        this.angle = angle;
    }

    draw(ctxWrapper: Canvas2DContextTrackingWrapper, transformationMatrixToScreenSpace: DOMMatrixInit, scaleFactor: number): void {
        const ctx = ctxWrapper.getContext();

        const screenPoints = this.points.map(p =>
            new DOMPoint(p.x, p.y).matrixTransform(transformationMatrixToScreenSpace)
        );

        if (screenPoints.length < 3) {
            return;
        }

        ctxWrapper.save();

        // Calculate center for rotation and label
        const centerX = screenPoints.reduce((sum, p) => sum + p.x, 0) / screenPoints.length;
        const centerY = screenPoints.reduce((sum, p) => sum + p.y, 0) / screenPoints.length;

        // Draw the furniture polygon
        ctx.beginPath();
        ctx.moveTo(screenPoints[0].x, screenPoints[0].y);
        for (let i = 1; i < screenPoints.length; i++) {
            ctx.lineTo(screenPoints[i].x, screenPoints[i].y);
        }
        ctx.closePath();

        // Semi-transparent fill with a warm color to distinguish from obstacles
        ctx.fillStyle = "rgba(255, 152, 0, 0.15)"; // Orange with low opacity
        ctx.fill();

        // Dashed border
        ctx.strokeStyle = "rgba(255, 152, 0, 0.6)";
        ctx.lineWidth = considerHiDPI(1.5);
        ctx.setLineDash([considerHiDPI(4), considerHiDPI(4)]);
        ctx.stroke();
        ctx.setLineDash([]);

        // Draw furniture type label at center
        if (scaleFactor > 0.5) {
            const label = this.formatFurnitureType(this.furnitureType);
            const fontSize = considerHiDPI(10);

            ctx.font = `${fontSize}px sans-serif`;
            ctx.fillStyle = "rgba(255, 152, 0, 0.9)";
            ctx.textAlign = "center";
            ctx.textBaseline = "middle";

            // Draw text background for readability
            const textMetrics = ctx.measureText(label);
            const padding = considerHiDPI(2);
            ctx.fillStyle = "rgba(0, 0, 0, 0.5)";
            ctx.fillRect(
                centerX - textMetrics.width / 2 - padding,
                centerY - fontSize / 2 - padding,
                textMetrics.width + padding * 2,
                fontSize + padding * 2
            );

            ctx.fillStyle = "rgba(255, 183, 77, 0.95)";
            ctx.fillText(label, centerX, centerY);
        }

        ctxWrapper.restore();
    }

    private formatFurnitureType(type: string): string {
        // Convert snake_case to readable format
        return type
            .split("_")
            .map(word => word.charAt(0).toUpperCase() + word.slice(1))
            .join(" ");
    }
}

export default FurnitureMapStructure;
