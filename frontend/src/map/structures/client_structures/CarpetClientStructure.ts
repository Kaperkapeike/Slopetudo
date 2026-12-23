import RestrictedZoneClientStructure from "./RestrictedZoneClientStructure";
import {Canvas2DContextTrackingWrapper} from "../../utils/Canvas2DContextTrackingWrapper";
import {considerHiDPI} from "../../utils/helpers";

import deleteButtonIconSVG from "../icons/delete_zone.svg";
import scaleButtonIconSVG from "../icons/scale_zone.svg";

const img_delete_button = new Image();
img_delete_button.src = deleteButtonIconSVG;

const img_scale_button = new Image();
img_scale_button.src = scaleButtonIconSVG;

/**
 * Editable carpet structure for the map editor.
 *
 * Supports the same interactions as virtual restriction zones (move by
 * dragging, resize via the scale button, delete via the delete button).
 * Additionally supports round carpets: an ellipse inscribed in the
 * bounding box (vendor "ellipse" flag in vw.addcpt entries).
 *
 * Visual style: brown to distinguish from no-go areas (red), no-mop areas
 * and furniture markers (orange).
 */
class CarpetClientStructure extends RestrictedZoneClientStructure {
    public static readonly TYPE = "CarpetClientStructure";

    public ellipse: boolean;
    public carpetId: string | number | undefined;

    protected activeStyle : { stroke: string, fill: string } = {
        stroke: "rgb(141, 85, 36)",
        fill: "rgba(141, 85, 36, 0)"
    };

    protected style : { stroke: string, fill: string } = {
        stroke: "rgb(141, 85, 36)",
        fill: "rgba(141, 85, 36, 0.25)"
    };

    constructor(
        x0: number, y0: number,
        x1: number, y1: number,
        x2: number, y2: number,
        x3: number, y3: number,
        ellipse: boolean = false,
        carpetId?: string | number,
        active?: boolean
    ) {
        super(x0, y0, x1, y1, x2, y2, x3, y3, active);

        this.ellipse = ellipse;
        this.carpetId = carpetId;
    }

    draw(ctxWrapper: Canvas2DContextTrackingWrapper, transformationMatrixToScreenSpace: DOMMatrixInit, scaleFactor: number): void {
        if (!this.ellipse) {
            super.draw(ctxWrapper, transformationMatrixToScreenSpace, scaleFactor);
            return;
        }

        const ctx = ctxWrapper.getContext();
        const p0 = new DOMPoint(this.x0, this.y0).matrixTransform(transformationMatrixToScreenSpace);
        const p2 = new DOMPoint(this.x2, this.y2).matrixTransform(transformationMatrixToScreenSpace);

        const centerX = (p0.x + p2.x) / 2;
        const centerY = (p0.y + p2.y) / 2;
        const radiusX = Math.abs(p2.x - p0.x) / 2;
        const radiusY = Math.abs(p2.y - p0.y) / 2;

        ctxWrapper.save();

        ctx.lineWidth = considerHiDPI(5);
        ctx.lineCap = "round";

        if (this.active) {
            ctx.setLineDash([
                considerHiDPI(8),
                considerHiDPI(6)
            ]);
        }

        ctx.strokeStyle = this.active ? this.activeStyle.stroke : this.style.stroke;
        ctx.fillStyle = this.active ? this.activeStyle.fill : this.style.fill;

        ctx.save();
        ctx.strokeStyle = "rgba(0,0,0, 0.8)";
        ctx.lineWidth = ctx.lineWidth + considerHiDPI(2);

        ctx.beginPath();
        ctx.ellipse(centerX, centerY, radiusX, radiusY, 0, 0, 2 * Math.PI);
        ctx.stroke();

        ctx.restore();

        ctx.beginPath();
        ctx.ellipse(centerX, centerY, radiusX, radiusY, 0, 0, 2 * Math.PI);
        ctx.fill();
        ctx.stroke();

        ctxWrapper.restore();

        if (this.active) {
            const scaledDeleteButtonSize = this.getControlElementImageScaledSize(img_delete_button, scaleFactor);
            const scaledScaleButtonSize = this.getControlElementImageScaledSize(img_scale_button, scaleFactor);

            ctx.drawImage(
                this.getOptimizedImage(img_delete_button, scaledDeleteButtonSize.width, scaledDeleteButtonSize.height),
                p0.x - scaledDeleteButtonSize.width / 2,
                p0.y - scaledDeleteButtonSize.height / 2,
                scaledDeleteButtonSize.width,
                scaledDeleteButtonSize.height
            );

            ctx.drawImage(
                this.getOptimizedImage(img_scale_button, scaledScaleButtonSize.width, scaledScaleButtonSize.height),
                p2.x - scaledScaleButtonSize.width / 2,
                p2.y - scaledScaleButtonSize.height / 2,
                scaledScaleButtonSize.width,
                scaledScaleButtonSize.height
            );
        }
    }
}

export default CarpetClientStructure;
