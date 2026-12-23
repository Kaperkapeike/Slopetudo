import LineClientStructure from "./LineClientStructure";
import {considerHiDPI} from "../../utils/helpers";

/**
 * Editable door structure for the map editor.
 *
 * Same interactions as DetectedWallClientStructure but carries
 * door metadata (doorId, neighborDoorId, doorType, doorStatus)
 * needed to write the door back via doorInfoV3.
 *
 * Visual style: amber to distinguish from walls (cyan) and
 * virtual walls (red).
 */
class DetectedDoorClientStructure extends LineClientStructure {
    public static readonly TYPE = "DetectedDoorClientStructure";

    public doorId: number | undefined;
    public neighborDoorId: number | undefined;
    public doorType: number | undefined;
    public doorStatus: number | undefined;

    constructor(
        x0: number, y0: number,
        x1: number, y1: number,
        doorId?: number,
        neighborDoorId?: number,
        doorType?: number,
        doorStatus?: number,
        active?: boolean
    ) {
        super(
            x0, y0,
            x1, y1,
            active ?? false
        );

        this.doorId = doorId;
        this.neighborDoorId = neighborDoorId;
        this.doorType = doorType;
        this.doorStatus = doorStatus;
    }

    protected setLineStyle(ctx: CanvasRenderingContext2D) {
        ctx.strokeStyle = "rgb(245, 158, 11)";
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

export default DetectedDoorClientStructure;
