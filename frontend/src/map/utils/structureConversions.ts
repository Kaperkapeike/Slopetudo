import {ValetudoMapCarpet, ValetudoMapFurniture} from "../../api";
import CarpetClientStructure from "../structures/client_structures/CarpetClientStructure";
import FurnitureClientStructure from "../structures/client_structures/FurnitureClientStructure";
import {PointCoordinates} from "./types";

/**
 * Shared conversions from editable client structures to the Valetudo objects
 * sent to the robot capabilities. Used by the merged map editors.
 */

export const carpetClientStructuresToValetudo = (
    carpetItems: Array<CarpetClientStructure>,
    convertPixelCoordinatesToCMSpace: (coordinates: PointCoordinates) => PointCoordinates
): Array<ValetudoMapCarpet> => {
    const carpets: Array<ValetudoMapCarpet> = [];

    carpetItems.forEach((item) => {
        // Bounding box of the (axis-aligned) carpet structure
        const minX = Math.min(item.x0, item.x1, item.x2, item.x3);
        const maxX = Math.max(item.x0, item.x1, item.x2, item.x3);
        const minY = Math.min(item.y0, item.y1, item.y2, item.y3);
        const maxY = Math.max(item.y0, item.y1, item.y2, item.y3);

        const pMin = convertPixelCoordinatesToCMSpace({x: minX, y: minY});
        const pMax = convertPixelCoordinatesToCMSpace({x: maxX, y: maxY});

        carpets.push({
            points: [
                {x: pMin.x, y: pMin.y},
                {x: pMax.x, y: pMin.y},
                {x: pMax.x, y: pMax.y},
                {x: pMin.x, y: pMax.y}
            ],
            metaData: {
                id: item.carpetId,
                ellipse: item.ellipse
            }
        });
    });

    return carpets;
};

export const furnitureClientStructuresToValetudo = (
    furnitureItems: Array<FurnitureClientStructure>,
    convertPixelCoordinatesToCMSpace: (coordinates: PointCoordinates) => PointCoordinates
): Array<ValetudoMapFurniture> => {
    const furniture: Array<ValetudoMapFurniture> = [];

    furnitureItems.forEach((item) => {
        const p0 = convertPixelCoordinatesToCMSpace({
            x: item.x0,
            y: item.y0
        });
        const p1 = convertPixelCoordinatesToCMSpace({
            x: item.x1,
            y: item.y1
        });
        const p2 = convertPixelCoordinatesToCMSpace({
            x: item.x2,
            y: item.y2
        });
        const p3 = convertPixelCoordinatesToCMSpace({
            x: item.x3,
            y: item.y3
        });

        // Calculate angle from the first edge
        const angleRad = Math.atan2(p1.y - p0.y, p1.x - p0.x);
        const angleDeg = ((angleRad * 180 / Math.PI) % 360 + 360) % 360;

        furniture.push({
            type: item.furnitureType,
            points: [p0, p1, p2, p3],
            metaData: {
                furnitureType: item.furnitureType,
                angle: angleDeg,
            }
        });
    });

    return furniture;
};
