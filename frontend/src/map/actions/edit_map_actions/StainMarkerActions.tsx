import {
    Capability,
    StatusState,
    useMapStainMarkerMutation,
    useMapStainMarkerStateQuery,
    ValetudoStainMarker,
} from "../../../api";
import React from "react";
import {Box, Button, CircularProgress, Container, Grid2, Typography} from "@mui/material";
import {ActionButton} from "../../Styled";
import {PointCoordinates} from "../../utils/types";
import {Add as AddIcon, Clear as ClearIcon, Refresh as RefreshIcon, Save as SaveIcon,} from "@mui/icons-material";
import StainMarkerClientStructure from "../../structures/client_structures/StainMarkerClientStructure";

interface StainMarkerActionsProperties {
    robotStatus: StatusState,
    stainMarkerItems: Array<StainMarkerClientStructure>,
    vendorMapId?: string,

    convertPixelCoordinatesToCMSpace(coordinates: PointCoordinates): PointCoordinates

    onAddMarker(markerType: string, markerLabel: string): void,

    onSave(): void;
    onRefresh(): void;
    onClear(): void;
}

/**
 * Actions for the experimental stain marker simulation editor.
 *
 * Markers are a Valetudo-local simulation: they are stored in the Valetudo
 * configuration, displayed on the map as "SIM"-marked points and are NOT sent
 * to the robot. The per-type status from the backend is shown honestly
 * (no confirmed write path as of firmware 4.3.9_1782).
 *
 * @param {StainMarkerActionsProperties} props
 */
const StainMarkerActions = (
    props: StainMarkerActionsProperties
): React.ReactElement => {
    const {
        stainMarkerItems,
        convertPixelCoordinatesToCMSpace,
        onAddMarker,
        onSave,
        onRefresh,
        onClear
    } = props;

    const [selectedType, setSelectedType] = React.useState<string>("139");

    const {
        data: stainMarkerState,
        isPending: stainMarkerStatePending,
        isError: stainMarkerStateLoadError,
        refetch: refetchStainMarkerState,
    } = useMapStainMarkerStateQuery();

    const {
        mutate: saveStainMarkers,
        isPending: stainMarkersSaving
    } = useMapStainMarkerMutation({
        onSuccess: onSave,
    });

    const handleSaveClick = React.useCallback(() => {
        const markers: Array<ValetudoStainMarker> = [];

        stainMarkerItems.forEach((item) => {
            const p = convertPixelCoordinatesToCMSpace({x: item.x0, y: item.y0});

            markers.push({
                type: item.markerType,
                points: [p],
                metaData: {
                    vendorMapId: props.vendorMapId
                }
            });
        });

        saveStainMarkers(markers);
    }, [saveStainMarkers, stainMarkerItems, convertPixelCoordinatesToCMSpace, props.vendorMapId]);

    if (stainMarkerStateLoadError) {
        return (
            <Container>
                <Typography color="error">
                    Error loading {Capability.MapStainMarker} state
                </Typography>
                <Box m={1}/>
                <Button color="primary" variant="contained" onClick={() => {
                    return refetchStainMarkerState();
                }}>
                    <RefreshIcon style={{marginRight: "0.25rem", marginLeft: "-0.25rem"}}/>
                    Retry
                </Button>
            </Container>
        );
    }

    if (stainMarkerState === undefined && stainMarkerStatePending) {
        return (
            <Container>
                <CircularProgress/>
            </Container>
        );
    }

    if (stainMarkerState === undefined) {
        return (
            <Container>
                <Typography align="center">
                    No {Capability.MapStainMarker} state
                </Typography>
            </Container>
        );
    }

    const supportedTypes = stainMarkerState.supportedMarkerTypes ?? [];
    const selectedTypeInfo = supportedTypes.find(t => t.id === selectedType);

    return (
        <Grid2 container spacing={1} direction="row-reverse" flexWrap="wrap-reverse" alignItems="center">
            <Grid2 size={12}>
                <Typography variant="caption" color="textSecondary">
                    Simulation only: markers are stored locally in Valetudo and have no confirmed
                    effect on the robot. Detected markers remain visible and distinguishable.
                </Typography>
            </Grid2>
            {
                supportedTypes.length === 0 &&
                <Grid2>
                    <Typography variant="caption" color="warning">
                        No marker types loaded (count: {supportedTypes.length})
                    </Typography>
                </Grid2>
            }
            <Grid2>
                <ActionButton
                    disabled={stainMarkersSaving}
                    color="inherit"
                    size="medium"
                    variant="extended"
                    onClick={handleSaveClick}
                >
                    <SaveIcon style={{marginRight: "0.25rem", marginLeft: "-0.25rem"}}/>
                    Save
                    {stainMarkersSaving && (
                        <CircularProgress
                            color="inherit"
                            size={18}
                            style={{marginLeft: 10}}
                        />
                    )}
                </ActionButton>
            </Grid2>
            {
                supportedTypes.length > 0 &&
                <Grid2>
                    <Box display="flex" alignItems="center" gap={1}>
                        <select
                            value={selectedType}
                            onChange={(e) => setSelectedType(e.target.value)}
                            style={{
                                minWidth: 220,
                                padding: "8px 12px",
                                borderRadius: "4px",
                                border: "1px solid rgba(255,255,255,0.3)",
                                backgroundColor: "rgba(255,255,255,0.1)",
                                color: "inherit",
                                fontSize: "0.875rem",
                                cursor: "pointer",
                                pointerEvents: "auto"
                            }}
                        >
                            {supportedTypes.map((type) => (
                                <option key={type.id} value={type.id} style={{backgroundColor: "#1a1a1a", color: "#fff"}}>
                                    {type.label} ({type.id}) – {type.writePathConfirmed ? "write path confirmed" : "simulation only"}
                                </option>
                            ))}
                        </select>
                        <ActionButton
                            color="inherit"
                            size="medium"
                            variant="extended"
                            disabled={stainMarkersSaving}
                            onClick={() => onAddMarker(selectedType, selectedTypeInfo?.label ?? selectedType)}
                        >
                            <AddIcon style={{marginRight: "0.25rem", marginLeft: "-0.25rem"}}/>
                            Add ({stainMarkerItems.length})
                        </ActionButton>
                    </Box>
                </Grid2>
            }
            <Grid2>
                <ActionButton
                    color="inherit"
                    size="medium"
                    disabled={stainMarkerItems.length === 0}
                    variant="extended"
                    onClick={onClear}
                >
                    <ClearIcon style={{marginRight: "0.25rem", marginLeft: "-0.25rem"}}/>
                    Clear
                </ActionButton>
            </Grid2>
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
        </Grid2>
    );
};

export default StainMarkerActions;
