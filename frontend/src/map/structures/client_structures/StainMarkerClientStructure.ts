import ClientStructure from "./ClientStructure";
import {Canvas2DContextTrackingWrapper} from "../../utils/Canvas2DContextTrackingWrapper";
import {PointCoordinates} from "../../utils/types";
import {StructureInterceptionHandlerResult} from "../Structure";
import {calculateBoxAroundPoint, considerHiDPI, isInsideBox} from "../../utils/helpers";

import deleteButtonIconSVG from "../icons/delete_zone.svg";

const img_delete_button = new Image();
img_delete_button.src = deleteButtonIconSVG;

/**
 * Editable simulated stain/particle marker for the map editor.
 *
 * A single point marker with a type label. Visual style: purple dashed circle
 * with a "SIM" prefix to distinguish simulations from detected obstacles (red)
 * and furniture (orange). Supports move (drag) and delete interactions.
 *
 * Simulated markers are a Valetudo-local simulation only - they are not sent
 * to the robot and have no confirmed effect on cleaning.
 */
class StainMarkerClientStructure extends ClientStructure {
    public static readonly TYPE = "StainMarkerClientStructure";

    public markerType: string;
    public markerLabel: string;

    private static readonly RADIUS = 12;

    constructor(
        x0: number, y0: number,
        markerType: string,
        markerLabel: string,
        active?: boolean
    ) {
        super(x0, y0);
        this.markerType = markerType;
        this.markerLabel = markerLabel;

        this.active = active ?? true;
    }

    draw(ctxWrapper: Canvas2DContextTrackingWrapper, transformationMatrixToScreenSpace: DOMMatrixInit, scaleFactor: number): void {
        const ctx = ctxWrapper.getContext();

        const center = new DOMPoint(this.x0, this.y0).matrixTransform(transformationMatrixToScreenSpace);
        const radius = considerHiDPI(StainMarkerClientStructure.RADIUS) * Math.min(scaleFactor, 2);

        ctxWrapper.save();

        ctx.beginPath();
        ctx.arc(center.x, center.y, radius, 0, 2 * Math.PI);

        // Purple styling to distinguish simulations from detected obstacles (red) and furniture (orange)
        if (this.active) {
            ctx.strokeStyle = "rgb(156, 39, 176)";
            ctx.fillStyle = "rgba(156, 39, 176, 0.25)";
            ctx.setLineDash([considerHiDPI(8), considerHiDPI(6)]);
        } else {
            ctx.strokeStyle = "rgba(156, 39, 176, 0.7)";
            ctx.fillStyle = "rgba(156, 39, 176, 0.12)";
            ctx.setLineDash([considerHiDPI(4), considerHiDPI(4)]);
        }

        ctx.lineWidth = considerHiDPI(3);
        ctx.fill();
        ctx.stroke();
        ctx.setLineDash([]);

        // Label below the marker
        if (scaleFactor > 0.3) {
            const label = `SIM ${this.markerLabel}`;
            const fontSize = considerHiDPI(10);

            ctx.font = `${fontSize}px sans-serif`;
            ctx.textAlign = "center";
            ctx.textBaseline = "middle";

            const textMetrics = ctx.measureText(label);
            const padding = considerHiDPI(2);
            const labelY = center.y + radius + fontSize;

            ctx.fillStyle = "rgba(0, 0, 0, 0.6)";
            ctx.fillRect(
                center.x - textMetrics.width / 2 - padding,
                labelY - fontSize / 2 - padding,
                textMetrics.width + padding * 2,
                fontSize + padding * 2
            );

            ctx.fillStyle = "rgba(206, 147, 216, 0.95)";
            ctx.fillText(label, center.x, labelY);
        }

        ctxWrapper.restore();

        if (this.active) {
            const scaledDeleteButtonSize = this.getControlElementImageScaledSize(img_delete_button, scaleFactor);
            const deleteButtonPos = {
                x: center.x,
                y: center.y - radius - scaledDeleteButtonSize.height / 2 - considerHiDPI(4)
            };

            ctx.drawImage(
                this.getOptimizedImage(img_delete_button, scaledDeleteButtonSize.width, scaledDeleteButtonSize.height),
                deleteButtonPos.x - scaledDeleteButtonSize.width / 2,
                deleteButtonPos.y - scaledDeleteButtonSize.height / 2,
                scaledDeleteButtonSize.width,
                scaledDeleteButtonSize.height
            );
        }
    }

    private getDeleteButtonPosition(center: DOMPoint, scaleFactor: number): PointCoordinates {
        const scaledDeleteButtonSize = this.getControlElementImageScaledSize(img_delete_button, scaleFactor);
        const radius = considerHiDPI(StainMarkerClientStructure.RADIUS) * Math.min(scaleFactor, 2);

        return {
            x: center.x,
            y: center.y - radius - scaledDeleteButtonSize.height / 2 - considerHiDPI(4)
        };
    }

    tap(tappedPoint: PointCoordinates, transformationMatrixToScreenSpace: DOMMatrixInit, scaleFactor: number): StructureInterceptionHandlerResult {
        const center = new DOMPoint(this.x0, this.y0).matrixTransform(transformationMatrixToScreenSpace);
        const radius = considerHiDPI(StainMarkerClientStructure.RADIUS) * Math.min(scaleFactor, 2);

        if (this.active) {
            const deleteButtonPos = this.getDeleteButtonPosition(center, scaleFactor);
            const scaledDeleteButtonSize = this.getControlElementImageScaledSize(img_delete_button, scaleFactor);
            const deleteButtonHitboxPadding = Math.max(scaledDeleteButtonSize.width, scaledDeleteButtonSize.height) / 2;

            if (isInsideBox(tappedPoint, calculateBoxAroundPoint(deleteButtonPos, deleteButtonHitboxPadding))) {
                return { deleteMe: true, stopPropagation: true };
            }
        }

        if (isInsideBox(tappedPoint, calculateBoxAroundPoint(center, radius))) {
            this.active = true;
            return { stopPropagation: true, requestDraw: true };
        } else if (this.active) {
            this.active = false;
            return { stopPropagation: false, requestDraw: true };
        }

        return { stopPropagation: false };
    }

    translate(
        startCoordinates: PointCoordinates,
        lastCoordinates: PointCoordinates,
        currentCoordinates: PointCoordinates,
        transformationMatrixToScreenSpace: DOMMatrixInit,
        scaleFactor: number,
        pixelSize: number
    ): StructureInterceptionHandlerResult {
        if (!this.active) {
            return { stopPropagation: false };
        }

        const center = new DOMPoint(this.x0, this.y0).matrixTransform(transformationMatrixToScreenSpace);
        const radius = considerHiDPI(StainMarkerClientStructure.RADIUS) * Math.min(scaleFactor, 2);

        if (!isInsideBox(lastCoordinates, calculateBoxAroundPoint(center, radius))) {
            return { stopPropagation: false };
        }

        const {dx, dy} = ClientStructure.calculateTranslateDelta(lastCoordinates, currentCoordinates, transformationMatrixToScreenSpace);

        this.x0 += dx;
        this.y0 += dy;

        return { stopPropagation: true, requestDraw: true };
    }
}

export default StainMarkerClientStructure;
