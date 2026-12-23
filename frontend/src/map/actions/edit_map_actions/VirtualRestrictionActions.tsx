import {
    Capability,
    StatusState,
    useCombinedVirtualRestrictionsMutation,
    useCombinedVirtualRestrictionsPropertiesQuery,
    useMapCarpetMutation,
    useMapCarpetPropertiesQuery,
    ValetudoRestrictedZone,
    ValetudoRestrictedZoneType
} from "../../../api";
import React from "react";
import {Box, Button, CircularProgress, Container, Grid2, Typography} from "@mui/material";
import {ActionButton} from "../../Styled";
import MapActionsCombinedActionsMenuPopoverButton from "../../MapActionsCombinedActionsMenuPopoverButton";
import VirtualWallClientStructure from "../../structures/client_structures/VirtualWallClientStructure";
import NoGoAreaClientStructure from "../../structures/client_structures/NoGoAreaClientStructure";
import NoMopAreaClientStructure from "../../structures/client_structures/NoMopAreaClientStructure";
import RestrictedZoneClientStructure from "../../structures/client_structures/RestrictedZoneClientStructure";
import CarpetClientStructure from "../../structures/client_structures/CarpetClientStructure";
import {carpetClientStructuresToValetudo} from "../../utils/structureConversions";
import {PointCoordinates} from "../../utils/types";
import {
    Save as SaveIcon,
    Refresh as RefreshIcon, Clear as ClearIcon,
    Add as AddIcon,
} from "@mui/icons-material";
import {
    AddNoGoAreaIcon,
    AddNoMopAreaIcon,
    AddVirtualWallIcon
} from "../../../components/CustomIcons";

interface VirtualRestrictionActionsProperties {
    robotStatus: StatusState,
    virtualWalls: Array<VirtualWallClientStructure>,
    noGoAreas: Array<NoGoAreaClientStructure>,
    noMopAreas: Array<NoMopAreaClientStructure>,

    convertPixelCoordinatesToCMSpace(coordinates: PointCoordinates) : PointCoordinates

    onAddVirtualWall(): void,
    onAddNoGoArea(): void,
    onAddNoMopArea(): void,

    onSave(): void;
    onRefresh(): void;
    onClear(): void;

    // Slopetudo addition: carpet editing is integrated into this
    // editor. The carpet properties are only provided when the robot supports
    // the MapCarpet capability; everything below stays invisible otherwise.
    carpetItems?: Array<CarpetClientStructure>,
    onAddCarpet?: (shape: "rectangle" | "ellipse") => void,
}

const VirtualRestrictionActions = (
    props: VirtualRestrictionActionsProperties
): React.ReactElement => {
    const {
        virtualWalls,
        noGoAreas,
        noMopAreas,

        convertPixelCoordinatesToCMSpace,


        onAddVirtualWall,
        onAddNoGoArea,
        onAddNoMopArea,

        onSave,
        onRefresh,
        onClear
    } = props;


    const {
        data: combinedVirtualRestrictionsProperties,
        isPending: combinedVirtualRestrictionsPropertiesPending,
        isError: combinedVirtualRestrictionsPropertiesLoadError,
        refetch: refetchCombinedVirtualRestrictionsProperties,
    } = useCombinedVirtualRestrictionsPropertiesQuery();

    const {
        mutate: saveRestrictions,
        isPending: restrictionsSaving
    } = useCombinedVirtualRestrictionsMutation({
        onSuccess: onSave,
    });

    // Slopetudo addition: carpets are saved together with the
    // restrictions. The mutation is registered unconditionally, but only
    // used when carpet editing is active (carpetItems provided).
    const {
        mutate: saveCarpets,
        isPending: carpetsSaving
    } = useMapCarpetMutation({
        onSuccess: onSave,
    });

    const {
        data: mapCarpetProperties
    } = useMapCarpetPropertiesQuery(props.carpetItems !== undefined);

    const canEdit = props.robotStatus.value === "docked";
    const saving = restrictionsSaving || carpetsSaving;

    const handleSaveClick = React.useCallback(() => {
        if (!canEdit) {
            return;
        }
        const restrictedZones : Array<ValetudoRestrictedZone> = [];

        [...noGoAreas, ...noMopAreas].forEach((rZ : RestrictedZoneClientStructure) => {
            let type : ValetudoRestrictedZoneType = ValetudoRestrictedZoneType.Regular;

            if (rZ.type === NoMopAreaClientStructure.TYPE) {
                type = ValetudoRestrictedZoneType.Mop;
            }

            restrictedZones.push({
                type: type,
                points: {
                    pA: convertPixelCoordinatesToCMSpace({
                        x: rZ.x0,
                        y: rZ.y0
                    }),
                    pB: convertPixelCoordinatesToCMSpace({
                        x: rZ.x1,
                        y: rZ.y1
                    }),
                    pC: convertPixelCoordinatesToCMSpace({
                        x: rZ.x2,
                        y: rZ.y2
                    }),
                    pD: convertPixelCoordinatesToCMSpace({
                        x: rZ.x3,
                        y: rZ.y3
                    })
                }
            });
        });

        saveRestrictions({
            virtualWalls: virtualWalls.map(vW => {
                return {
                    points: {
                        pA: convertPixelCoordinatesToCMSpace({
                            x: vW.x0,
                            y: vW.y0
                        }),
                        pB: convertPixelCoordinatesToCMSpace({
                            x: vW.x1,
                            y: vW.y1
                        })
                    }
                };
            }),
            restrictedZones: restrictedZones
        });

        // Slopetudo addition: full-replace semantics, ALWAYS send,
        // even an empty array — deleting the last carpet must persist.
        if (props.carpetItems !== undefined && props.onAddCarpet !== undefined) {
            saveCarpets(carpetClientStructuresToValetudo(props.carpetItems, convertPixelCoordinatesToCMSpace));
        }
    }, [canEdit, saveRestrictions, virtualWalls, noGoAreas, noMopAreas, convertPixelCoordinatesToCMSpace, saveCarpets, props.carpetItems, props.onAddCarpet]);

    if (combinedVirtualRestrictionsPropertiesLoadError) {
        return (
            <Container>
                <Typography color="error">
                    Error loading {Capability.CombinedVirtualRestrictions} properties
                </Typography>
                <Box m={1}/>
                <Button color="primary" variant="contained" onClick={() => {
                    return refetchCombinedVirtualRestrictionsProperties();
                }}>
                    <RefreshIcon style={{marginRight: "0.25rem", marginLeft: "-0.25rem"}}/>
                    Retry
                </Button>
            </Container>
        );
    }

    if (combinedVirtualRestrictionsProperties === undefined && combinedVirtualRestrictionsPropertiesPending) {
        return (
            <Container>
                <CircularProgress/>
            </Container>
        );
    }

    if (combinedVirtualRestrictionsProperties === undefined) {
        return (
            <Container>
                <Typography align="center">
                    No {Capability.CombinedVirtualRestrictions} properties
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
                canEdit &&

                <MapActionsCombinedActionsMenuPopoverButton
                    icon={<AddIcon/>}
                    label="Add"
                    disabled={saving}
                >
                    {(close) => (
                        <>
                            <ActionButton
                                color="inherit"
                                size="medium"
                                variant="extended"
                                onClick={() => {
                                    onAddVirtualWall();
                                    close();
                                }}
                            >
                                <AddVirtualWallIcon style={{marginRight: "0.25rem", marginLeft: "-0.25rem"}}/>
                                Wall ({virtualWalls.length})
                            </ActionButton>
                            {
                                combinedVirtualRestrictionsProperties!.supportedRestrictedZoneTypes.includes(ValetudoRestrictedZoneType.Regular) &&
                                <ActionButton
                                    color="inherit"
                                    size="medium"
                                    variant="extended"
                                    onClick={() => {
                                        onAddNoGoArea();
                                        close();
                                    }}
                                >
                                    <AddNoGoAreaIcon style={{marginRight: "0.25rem", marginLeft: "-0.25rem"}}/>
                                    No-Go ({noGoAreas.length})
                                </ActionButton>
                            }
                            {
                                combinedVirtualRestrictionsProperties!.supportedRestrictedZoneTypes.includes(ValetudoRestrictedZoneType.Mop) &&
                                <ActionButton
                                    color="inherit"
                                    size="medium"
                                    variant="extended"
                                    onClick={() => {
                                        onAddNoMopArea();
                                        close();
                                    }}
                                >
                                    <AddNoMopAreaIcon style={{marginRight: "0.25rem", marginLeft: "-0.25rem"}}/>
                                    No-Mop ({noMopAreas.length})
                                </ActionButton>
                            }
                            {
                                /* Slopetudo addition: carpets inside this editor */
                                props.carpetItems !== undefined && props.onAddCarpet !== undefined &&
                                (mapCarpetProperties?.supportedShapes ?? []).includes("rectangle") &&
                                <ActionButton
                                    color="inherit"
                                    size="medium"
                                    variant="extended"
                                    onClick={() => {
                                        props.onAddCarpet!("rectangle");
                                        close();
                                    }}
                                >
                                    <AddIcon style={{marginRight: "0.25rem", marginLeft: "-0.25rem"}}/>
                                    Carpet ({props.carpetItems.length})
                                </ActionButton>
                            }
                            {
                                props.carpetItems !== undefined && props.onAddCarpet !== undefined &&
                                (mapCarpetProperties?.supportedShapes ?? []).includes("ellipse") &&
                                <ActionButton
                                    color="inherit"
                                    size="medium"
                                    variant="extended"
                                    onClick={() => {
                                        props.onAddCarpet!("ellipse");
                                        close();
                                    }}
                                >
                                    <AddIcon style={{marginRight: "0.25rem", marginLeft: "-0.25rem"}}/>
                                    Round Carpet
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
                            noGoAreas.length === 0 &&
                            noMopAreas.length === 0 &&
                            virtualWalls.length === 0 &&
                            (props.carpetItems === undefined || props.carpetItems.length === 0)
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
                        Editing virtual restrictions requires the robot to be docked
                    </Typography>
                </Grid2>
            }
        </Grid2>
    );
};

export default VirtualRestrictionActions;
