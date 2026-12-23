import BaseMap, {MapContainer, MapProps, MapState} from "./BaseMap";
import {Capability, RawMapEntityType, RawMapLayerMaterial, StatusState} from "../api";
import {ActionsContainer} from "./Styled";
import SegmentLabelMapStructure from "./structures/map_structures/SegmentLabelMapStructure";
import SegmentActions from "./actions/edit_map_actions/SegmentActions";
import CuttingLineClientStructure from "./structures/client_structures/CuttingLineClientStructure";
import VirtualWallClientStructure from "./structures/client_structures/VirtualWallClientStructure";
import VirtualRestrictionActions from "./actions/edit_map_actions/VirtualRestrictionActions";
import NoGoAreaClientStructure from "./structures/client_structures/NoGoAreaClientStructure";
import NoMopAreaClientStructure from "./structures/client_structures/NoMopAreaClientStructure";
import HelpDialog from "../components/HelpDialog";
import HelpAction from "./actions/edit_map_actions/HelpAction";
import {ProviderContext} from "notistack";
import React from "react";
import {PathDrawer} from "./PathDrawer";
import ThresholdClientStructure from "./structures/client_structures/ThresholdClientStructure";
import UnpassableThresholdClientStructure from "./structures/client_structures/UnpassableThresholdClientStructure";
import MapAnnotationActions from "./actions/edit_map_actions/MapAnnotationActions";
import CurtainClientStructure from "./structures/client_structures/CurtainClientStructure";
import RampClientStructure from "./structures/client_structures/RampClientStructure";
import FurnitureClientStructure from "./structures/client_structures/FurnitureClientStructure";
import StainMarkerClientStructure from "./structures/client_structures/StainMarkerClientStructure";
import StainMarkerActions from "./actions/edit_map_actions/StainMarkerActions";
import CarpetClientStructure from "./structures/client_structures/CarpetClientStructure";
import DetectedWallClientStructure from "./structures/client_structures/DetectedWallClientStructure";
import DetectedDoorClientStructure from "./structures/client_structures/DetectedDoorClientStructure";
import StructureEditActions from "./actions/edit_map_actions/StructureEditActions";

export type mode = "segments" | "virtual_restrictions" | "annotations" | "structure_edit" | "stain_markers";

interface EditMapProps extends MapProps {
    supportedCapabilities: {
        [Capability.CombinedVirtualRestrictions]: boolean,

        [Capability.MapSegmentEdit]: boolean,
        [Capability.MapSegmentRename]: boolean
        [Capability.MapSegmentMaterialControl]: boolean

        [Capability.MapAnnotations]: boolean
        [Capability.MapFurniture]: boolean
        [Capability.MapStainMarker]: boolean
        [Capability.MapCarpet]: boolean
        [Capability.MapStructureEdit]: boolean
    }
    mode: mode,
    helpText: string,
    robotStatus: StatusState,
    enqueueSnackbar: ProviderContext["enqueueSnackbar"]
}

interface EditMapState extends MapState {
    segmentNames: Record<string, string>,
    segmentMaterials: Record<string, RawMapLayerMaterial>,
    segmentTypes: Record<string, number | undefined>,
    cuttingLine: CuttingLineClientStructure | undefined,

    virtualWalls: Array<VirtualWallClientStructure>,
    noGoAreas: Array<NoGoAreaClientStructure>,
    noMopAreas: Array<NoMopAreaClientStructure>,

    thresholds: Array<ThresholdClientStructure>,
    unpassableThresholds: Array<UnpassableThresholdClientStructure>,
    curtains: Array<CurtainClientStructure>,
    ramps: Array<RampClientStructure>,

    furnitureItems: Array<FurnitureClientStructure>,
    stainMarkerItems: Array<StainMarkerClientStructure>,

    carpetItems: Array<CarpetClientStructure>,

    detectedWalls: Array<DetectedWallClientStructure>,
    detectedDoors: Array<DetectedDoorClientStructure>,

    helpDialogOpen: boolean
}

class EditMap extends BaseMap<EditMapProps, EditMapState> {
    protected pendingVirtualRestrictionsStructuresUpdate = false;
    protected pendingMapAnnotationsStructuresUpdate = false;
    protected pendingFurnitureStructuresUpdate = false;
    protected pendingStainMarkerStructuresUpdate = false;
    protected pendingCarpetStructuresUpdate = false;
    protected pendingStructureEditStructuresUpdate = false;

    constructor(props: EditMapProps) {
        super(props);

        this.state = {
            selectedSegmentIds: [],
            dialogOpen: false,
            dialogTitle: "Hello World",
            dialogBody: "This should never be visible",

            segmentNames: {},
            segmentMaterials: {},
            segmentTypes: {},
            cuttingLine: undefined,

            virtualWalls: [],
            noGoAreas: [],
            noMopAreas: [],

            thresholds: [],
            unpassableThresholds: [],
            curtains: [],
            ramps: [],

            furnitureItems: [],
            stainMarkerItems: [],

            carpetItems: [],

            detectedWalls: [],
            detectedDoors: [],

            helpDialogOpen: false
        };

        this.updateVirtualRestrictionClientStructures(props.mode !== "virtual_restrictions");
        this.updateMapAnnotationsClientStructures(props.mode !== "annotations");
        // Slopetudo addition: furniture lives in the annotations editor
        this.updateFurnitureClientStructures(props.mode !== "annotations");
        this.updateStainMarkerClientStructures(props.mode !== "stain_markers");
        // Slopetudo addition: carpets live in the virtual restrictions editor
        this.updateCarpetClientStructures(props.mode !== "virtual_restrictions");
        this.updateStructureEditClientStructures(props.mode !== "structure_edit");
    }

    protected async updateDrawableComponents(): Promise<void> {
        await new Promise<void>((resolve) => {
            this.drawableComponentsMutex.take(() => {
                resolve();
            });
        });


        this.drawableComponents = [];

        await this.mapLayerManager.draw(this.props.rawMap, this.props.paletteMode);
        this.drawableComponents.push(this.mapLayerManager.getCanvas());

        this.updateStructures(this.props.mode);

        if (this.props.mode === "virtual_restrictions") {
            const pathsImage = await PathDrawer.drawPaths( {
                pathMapEntities: this.props.rawMap.entities.filter(e => {
                    return e.type === RawMapEntityType.Path;
                }),
                mapWidth: this.props.rawMap.size.x,
                mapHeight: this.props.rawMap.size.y,
                pixelSize: this.props.rawMap.pixelSize,
                paletteMode: this.props.paletteMode,
                opacity: 0.5
            });

            this.drawableComponents.push(pathsImage);
        }

        this.updateState();

        this.drawableComponentsMutex.leave();
    }

    private updateStructures(mode: mode) : void {
        this.structureManager.updateMapStructuresFromMapData({
            metaData: this.props.rawMap.metaData,
            size: this.props.rawMap.size,
            pixelSize: this.props.rawMap.pixelSize,
            layers: this.props.rawMap.layers,
            entities: this.props.rawMap.entities.filter(e => {
                switch (e.type) {
                    case RawMapEntityType.ChargerLocation:
                    case RawMapEntityType.Carpet:
                    case RawMapEntityType.DetectedWall:
                    case RawMapEntityType.Door:
                        return true;
                    default:
                        return false;
                }
            })
        });

        if (mode === "virtual_restrictions") {
            // remove all segment labels
            this.structureManager.getMapStructures().forEach(s => {
                if (s.type === SegmentLabelMapStructure.TYPE) {
                    this.structureManager.removeMapStructure(s);
                }
            });
        }
    }


    protected updateState() : void {
        super.updateState();

        const segmentNames = {} as Record<string, string>;
        const segmentMaterials = {} as Record<string, RawMapLayerMaterial>;
        const segmentTypes = {} as Record<string, number | undefined>;
        this.structureManager.getMapStructures().forEach(s => {
            if (s.type === SegmentLabelMapStructure.TYPE) {
                const label = s as SegmentLabelMapStructure;

                segmentNames[label.id] = label.name ?? label.id;
                segmentMaterials[label.id] = label.material ?? RawMapLayerMaterial.Generic;
                segmentTypes[label.id] = label.segmentType;
            }
        });


        this.setState({
            segmentNames: segmentNames,
            segmentMaterials: segmentMaterials,
            segmentTypes: segmentTypes,
            cuttingLine: this.structureManager.getClientStructures().find(s => {
                if (s.type === CuttingLineClientStructure.TYPE) {
                    return true;
                }
            }) as CuttingLineClientStructure,

            virtualWalls: this.structureManager.getClientStructures().filter(s => {
                if (s.type === VirtualWallClientStructure.TYPE) {
                    return true;
                }
            }) as Array<VirtualWallClientStructure>,
            noGoAreas: this.structureManager.getClientStructures().filter(s => {
                if (s.type === NoGoAreaClientStructure.TYPE) {
                    return true;
                }
            }) as Array<NoGoAreaClientStructure>,
            noMopAreas: this.structureManager.getClientStructures().filter(s => {
                if (s.type === NoMopAreaClientStructure.TYPE) {
                    return true;
                }
            }) as Array<NoMopAreaClientStructure>,

            thresholds: this.structureManager.getClientStructures().filter(s => {
                if (s.type === ThresholdClientStructure.TYPE) {
                    return true;
                }
            }) as Array<ThresholdClientStructure>,

            unpassableThresholds: this.structureManager.getClientStructures().filter(s => {
                if (s.type === UnpassableThresholdClientStructure.TYPE) {
                    return true;
                }
            }) as Array<UnpassableThresholdClientStructure>,

            curtains: this.structureManager.getClientStructures().filter(s => {
                if (s.type === CurtainClientStructure.TYPE) {
                    return true;
                }
            }) as Array<CurtainClientStructure>,

            ramps: this.structureManager.getClientStructures().filter(s => {
                if (s.type === RampClientStructure.TYPE) {
                    return true;
                }
            }) as Array<RampClientStructure>,

            furnitureItems: this.structureManager.getClientStructures().filter(s => {
                if (s.type === FurnitureClientStructure.TYPE) {
                    return true;
                }
            }) as Array<FurnitureClientStructure>,

            stainMarkerItems: this.structureManager.getClientStructures().filter(s => {
                if (s.type === StainMarkerClientStructure.TYPE) {
                    return true;
                }
            }) as Array<StainMarkerClientStructure>,

            carpetItems: this.structureManager.getClientStructures().filter(s => {
                if (s.type === CarpetClientStructure.TYPE) {
                    return true;
                }
            }) as Array<CarpetClientStructure>,

            detectedWalls: this.structureManager.getClientStructures().filter(s => {
                if (s.type === DetectedWallClientStructure.TYPE) {
                    return true;
                }
            }) as Array<DetectedWallClientStructure>,

            detectedDoors: this.structureManager.getClientStructures().filter(s => {
                if (s.type === DetectedDoorClientStructure.TYPE) {
                    return true;
                }
            }) as Array<DetectedDoorClientStructure>,
        });
    }

    private updateVirtualRestrictionClientStructures(remove: boolean) : void {
        if (remove) {
            this.structureManager.getClientStructures().forEach(s => {
                switch (s.type) {
                    case VirtualWallClientStructure.TYPE:
                    case NoGoAreaClientStructure.TYPE:
                    case NoMopAreaClientStructure.TYPE:
                        this.structureManager.removeClientStructure(s);
                }
            });
        } else {
            this.props.rawMap.entities.forEach(e => {
                switch (e.type) {
                    case RawMapEntityType.VirtualWall: {
                        const p0 = this.structureManager.convertCMCoordinatesToPixelSpace({x: e.points[0], y: e.points[1]});
                        const p1 = this.structureManager.convertCMCoordinatesToPixelSpace({x: e.points[2], y: e.points[3]});

                        this.structureManager.addClientStructure(new VirtualWallClientStructure(
                            p0.x, p0.y,
                            p1.x, p1.y,
                            false
                        ));
                        break;
                    }
                    case RawMapEntityType.NoGoArea: {
                        const p0 = this.structureManager.convertCMCoordinatesToPixelSpace({x: e.points[0], y: e.points[1]});
                        const p1 = this.structureManager.convertCMCoordinatesToPixelSpace({x: e.points[2], y: e.points[3]});
                        const p2 = this.structureManager.convertCMCoordinatesToPixelSpace({x: e.points[4], y: e.points[5]});
                        const p3 = this.structureManager.convertCMCoordinatesToPixelSpace({x: e.points[6], y: e.points[7]});


                        this.structureManager.addClientStructure(new NoGoAreaClientStructure(
                            p0.x, p0.y,
                            p1.x, p1.y,
                            p2.x, p2.y,
                            p3.x, p3.y,
                            false
                        ));
                        break;
                    }
                    case RawMapEntityType.NoMopArea: {
                        const p0 = this.structureManager.convertCMCoordinatesToPixelSpace({x: e.points[0], y: e.points[1]});
                        const p1 = this.structureManager.convertCMCoordinatesToPixelSpace({x: e.points[2], y: e.points[3]});
                        const p2 = this.structureManager.convertCMCoordinatesToPixelSpace({x: e.points[4], y: e.points[5]});
                        const p3 = this.structureManager.convertCMCoordinatesToPixelSpace({x: e.points[6], y: e.points[7]});


                        this.structureManager.addClientStructure(new NoMopAreaClientStructure(
                            p0.x, p0.y,
                            p1.x, p1.y,
                            p2.x, p2.y,
                            p3.x, p3.y,
                            false
                        ));
                        break;
                    }

                }
            });
        }
    }

    private updateMapAnnotationsClientStructures(remove: boolean) : void {
        if (remove) {
            this.structureManager.getClientStructures().forEach(s => {
                switch (s.type) {
                    case ThresholdClientStructure.TYPE:
                        this.structureManager.removeClientStructure(s);
                        break;
                    case UnpassableThresholdClientStructure.TYPE:
                        this.structureManager.removeClientStructure(s);
                        break;
                    case CurtainClientStructure.TYPE:
                        this.structureManager.removeClientStructure(s);
                        break;
                    case RampClientStructure.TYPE:
                        this.structureManager.removeClientStructure(s);
                        break;
                }
            });
        } else {
            this.props.rawMap.entities.forEach(e => {
                switch (e.type) {
                    case RawMapEntityType.Threshold: {
                        const p0 = this.structureManager.convertCMCoordinatesToPixelSpace({x: e.points[0], y: e.points[1]});
                        const p1 = this.structureManager.convertCMCoordinatesToPixelSpace({x: e.points[2], y: e.points[3]});

                        this.structureManager.addClientStructure(new ThresholdClientStructure(
                            p0.x, p0.y,
                            p1.x, p1.y,
                            false
                        ));
                        break;
                    }
                    case RawMapEntityType.UnpassableThreshold: {
                        const p0 = this.structureManager.convertCMCoordinatesToPixelSpace({x: e.points[0], y: e.points[1]});
                        const p1 = this.structureManager.convertCMCoordinatesToPixelSpace({x: e.points[2], y: e.points[3]});

                        this.structureManager.addClientStructure(new UnpassableThresholdClientStructure(
                            p0.x, p0.y,
                            p1.x, p1.y,
                            false,
                            e.metaData ? {...e.metaData} : undefined
                        ));
                        break;
                    }
                    case RawMapEntityType.Curtain: {
                        const p0 = this.structureManager.convertCMCoordinatesToPixelSpace({x: e.points[0], y: e.points[1]});
                        const p1 = this.structureManager.convertCMCoordinatesToPixelSpace({x: e.points[2], y: e.points[3]});

                        this.structureManager.addClientStructure(new CurtainClientStructure(
                            p0.x, p0.y,
                            p1.x, p1.y,
                            false
                        ));
                        break;
                    }
                    case RawMapEntityType.Ramp: {
                        const p0 = this.structureManager.convertCMCoordinatesToPixelSpace({x: e.points[0], y: e.points[1]});
                        const p1 = this.structureManager.convertCMCoordinatesToPixelSpace({x: e.points[2], y: e.points[3]});
                        const p2 = this.structureManager.convertCMCoordinatesToPixelSpace({x: e.points[4], y: e.points[5]});
                        const p3 = this.structureManager.convertCMCoordinatesToPixelSpace({x: e.points[6], y: e.points[7]});

                        this.structureManager.addClientStructure(new RampClientStructure(
                            p0.x, p0.y,
                            p1.x, p1.y,
                            p2.x, p2.y,
                            p3.x, p3.y,
                            false
                        ));
                        break;
                    }
                }
            });
        }
    }

    private updateFurnitureClientStructures(remove: boolean) : void {
        if (remove) {
            this.structureManager.getClientStructures().forEach(s => {
                if (s.type === FurnitureClientStructure.TYPE) {
                    this.structureManager.removeClientStructure(s);
                }
            });
        } else {
            this.props.rawMap.entities.forEach(e => {
                if (e.type === RawMapEntityType.Furniture) {
                    const points: Array<{x: number, y: number}> = [];

                    for (let i = 0; i < e.points.length; i += 2) {
                        points.push({
                            x: e.points[i] / this.props.rawMap.pixelSize,
                            y: e.points[i + 1] / this.props.rawMap.pixelSize
                        });
                    }

                    if (points.length >= 4) {
                        const furnitureType = e.metaData?.furnitureType ?? "sofa";

                        this.structureManager.addClientStructure(new FurnitureClientStructure(
                            points[0].x, points[0].y,
                            points[1].x, points[1].y,
                            points[2].x, points[2].y,
                            points[3].x, points[3].y,
                            furnitureType,
                            false
                        ));
                    }
                }
            });
        }
    }

    private updateCarpetClientStructures(remove: boolean) : void {
        if (remove) {
            this.structureManager.getClientStructures().forEach(s => {
                if (s.type === CarpetClientStructure.TYPE) {
                    this.structureManager.removeClientStructure(s);
                }
            });
        } else {
            this.props.rawMap.entities.forEach(e => {
                if (e.type === RawMapEntityType.Carpet && e.metaData?.noCarpet !== true) {
                    const points: Array<{x: number, y: number}> = [];

                    for (let i = 0; i < e.points.length; i += 2) {
                        points.push({
                            x: e.points[i] / this.props.rawMap.pixelSize,
                            y: e.points[i + 1] / this.props.rawMap.pixelSize
                        });
                    }

                    if (points.length >= 4) {
                        const xs = points.map(p => p.x);
                        const ys = points.map(p => p.y);

                        const minX = Math.min(...xs);
                        const maxX = Math.max(...xs);
                        const minY = Math.min(...ys);
                        const maxY = Math.max(...ys);

                        this.structureManager.addClientStructure(new CarpetClientStructure(
                            minX, minY,
                            maxX, minY,
                            maxX, maxY,
                            minX, maxY,
                            e.metaData?.ellipse === true,
                            e.metaData?.id,
                            false
                        ));
                    }
                }
            });
        }
    }

    private updateStructureEditClientStructures(remove: boolean) : void {
        if (remove) {
            this.structureManager.getClientStructures().forEach(s => {
                switch (s.type) {
                    case DetectedWallClientStructure.TYPE:
                    case DetectedDoorClientStructure.TYPE:
                        this.structureManager.removeClientStructure(s);
                        break;
                }
            });
        } else {
            this.props.rawMap.entities.forEach(e => {
                switch (e.type) {
                    case RawMapEntityType.DetectedWall: {
                        const p0 = this.structureManager.convertCMCoordinatesToPixelSpace({x: e.points[0], y: e.points[1]});
                        const p1 = this.structureManager.convertCMCoordinatesToPixelSpace({x: e.points[2], y: e.points[3]});

                        this.structureManager.addClientStructure(new DetectedWallClientStructure(
                            p0.x, p0.y,
                            p1.x, p1.y,
                            e.metaData?.roomId,
                            e.metaData?.wallType,
                            e.metaData?.normalX,
                            e.metaData?.normalY,
                            false
                        ));
                        break;
                    }
                    case RawMapEntityType.Door: {
                        const p0 = this.structureManager.convertCMCoordinatesToPixelSpace({x: e.points[0], y: e.points[1]});
                        const p1 = this.structureManager.convertCMCoordinatesToPixelSpace({x: e.points[2], y: e.points[3]});

                        this.structureManager.addClientStructure(new DetectedDoorClientStructure(
                            p0.x, p0.y,
                            p1.x, p1.y,
                            e.metaData?.doorId,
                            e.metaData?.neighborDoorId,
                            e.metaData?.doorType,
                            e.metaData?.doorStatus,
                            false
                        ));
                        break;
                    }
                }
            });
        }
    }

    private updateStainMarkerClientStructures(remove: boolean) : void {
        if (remove) {
            this.structureManager.getClientStructures().forEach(s => {
                if (s.type === StainMarkerClientStructure.TYPE) {
                    this.structureManager.removeClientStructure(s);
                }
            });
        } else {
            this.props.rawMap.entities.forEach(e => {
                if (e.metaData?.simulatedStainMarker === true && e.points.length >= 2) {
                    this.structureManager.addClientStructure(new StainMarkerClientStructure(
                        e.points[0] / this.props.rawMap.pixelSize,
                        e.points[1] / this.props.rawMap.pixelSize,
                        e.metaData?.markerTypeId ?? "139",
                        (e.metaData?.label ?? "Marker").replace(/^Simulation: /, ""),
                        false
                    ));
                }
            });
        }
    }

    private clearSegmentStructures() : void {
        this.structureManager.getMapStructures().forEach(s => {
            if (s.type === SegmentLabelMapStructure.TYPE) {
                const label = s as SegmentLabelMapStructure;

                label.selected = false;
            }
        });

        this.structureManager.getClientStructures().forEach(s => {
            if (s.type === CuttingLineClientStructure.TYPE) {
                this.structureManager.removeClientStructure(s);
            }
        });

        this.updateState();

        this.redrawLayers();
    }

    protected onMapUpdate() : void {
        if (this.pendingVirtualRestrictionsStructuresUpdate) {
            this.updateVirtualRestrictionClientStructures(true);
            this.updateVirtualRestrictionClientStructures(false);

            this.pendingVirtualRestrictionsStructuresUpdate = false;
        }

        if (this.pendingMapAnnotationsStructuresUpdate) {
            this.updateMapAnnotationsClientStructures(true);
            this.updateMapAnnotationsClientStructures(false);

            this.pendingMapAnnotationsStructuresUpdate = false;
        }

        if (this.pendingFurnitureStructuresUpdate) {
            this.updateFurnitureClientStructures(true);
            this.updateFurnitureClientStructures(false);

            this.pendingFurnitureStructuresUpdate = false;
        }

        if (this.pendingStainMarkerStructuresUpdate) {
            this.updateStainMarkerClientStructures(true);
            this.updateStainMarkerClientStructures(false);

            this.pendingStainMarkerStructuresUpdate = false;
        }

        if (this.pendingCarpetStructuresUpdate) {
            this.updateCarpetClientStructures(true);
            this.updateCarpetClientStructures(false);

            this.pendingCarpetStructuresUpdate = false;
        }

        if (this.pendingStructureEditStructuresUpdate) {
            this.updateStructureEditClientStructures(true);
            this.updateStructureEditClientStructures(false);

            this.pendingStructureEditStructuresUpdate = false;
        }
    }

    //eslint-disable-next-line @typescript-eslint/explicit-module-boundary-types
    protected onTap(evt: any): boolean | void {
        // Only allow map interaction while the robot is docked
        if (this.props.robotStatus.value === "docked") {
            if (super.onTap(evt)) {
                return true;
            }

            if (
                this.props.mode === "segments" &&
                this.state.cuttingLine === undefined
            ) {
                const {x, y} = this.relativeCoordinatesToCanvas(evt.x0, evt.y0);
                const tappedPointInMapSpace = this.ctxWrapper.mapPointToCurrentTransform(x, y);

                const intersectingSegmentId = this.mapLayerManager.getIntersectingSegment(tappedPointInMapSpace.x, tappedPointInMapSpace.y);

                if (intersectingSegmentId) {
                    const segmentLabels = this.structureManager.getMapStructures().filter(s => {
                        return s.type === SegmentLabelMapStructure.TYPE;
                    }) as Array<SegmentLabelMapStructure>;

                    const matchedSegmentLabel = segmentLabels.find(l => {
                        return l.id === intersectingSegmentId;
                    });

                    if (
                        this.state.selectedSegmentIds.length < 2 ||
                        this.state.selectedSegmentIds.includes(intersectingSegmentId)
                    ) {
                        if (matchedSegmentLabel) {
                            matchedSegmentLabel.onTap();

                            this.updateState();
                            this.redrawLayers();

                            return true;
                        }
                    }
                }
            }
        }
    }

    render(): React.ReactElement {
        return (
            <MapContainer style={{overflow: "hidden"}}>
                <canvas
                    ref={this.canvasRef}
                    style={{
                        width: "100%",
                        height: "100%",
                        imageRendering: "crisp-edges"
                    }}
                />

                <HelpAction
                    helpDialogOpen={this.state.helpDialogOpen}
                    setHelpDialogOpen={(open) => {
                        this.setState({helpDialogOpen: open});
                    }}
                />

                <ActionsContainer>
                    {
                        (
                            this.props.supportedCapabilities[Capability.MapSegmentEdit] ||
                            this.props.supportedCapabilities[Capability.MapSegmentRename]
                        ) &&
                        this.props.mode === "segments" &&

                        <SegmentActions
                            robotStatus={this.props.robotStatus}
                            selectedSegmentIds={this.state.selectedSegmentIds}
                            vendorMapId={this.props.rawMap.metaData?.vendorMapId}
                            segmentNames={this.state.segmentNames}
                            segmentMaterials={this.state.segmentMaterials}
                            segmentTypes={this.state.segmentTypes}
                            cuttingLine={this.state.cuttingLine}
                            convertPixelCoordinatesToCMSpace={(coordinates => {
                                return this.structureManager.convertPixelCoordinatesToCMSpace(coordinates);
                            })}
                            supportedCapabilities={{
                                [Capability.MapSegmentEdit]: this.props.supportedCapabilities[Capability.MapSegmentEdit],
                                [Capability.MapSegmentRename]: this.props.supportedCapabilities[Capability.MapSegmentRename],
                                [Capability.MapSegmentMaterialControl]: this.props.supportedCapabilities[Capability.MapSegmentMaterialControl]
                            }}
                            onAddCuttingLine={() => {
                                const currentCenter = this.getCurrentViewportCenterCoordinatesInPixelSpace();

                                const p0 = {
                                    x: currentCenter.x -15,
                                    y: currentCenter.y -15
                                };
                                const p1 = {
                                    x: currentCenter.x +15,
                                    y: currentCenter.y +15
                                };

                                this.structureManager.addClientStructure(new CuttingLineClientStructure(
                                    p0.x, p0.y,
                                    p1.x, p1.y,
                                    true
                                ));

                                this.updateState();

                                this.draw();
                            }}
                            onClear={() => {
                                this.clearSegmentStructures();
                            }}
                        />
                    }
                    {
                        (
                            this.props.supportedCapabilities[Capability.CombinedVirtualRestrictions]
                        ) &&
                        this.props.mode === "virtual_restrictions" &&

                        <VirtualRestrictionActions
                            robotStatus={this.props.robotStatus}
                            virtualWalls={this.state.virtualWalls}
                            noGoAreas={this.state.noGoAreas}
                            noMopAreas={this.state.noMopAreas}

                            convertPixelCoordinatesToCMSpace={(coordinates => {
                                return this.structureManager.convertPixelCoordinatesToCMSpace(coordinates);
                            })}

                            onAddVirtualWall={() => {
                                const currentCenter = this.getCurrentViewportCenterCoordinatesInPixelSpace();

                                const p0 = {
                                    x: currentCenter.x -15,
                                    y: currentCenter.y -15
                                };
                                const p1 = {
                                    x: currentCenter.x +15,
                                    y: currentCenter.y +15
                                };

                                this.structureManager.addClientStructure(new VirtualWallClientStructure(
                                    p0.x, p0.y,
                                    p1.x, p1.y,
                                    true
                                ));

                                this.updateState();

                                this.draw();
                            }}
                            onAddNoGoArea={() => {
                                const currentCenter = this.getCurrentViewportCenterCoordinatesInPixelSpace();

                                const p0 = {
                                    x: currentCenter.x -15,
                                    y: currentCenter.y -15
                                };
                                const p1 = {
                                    x: currentCenter.x +15,
                                    y: currentCenter.y -15
                                };
                                const p2 = {
                                    x: currentCenter.x +15,
                                    y: currentCenter.y +15
                                };
                                const p3 = {
                                    x: currentCenter.x -15,
                                    y: currentCenter.y +15
                                };


                                this.structureManager.addClientStructure(new NoGoAreaClientStructure(
                                    p0.x, p0.y,
                                    p1.x, p1.y,
                                    p2.x, p2.y,
                                    p3.x, p3.y,
                                    true
                                ));

                                this.updateState();

                                this.draw();
                            }}
                            onAddNoMopArea={() => {
                                const currentCenter = this.getCurrentViewportCenterCoordinatesInPixelSpace();

                                const p0 = {
                                    x: currentCenter.x -15,
                                    y: currentCenter.y -15
                                };
                                const p1 = {
                                    x: currentCenter.x +15,
                                    y: currentCenter.y -15
                                };
                                const p2 = {
                                    x: currentCenter.x +15,
                                    y: currentCenter.y +15
                                };
                                const p3 = {
                                    x: currentCenter.x -15,
                                    y: currentCenter.y +15
                                };

                                this.structureManager.addClientStructure(new NoMopAreaClientStructure(
                                    p0.x, p0.y,
                                    p1.x, p1.y,
                                    p2.x, p2.y,
                                    p3.x, p3.y,
                                    true
                                ));

                                this.updateState();

                                this.draw();
                            }}
                            onRefresh={() => {
                                this.updateVirtualRestrictionClientStructures(true);
                                this.updateVirtualRestrictionClientStructures(false);

                                this.updateState();
                                this.draw();
                            }}
                            onClear={() => {
                                this.updateVirtualRestrictionClientStructures(true);

                                this.updateState();
                                this.draw();
                            }}
                            onSave={() => {
                                this.pendingVirtualRestrictionsStructuresUpdate = true;

                                this.props.enqueueSnackbar("Saved successfully", {
                                    preventDuplicate: true,
                                    key: "virtual_restrictions_saved",
                                    variant: "info",
                                    autoHideDuration: 1000,
                                });
                            }}

                            /* Slopetudo addition: carpet editing inside this editor */
                            {...(
                                this.props.supportedCapabilities[Capability.MapCarpet] ? {
                                    carpetItems: this.state.carpetItems,
                                    onAddCarpet: (shape: "rectangle" | "ellipse") => {
                                        const currentCenter = this.getCurrentViewportCenterCoordinatesInPixelSpace();

                                        const halfWidth = 15;
                                        const halfHeight = 10;

                                        const p0 = {
                                            x: currentCenter.x - halfWidth,
                                            y: currentCenter.y - halfHeight
                                        };
                                        const p1 = {
                                            x: currentCenter.x + halfWidth,
                                            y: currentCenter.y - halfHeight
                                        };
                                        const p2 = {
                                            x: currentCenter.x + halfWidth,
                                            y: currentCenter.y + halfHeight
                                        };
                                        const p3 = {
                                            x: currentCenter.x - halfWidth,
                                            y: currentCenter.y + halfHeight
                                        };

                                        this.structureManager.addClientStructure(new CarpetClientStructure(
                                            p0.x, p0.y,
                                            p1.x, p1.y,
                                            p2.x, p2.y,
                                            p3.x, p3.y,
                                            shape === "ellipse",
                                            undefined,
                                            true
                                        ));

                                        this.updateState();

                                        this.draw();
                                    }
                                } : {}
                            )}
                        />
                    }
                    {
                        (
                            this.props.supportedCapabilities[Capability.MapAnnotations]
                        ) &&
                        this.props.mode === "annotations" &&

                        <MapAnnotationActions
                            robotStatus={this.props.robotStatus}
                            thresholds={this.state.thresholds}
                            unpassableThresholds={this.state.unpassableThresholds}
                            curtains={this.state.curtains}
                            ramps={this.state.ramps}

                            convertPixelCoordinatesToCMSpace={(coordinates => {
                                return this.structureManager.convertPixelCoordinatesToCMSpace(coordinates);
                            })}

                            onAddThreshold={() => {
                                const currentCenter = this.getCurrentViewportCenterCoordinatesInPixelSpace();

                                const p0 = {
                                    x: currentCenter.x -10,
                                    y: currentCenter.y -10
                                };
                                const p1 = {
                                    x: currentCenter.x +10,
                                    y: currentCenter.y +10
                                };

                                this.structureManager.addClientStructure(new ThresholdClientStructure(
                                    p0.x, p0.y,
                                    p1.x, p1.y,
                                    true
                                ));

                                this.updateState();

                                this.draw();
                            }}

                            onAddUnpassableThreshold={() => {
                                const currentCenter = this.getCurrentViewportCenterCoordinatesInPixelSpace();

                                const p0 = {
                                    x: currentCenter.x -10,
                                    y: currentCenter.y -10
                                };
                                const p1 = {
                                    x: currentCenter.x +10,
                                    y: currentCenter.y +10
                                };

                                this.structureManager.addClientStructure(new UnpassableThresholdClientStructure(
                                    p0.x, p0.y,
                                    p1.x, p1.y,
                                    true
                                ));

                                this.updateState();

                                this.draw();
                            }}

                            onAddCurtain={() => {
                                const currentCenter = this.getCurrentViewportCenterCoordinatesInPixelSpace();

                                const p0 = {
                                    x: currentCenter.x -10,
                                    y: currentCenter.y -10
                                };
                                const p1 = {
                                    x: currentCenter.x +10,
                                    y: currentCenter.y +10
                                };

                                this.structureManager.addClientStructure(new CurtainClientStructure(
                                    p0.x, p0.y,
                                    p1.x, p1.y,
                                    true
                                ));

                                this.updateState();

                                this.draw();
                            }}

                            onAddRamp={() => {
                                const currentCenter = this.getCurrentViewportCenterCoordinatesInPixelSpace();

                                const p0 = {
                                    x: currentCenter.x -5,
                                    y: currentCenter.y -5
                                };
                                const p1 = {
                                    x: currentCenter.x +5,
                                    y: currentCenter.y -5
                                };
                                const p2 = {
                                    x: currentCenter.x +5,
                                    y: currentCenter.y +5
                                };
                                const p3 = {
                                    x: currentCenter.x -5,
                                    y: currentCenter.y +5
                                };

                                this.structureManager.addClientStructure(new RampClientStructure(
                                    p0.x, p0.y,
                                    p1.x, p1.y,
                                    p2.x, p2.y,
                                    p3.x, p3.y,
                                    true
                                ));

                                this.updateState();

                                this.draw();
                            }}

                            onRefresh={() => {
                                this.updateMapAnnotationsClientStructures(true);
                                this.updateMapAnnotationsClientStructures(false);

                                this.updateState();
                                this.draw();
                            }}
                            onClear={() => {
                                this.updateMapAnnotationsClientStructures(true);

                                this.updateState();
                                this.draw();
                            }}
                            onSave={() => {
                                this.pendingMapAnnotationsStructuresUpdate = true;

                                this.props.enqueueSnackbar("Saved successfully", {
                                    preventDuplicate: true,
                                    key: "map_annotations_saved",
                                    variant: "info",
                                    autoHideDuration: 1000,
                                });
                            }}

                            /* Slopetudo addition: furniture editing inside this editor */
                            {...(
                                this.props.supportedCapabilities[Capability.MapFurniture] ? {
                                    furnitureItems: this.state.furnitureItems,
                                    onAddFurniture: (furnitureType: string) => {
                                        const currentCenter = this.getCurrentViewportCenterCoordinatesInPixelSpace();

                                        const p0 = {
                                            x: currentCenter.x -10,
                                            y: currentCenter.y -5
                                        };
                                        const p1 = {
                                            x: currentCenter.x +10,
                                            y: currentCenter.y -5
                                        };
                                        const p2 = {
                                            x: currentCenter.x +10,
                                            y: currentCenter.y +5
                                        };
                                        const p3 = {
                                            x: currentCenter.x -10,
                                            y: currentCenter.y +5
                                        };

                                        this.structureManager.addClientStructure(new FurnitureClientStructure(
                                            p0.x, p0.y,
                                            p1.x, p1.y,
                                            p2.x, p2.y,
                                            p3.x, p3.y,
                                            furnitureType,
                                            true
                                        ));

                                        this.updateState();

                                        this.draw();
                                    }
                                } : {}
                            )}
                        />
                    }
                    {
                        (
                            this.props.supportedCapabilities[Capability.MapStructureEdit]
                        ) &&
                        this.props.mode === "structure_edit" &&

                        <StructureEditActions
                            robotStatus={this.props.robotStatus}
                            detectedWalls={this.state.detectedWalls}
                            detectedDoors={this.state.detectedDoors}

                            convertPixelCoordinatesToCMSpace={coordinates => ({
                                x: Math.round(coordinates.x * this.props.rawMap.pixelSize),
                                y: Math.round(coordinates.y * this.props.rawMap.pixelSize)
                            })}

                            onAddWall={() => {
                                const currentCenter = this.getCurrentViewportCenterCoordinatesInPixelSpace();

                                const p0 = {
                                    x: currentCenter.x - 15,
                                    y: currentCenter.y - 15
                                };
                                const p1 = {
                                    x: currentCenter.x + 15,
                                    y: currentCenter.y + 15
                                };

                                this.structureManager.addClientStructure(new DetectedWallClientStructure(
                                    p0.x, p0.y,
                                    p1.x, p1.y,
                                    undefined,
                                    undefined,
                                    undefined,
                                    undefined,
                                    true
                                ));

                                this.updateState();
                                this.draw();
                            }}

                            onAddDoor={() => {
                                const currentCenter = this.getCurrentViewportCenterCoordinatesInPixelSpace();

                                const p0 = {
                                    x: currentCenter.x - 10,
                                    y: currentCenter.y - 10
                                };
                                const p1 = {
                                    x: currentCenter.x + 10,
                                    y: currentCenter.y + 10
                                };

                                this.structureManager.addClientStructure(new DetectedDoorClientStructure(
                                    p0.x, p0.y,
                                    p1.x, p1.y,
                                    undefined,
                                    undefined,
                                    undefined,
                                    undefined,
                                    true
                                ));

                                this.updateState();
                                this.draw();
                            }}

                            onStraighten={() => {
                                this.state.detectedWalls.forEach(wall => {
                                    if (!wall.active) {
                                        return;
                                    }

                                    const dx = Math.abs(wall.x1 - wall.x0);
                                    const dy = Math.abs(wall.y1 - wall.y0);

                                    if (dx >= dy) {
                                        // Closer to horizontal: align end point to start y
                                        wall.y1 = wall.y0;
                                    } else {
                                        // Closer to vertical: align end point to start x
                                        wall.x1 = wall.x0;
                                    }

                                    wall.postProcess();
                                });

                                this.updateState();
                                this.draw();
                            }}

                            onRefresh={() => {
                                this.updateStructureEditClientStructures(true);
                                this.updateStructureEditClientStructures(false);

                                this.updateState();
                                this.draw();
                            }}
                            onClear={() => {
                                this.updateStructureEditClientStructures(true);

                                this.updateState();
                                this.draw();
                            }}
                            onSave={() => {
                                this.pendingStructureEditStructuresUpdate = true;

                                this.props.enqueueSnackbar("Saved successfully", {
                                    preventDuplicate: true,
                                    key: "structure_edit_saved",
                                    variant: "info",
                                    autoHideDuration: 1000,
                                });
                            }}
                        />
                    }
                    {
                        (
                            this.props.supportedCapabilities[Capability.MapStainMarker]
                        ) &&
                        this.props.mode === "stain_markers" &&

                        <StainMarkerActions
                            robotStatus={this.props.robotStatus}
                            stainMarkerItems={this.state.stainMarkerItems}
                            vendorMapId={this.props.rawMap.metaData?.vendorMapId}

                            convertPixelCoordinatesToCMSpace={coordinates => ({
                                x: Math.round(coordinates.x * this.props.rawMap.pixelSize),
                                y: Math.round(coordinates.y * this.props.rawMap.pixelSize)
                            })}

                            onAddMarker={(markerType: string, markerLabel: string) => {
                                const currentCenter = this.getCurrentViewportCenterCoordinatesInPixelSpace();

                                this.structureManager.addClientStructure(new StainMarkerClientStructure(
                                    currentCenter.x,
                                    currentCenter.y,
                                    markerType,
                                    markerLabel,
                                    true
                                ));

                                this.updateState();

                                this.draw();
                            }}

                            onRefresh={() => {
                                this.updateStainMarkerClientStructures(true);
                                this.updateStainMarkerClientStructures(false);

                                this.updateState();
                                this.draw();
                            }}
                            onClear={() => {
                                this.updateStainMarkerClientStructures(true);

                                this.updateState();
                                this.draw();
                            }}
                            onSave={() => {
                                this.pendingStainMarkerStructuresUpdate = true;

                                this.props.enqueueSnackbar("Saved successfully", {
                                    preventDuplicate: true,
                                    key: "stain_markers_saved",
                                    variant: "info",
                                    autoHideDuration: 1000,
                                });
                            }}
                        />
                    }
                </ActionsContainer>

                <HelpDialog
                    dialogOpen={this.state.helpDialogOpen}
                    setDialogOpen={(open: boolean) => {
                        this.setState({helpDialogOpen: open});
                    }}
                    helpText={this.props.helpText}
                />
            </MapContainer>
        );
    }
}

export default EditMap;
