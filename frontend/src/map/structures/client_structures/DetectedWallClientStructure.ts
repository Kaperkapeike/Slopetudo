import LineClientStructure from "./LineClientStructure";
import {considerHiDPI} from "../../utils/helpers";

/**
 * Editable LIDAR-detected wall structure for the map editor.
 *
 * Behaves like a VirtualWallClientStructure (move by dragging the line,
 * resize by dragging the move handle, delete via the delete button)
 * but carries the firmware wall metadata (roomId, wallType, normal)
 * needed to write the wall back via wallInfoV3.
 *
 * Visual style: cyan to distinguish from virtual walls (red),
 * no-go areas (red) and carpets (brown).
 */
class DetectedWallClientStructure extends LineClientStructure {
    public static readonly TYPE = "DetectedWallClientStructure";

    public roomId: number | undefined;
    public wallType: number | undefined;
    public normalX: number | undefined;
    public normalY: number | undefined;

    constructor(
        x0: number, y0: number,
        x1: number, y1: number,
        roomId?: number,
        wallType?: number,
        normalX?: number,
        normalY?: number,
        active?: boolean
    ) {
        super(
            x0, y0,
            x1, y1,
            active ?? false
        );

        this.roomId = roomId;
        this.wallType = wallType;
        this.normalX = normalX;
        this.normalY = normalY;
    }

    protected setLineStyle(ctx: CanvasRenderingContext2D) {
        ctx.strokeStyle = "rgb(34, 211, 238)";
        ctx.lineWidth = considerHiDPI(5);
        ctx.lineCap = "round";

        if (this.active) {
            ctx.setLineDash([
                considerHiDPI(15),
                considerHiDPI(5)
            ]);
        }
    }
}

export default DetectedWallClientStructure;
