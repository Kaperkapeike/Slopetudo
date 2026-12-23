import {
    Capability,
    StatusState,
    useMapAnnotationsMutation,
    useMapAnnotationsPropertiesQuery,
    useMapFurnitureMutation,
    useMapFurniturePropertiesQuery,
    ValetudoMapAnnotation,
    ValetudoMapAnnotationType,
    ValetudoMapFurnitureType,
} from "../../../api";
import React from "react";
import {Box, Button, CircularProgress, Container, Grid2, Typography} from "@mui/material";
import {
    AcUnit as AcUnitIcon,
    Bed as BedIcon,
    Blinds as BlindsIcon,
    Chair as ChairIcon,
    ChairAlt as ChairAltIcon,
    Dining as DiningIcon,
    DoorFront as DoorFrontIcon,
    Inventory2 as Inventory2Icon,
    Kitchen as KitchenIcon,
    LocalLaundryService as LaundryIcon,
    PropaneTank as PropaneTankIcon,
    Shower as ShowerIcon,
    TableRestaurant as TableRestaurantIcon,
    Tv as TvIcon,
    Wc as WcIcon,
    Weekend as WeekendIcon
} from "@mui/icons-material";
import {ActionButton} from "../../Styled";
import {PointCoordinates} from "../../utils/types";
import {Add as AddIcon, Clear as ClearIcon, Refresh as RefreshIcon, Save as SaveIcon,} from "@mui/icons-material";
import {AddCurtainIcon, AddRampIcon, AddThresholdIcon, AddUnpassableThresholdIcon} from "../../../components/CustomIcons";
import MapActionsCombinedActionsMenuPopoverButton from "../../MapActionsCombinedActionsMenuPopoverButton";
import ThresholdClientStructure from "../../structures/client_structures/ThresholdClientStructure";
import UnpassableThresholdClientStructure from "../../structures/client_structures/UnpassableThresholdClientStructure";
import CurtainClientStructure from "../../structures/client_structures/CurtainClientStructure";
import RampClientStructure from "../../structures/client_structures/RampClientStructure";
import FurnitureClientStructure from "../../structures/client_structures/FurnitureClientStructure";
import {furnitureClientStructuresToValetudo} from "../../utils/structureConversions";

interface MapAnnotationActionsProperties {
    robotStatus: StatusState,
    thresholds: Array<ThresholdClientStructure>,
    unpassableThresholds: Array<UnpassableThresholdClientStructure>,
    curtains: Array<CurtainClientStructure>,
    ramps: Array<RampClientStructure>,

    convertPixelCoordinatesToCMSpace(coordinates: PointCoordinates) : PointCoordinates

    onAddThreshold(): void,
    onAddUnpassableThreshold(): void,
    onAddCurtain(): void,
    onAddRamp(): void,

    onSave(): void;
    onRefresh(): void;
    onClear(): void;

    // Slopetudo addition: furniture editing is integrated into
    // this editor. The furniture properties are only provided when the robot
    // supports the MapFurniture capability; everything below stays invisible
    // otherwise.
    furnitureItems?: Array<FurnitureClientStructure>,
    onAddFurniture?: (furnitureType: string) => void,
}

// Slopetudo addition: one pictogram per furniture type; unknown
// types fall back to a generic furniture icon
const FURNITURE_TYPE_ICONS: Record<string, React.ComponentType<any>> = {
    [ValetudoMapFurnitureType.BedsideTable]: BedIcon,
    [ValetudoMapFurnitureType.WallAirConditioner]: AcUnitIcon,
    [ValetudoMapFurnitureType.Chair]: ChairIcon,
    [ValetudoMapFurnitureType.Sofa]: WeekendIcon,
    [ValetudoMapFurnitureType.EndTable]: TableRestaurantIcon,
    [ValetudoMapFurnitureType.TvMonitor]: TvIcon,
    [ValetudoMapFurnitureType.TvCabinet]: TvIcon,
    [ValetudoMapFurnitureType.DiningTable]: DiningIcon,
    [ValetudoMapFurnitureType.RangeHood]: KitchenIcon,
    [ValetudoMapFurnitureType.Cupboard]: Inventory2Icon,
    [ValetudoMapFurnitureType.GasWaterHeater]: PropaneTankIcon,
    [ValetudoMapFurnitureType.Toilet]: WcIcon,
    [ValetudoMapFurnitureType.ShowerHead]: ShowerIcon,
    [ValetudoMapFurnitureType.ElectricWaterHeater]: PropaneTankIcon,
    [ValetudoMapFurnitureType.Refrigerator]: KitchenIcon,
    [ValetudoMapFurnitureType.WasherDryer]: LaundryIcon,
    [ValetudoMapFurnitureType.Door]: DoorFrontIcon,
    [ValetudoMapFurnitureType.BlackDeskLeg]: ChairAltIcon,
    [ValetudoMapFurnitureType.FurnitureLeg]: ChairAltIcon,
    [ValetudoMapFurnitureType.FurnitureLegBlack]: ChairAltIcon,
    [ValetudoMapFurnitureType.FurnitureLegBar]: BlindsIcon,
};

const furnitureTypeIcon = (type: string): React.ComponentType<any> => {
    return FURNITURE_TYPE_ICONS[type] ?? WeekendIcon;
};

const MapAnnotationActions = (
    props: MapAnnotationActionsProperties
): React.ReactElement => {
    const {
        thresholds,
        unpassableThresholds,
        curtains,
        ramps,

        convertPixelCoordinatesToCMSpace,


        onAddThreshold,
        onAddUnpassableThreshold,
        onAddCurtain,
        onAddRamp,

        onSave,
        onRefresh,
        onClear
    } = props;


    const {
        data: mapAnnotationsProperties,
        isPending: mapAnnotationsPropertiesPending,
        isError: mapAnnotationsPropertiesLoadError,
        refetch: refetchMapAnnotationsProperties,
    } = useMapAnnotationsPropertiesQuery();

    const {
        mutate: saveAnnotations,
        isPending: annotationsSaving
    } = useMapAnnotationsMutation({
        onSuccess: onSave,
    });

    // Slopetudo addition: furniture is saved together with the
    // annotations. The mutation is registered unconditionally, but only used
    // when furniture editing is active (furnitureItems provided).
    const {
        mutate: saveFurniture,
        isPending: furnitureSaving
    } = useMapFurnitureMutation({
        onSuccess: onSave,
    });

    const {
        data: mapFurnitureProperties
    } = useMapFurniturePropertiesQuery(props.furnitureItems !== undefined);

    const canEdit = props.robotStatus.value === "docked";
    const saving = annotationsSaving || furnitureSaving;

    // Slopetudo addition: furniture gets its own button whose menu
    // offers all supported furniture types; picking one places it directly
    const furnitureActive = props.furnitureItems !== undefined && props.onAddFurniture !== undefined;

    const handleSaveClick = React.useCallback(() => {
        if (!canEdit) {
            return;
        }
        const mapAnnotations : Array<ValetudoMapAnnotation> = [];

        thresholds.forEach((t) => {
            const pA = convertPixelCoordinatesToCMSpace({
                x: t.x0,
                y: t.y0
            });
            const pC = convertPixelCoordinatesToCMSpace({
                x: t.x1,
                y: t.y1
            });

            mapAnnotations.push({
                type: ValetudoMapAnnotationType.Threshold,
                points: [ pA, pC ]
            });
        });

        unpassableThresholds.forEach((t) => {
            const pA = convertPixelCoordinatesToCMSpace({
                x: t.x0,
                y: t.y0
            });
            const pC = convertPixelCoordinatesToCMSpace({
                x: t.x1,
                y: t.y1
            });

            mapAnnotations.push({
                type: ValetudoMapAnnotationType.UnpassableThreshold,
                points: [ pA, pC ],
                metaData: t.metaData !== undefined ? {...t.metaData} : undefined
            });
        });

        curtains.forEach((t) => {
            const pA = convertPixelCoordinatesToCMSpace({
                x: t.x0,
                y: t.y0
            });
            const pC = convertPixelCoordinatesToCMSpace({
                x: t.x1,
                y: t.y1
            });

            mapAnnotations.push({
                type: ValetudoMapAnnotationType.Curtain,
                points: [ pA, pC ]
            });
        });

        ramps.forEach((t) => {
            mapAnnotations.push({
                type: ValetudoMapAnnotationType.Ramp,
                points: [
                    convertPixelCoordinatesToCMSpace({
                        x: t.x0,
                        y: t.y0
                    }),
                    convertPixelCoordinatesToCMSpace({
                        x: t.x1,
                        y: t.y1
                    }),
                    convertPixelCoordinatesToCMSpace({
                        x: t.x2,
                        y: t.y2
                    }),
                    convertPixelCoordinatesToCMSpace({
                        x: t.x3,
                        y: t.y3
                    })
                ]
            });
        });

        saveAnnotations(mapAnnotations);

        // Slopetudo addition: full-replace semantics, ALWAYS send,
        // even an empty array — deleting the last furniture item must persist.
        if (props.furnitureItems !== undefined && props.onAddFurniture !== undefined) {
            saveFurniture(furnitureClientStructuresToValetudo(props.furnitureItems, convertPixelCoordinatesToCMSpace));
        }
    }, [canEdit, saveAnnotations, thresholds, unpassableThresholds, curtains, ramps, convertPixelCoordinatesToCMSpace, saveFurniture, props.furnitureItems, props.onAddFurniture]);

    if (mapAnnotationsPropertiesLoadError) {
        return (
            <Container>
                <Typography color="error">
                    Error loading {Capability.MapAnnotations} properties
                </Typography>
                <Box m={1}/>
                <Button color="primary" variant="contained" onClick={() => {
                    return refetchMapAnnotationsProperties();
                }}>
                    <RefreshIcon style={{marginRight: "0.25rem", marginLeft: "-0.25rem"}}/>
                    Retry
                </Button>
            </Container>
        );
    }

    if (mapAnnotationsProperties === undefined && mapAnnotationsPropertiesPending) {
        return (
            <Container>
                <CircularProgress/>
            </Container>
        );
    }

    if (mapAnnotationsProperties === undefined) {
        return (
            <Container>
                <Typography align="center">
                    No {Capability.MapAnnotations} properties
                </Typography>
            </Container>
        );
    }


    return (
        <Grid2 container spacing={1} direction="row-reverse" flexWrap="wrap-reverse">
            {
                canEdit &&
                <Grid2>
                    <ActionButton
                        disabled={saving}
                        color="inherit"
                        size="medium"
                        variant="extended"
                        onClick={handleSaveClick}
                    >
                        <SaveIcon style={{marginRight: "0.25rem", marginLeft: "-0.25rem"}}/>
                        Save
                        {saving && (
                            <CircularProgress
                                color="inherit"
                                size={18}
                                style={{marginLeft: 10}}
                            />
                        )}
                    </ActionButton>
                </Grid2>
            }
            {
                /* Slopetudo addition: furniture gets its own button;
                   the menu lists all supported furniture types, picking one
                   places the furniture directly at the viewport center */
                canEdit && furnitureActive &&
                <MapActionsCombinedActionsMenuPopoverButton
                    icon={<WeekendIcon/>}
                    label={"Furniture (" + props.furnitureItems!.length + ")"}
                    disabled={saving}
                >
                    {(close) => (
                        <>
                            {
                                (mapFurnitureProperties?.supportedFurnitureTypes ?? []).map((type) => {
                                    const TypeIcon = furnitureTypeIcon(type);

                                    return (
                                        <ActionButton
                                            key={"furniture_" + type}
                                            color="inherit"
                                            size="medium"
                                            variant="extended"
                                            onClick={() => {
                                                props.onAddFurniture!(type);
                                                close();
                                            }}
                                        >
                                            <TypeIcon style={{marginRight: "0.25rem", marginLeft: "-0.25rem"}}/>
                                            {type[0].toUpperCase() + type.slice(1).replace(/_/g, " ")}
                                        </ActionButton>
                                    );
                                })
                            }
                        </>
                    )}
                </MapActionsCombinedActionsMenuPopoverButton>
            }
            {
                canEdit &&

                <MapActionsCombinedActionsMenuPopoverButton
                    icon={<AddIcon/>}
                    label="Add"
                    disabled={saving}
                >
                    {(close) => (
                        <>
                            {
                                mapAnnotationsProperties.supportedAnnotationTypes.includes(ValetudoMapAnnotationType.Threshold) &&
                                <ActionButton
                                    color="inherit"
                                    size="medium"
                                    variant="extended"
                                    onClick={() => {
                                        onAddThreshold();
                                        close();
                                    }}
                                >
                                    <AddThresholdIcon style={{marginRight: "0.25rem", marginLeft: "-0.25rem"}}/>
                                    Threshold ({thresholds.length})
                                </ActionButton>
                            }
                            {
                                mapAnnotationsProperties.supportedAnnotationTypes.includes(ValetudoMapAnnotationType.UnpassableThreshold) &&
                                <ActionButton
                                    color="inherit"
                                    size="medium"
                                    variant="extended"
                                    onClick={() => {
                                        onAddUnpassableThreshold();
                                        close();
                                    }}
                                >
                                    <AddUnpassableThresholdIcon style={{marginRight: "0.25rem", marginLeft: "-0.25rem"}}/>
                                    Unpassable threshold ({unpassableThresholds.length})
                                </ActionButton>
                            }
                            {
                                mapAnnotationsProperties.supportedAnnotationTypes.includes(ValetudoMapAnnotationType.Curtain) &&
                                <ActionButton
                                    color="inherit"
                                    size="medium"
                                    variant="extended"
                                    onClick={() => {
                                        onAddCurtain();
                                        close();
                                    }}
                                >
                                    <AddCurtainIcon style={{marginRight: "0.25rem", marginLeft: "-0.25rem"}}/>
                                    Curtain ({curtains.length})
                                </ActionButton>
                            }
                            {
                                mapAnnotationsProperties.supportedAnnotationTypes.includes(ValetudoMapAnnotationType.Ramp) &&
                                <ActionButton
                                    color="inherit"
                                    size="medium"
                                    variant="extended"
                                    onClick={() => {
                                        onAddRamp();
                                        close();
                                    }}
                                >
                                    <AddRampIcon style={{marginRight: "0.25rem", marginLeft: "-0.25rem"}}/>
                                    Ramp ({ramps.length})
                                </ActionButton>
                            }
                        </>
                    )}
                </MapActionsCombinedActionsMenuPopoverButton>
            }
            {
                canEdit &&
                <Grid2>
                    <ActionButton
                        color="inherit"
                        size="medium"
                        disabled={
                            thresholds.length === 0 &&
                            unpassableThresholds.length === 0 &&
                            curtains.length === 0 &&
                            ramps.length === 0 &&
                            (props.furnitureItems === undefined || props.furnitureItems.length === 0)
                        }
                        variant="extended"
                        onClick={onClear}
                    >
                        <ClearIcon style={{marginRight: "0.25rem", marginLeft: "-0.25rem"}}/>
                        Clear
                    </ActionButton>
                </Grid2>
            }
            {
                canEdit &&
                <Grid2>
                    <ActionButton
                        color="inherit"
                        size="medium"
                        variant="extended"
                        onClick={onRefresh}
                    >
                        <RefreshIcon style={{marginRight: "0.25rem", marginLeft: "-0.25rem"}}/>
                        Refresh
                    </ActionButton>
                </Grid2>
            }
            {
                !canEdit &&
                <Grid2>
                    <Typography variant="caption" color="textSecondary">
                        Editing map annotations requires the robot to be docked
                    </Typography>
                </Grid2>
            }
        </Grid2>
    );
};

export default MapAnnotationActions;
