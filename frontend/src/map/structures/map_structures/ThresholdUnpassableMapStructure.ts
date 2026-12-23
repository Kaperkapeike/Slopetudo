import MapStructure from "./MapStructure";
import {Canvas2DContextTrackingWrapper} from "../../utils/Canvas2DContextTrackingWrapper";
import {considerHiDPI} from "../../utils/helpers";

/**
 * Read-only display of an unpassable threshold (firmware `vws.npthrsd`).
 *
 * Same geometry as ThresholdMapStructure (a line defined by two points), but
 * rendered in red with a dashed outline and diagonal hatch so it is clearly
 * distinguishable from the green, passable threshold.
 */
class ThresholdUnpassableMapStructure extends MapStructure {
    public static readonly TYPE = "ThresholdUnpassableMapStructure";

    private x1: number;
    private y1: number;

    constructor(
        x0: number, y0: number,
        x1: number, y1: number
    ) {
        super(x0, y0);

        this.x1 = x1;
        this.y1 = y1;
    }

    draw(ctxWrapper: Canvas2DContextTrackingWrapper, transformationMatrixToScreenSpace: DOMMatrixInit, scaleFactor: number): void {
        const ctx = ctxWrapper.getContext();
        const p0 = new DOMPoint(this.x0, this.y0).matrixTransform(transformationMatrixToScreenSpace);
        const p1 = new DOMPoint(this.x1, this.y1).matrixTransform(transformationMatrixToScreenSpace);

        const dx = p1.x - p0.x;
        const dy = p1.y - p0.y;
        const length = Math.sqrt(dx * dx + dy * dy);
        const angle = Math.atan2(dy, dx);

        const MAP_UNIT_WIDTH = 1;
        const scaledWidth = MAP_UNIT_WIDTH * scaleFactor;

        ctxWrapper.save();

        ctx.translate(p0.x, p0.y);
        ctx.rotate(angle);

        ctx.fillStyle = "rgba(239, 68, 68, 0.15)";
        ctx.fillRect(0, -scaledWidth / 2, length, scaledWidth);

        // Diagonal hatch across the band, signalling "do not cross"
        const hatchStep = Math.max(considerHiDPI(6), scaledWidth);

        ctx.beginPath();
        ctx.lineWidth = Math.max(0.5, considerHiDPI(0.5));
        ctx.strokeStyle = "rgba(239, 68, 68, 0.5)";

        for (let x = 0; x < length; x += hatchStep) {
            ctx.moveTo(x, -scaledWidth / 2);
            ctx.lineTo(x + scaledWidth, scaledWidth / 2);
        }
        ctx.stroke();

        // Dashed outline in red, unlike the solid green passable threshold
        ctx.setLineDash([considerHiDPI(6), considerHiDPI(4)]);
        ctx.lineWidth = considerHiDPI(1);
        ctx.strokeStyle = "rgb(220, 38, 38)";
        ctx.strokeRect(0, -scaledWidth / 2, length, scaledWidth);
        ctx.setLineDash([]);

        ctxWrapper.restore();
    }
}

export default ThresholdUnpassableMapStructure;
