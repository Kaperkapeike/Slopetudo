import LineClientStructure from "./LineClientStructure";
import {considerHiDPI} from "../../utils/helpers";

/**
 * Unpassable threshold annotation (firmware `vws.npthrsd`).
 *
 * Same geometry as a regular threshold (a line defined by two points), but the
 * robot is not allowed to cross it. Drawn as a red, diagonally hatched band
 * with a dashed outline to clearly distinguish it from the green, passable
 * ThresholdClientStructure.
 *
 * metaData is carried through untouched so that unedited properties of the
 * annotation survive a save round-trip.
 */
class UnpassableThresholdClientStructure extends LineClientStructure {
    public static readonly TYPE = "UnpassableThresholdClientStructure";

    public metaData?: Record<string, unknown>;

    constructor(
        x0: number, y0: number,
        x1: number, y1: number,
        active?: boolean,
        metaData?: Record<string, unknown>
    ) {
        super(
            x0, y0,
            x1, y1,
            active ?? true
        );

        this.metaData = metaData;
    }

    protected setLineStyle(ctx: CanvasRenderingContext2D) {/* unnecessary */}

    protected drawLine(ctx: CanvasRenderingContext2D, p0: DOMPoint, p1: DOMPoint, scaleFactor: number): void {
        const dx = p1.x - p0.x;
        const dy = p1.y - p0.y;
        const length = Math.sqrt(dx * dx + dy * dy);
        const angle = Math.atan2(dy, dx);

        const MAP_UNIT_WIDTH = 1;
        const scaledWidth = MAP_UNIT_WIDTH * scaleFactor;

        ctx.save();

        ctx.translate(p0.x, p0.y);
        ctx.rotate(angle);

        ctx.fillStyle = "rgba(239, 68, 68, 0.6)";
        ctx.fillRect(0, -scaledWidth / 2, length, scaledWidth);

        // Diagonal hatch across the band, signalling "do not cross"
        const hatchStep = Math.max(considerHiDPI(6), scaledWidth);

        ctx.beginPath();
        ctx.lineWidth = Math.max(0.5, considerHiDPI(0.75));

        ctx.strokeStyle = "rgba(239, 68, 68, 0.9)";

        for (let x = 0; x < length; x += hatchStep) {
            ctx.moveTo(x, -scaledWidth / 2);
            ctx.lineTo(x + scaledWidth, scaledWidth / 2);
        }
        ctx.stroke();

        // Dashed outline in a strong red, unlike the solid green passable threshold
        ctx.setLineDash([considerHiDPI(6), considerHiDPI(4)]);
        ctx.lineWidth = considerHiDPI(1);

        ctx.strokeStyle = "rgb(220, 38, 38)";
        ctx.strokeRect(0, -scaledWidth / 2, length, scaledWidth);
        ctx.setLineDash([]);

        ctx.restore();
    }
}

export default UnpassableThresholdClientStructure;
