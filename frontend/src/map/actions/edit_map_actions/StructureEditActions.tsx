import {
    Capability,
    StatusState,
    useMapStructureEditPropertiesQuery,
    useMapStructureEditWallsMutation,
    useMapStructureEditDoorsMutation,
    DetectedWall,
    DetectedDoor,
} from "../../../api";
import React from "react";
import {Box, Button, CircularProgress, Container, Grid2, Typography} from "@mui/material";
import {ActionButton} from "../../Styled";
import {PointCoordinates} from "../../utils/types";
import {
    Add as AddIcon,
    Clear as ClearIcon,
    Refresh as RefreshIcon,
    Save as SaveIcon,
    Straighten as StraightenIcon,
} from "@mui/icons-material";
import DetectedWallClientStructure from "../../structures/client_structures/DetectedWallClientStructure";
import DetectedDoorClientStructure from "../../structures/client_structures/DetectedDoorClientStructure";

interface StructureEditActionsProperties {
    robotStatus: StatusState,
    detectedWalls: Array<DetectedWallClientStructure>,
    detectedDoors: Array<DetectedDoorClientStructure>,

    convertPixelCoordinatesToCMSpace(coordinates: PointCoordinates): PointCoordinates

    onAddWall(): void,
    onAddDoor(): void,
    onStraighten(): void,

    onSave(): void;
    onRefresh(): void;
    onClear(): void;
}

const StructureEditActions = (
    props: StructureEditActionsProperties
): React.ReactElement => {
    const {
        detectedWalls,
        detectedDoors,
        convertPixelCoordinatesToCMSpace,
        onAddWall,
        onAddDoor,
        onStraighten,
        onSave,
        onRefresh,
        onClear
    } = props;

    const {
        data: mapStructureEditProperties,
        isPending: mapStructureEditPropertiesPending,
        isError: mapStructureEditPropertiesLoadError,
        refetch: refetchMapStructureEditProperties,
    } = useMapStructureEditPropertiesQuery();

    const {
        mutate: saveWalls,
        isPending: wallsSaving
    } = useMapStructureEditWallsMutation({
        onSuccess: onSave,
    });

    const {
        mutate: saveDoors,
        isPending: doorsSaving
    } = useMapStructureEditDoorsMutation({
        onSuccess: onSave,
    });

    const canEdit = props.robotStatus.value === "docked";
    const saving = wallsSaving || doorsSaving;

    const handleSaveClick = React.useCallback(() => {
        if (!canEdit) {
            return;
        }

        const walls: Array<DetectedWall> = [];
        detectedWalls.forEach((wall) => {
            const p0 = convertPixelCoordinatesToCMSpace({x: wall.x0, y: wall.y0});
            const p1 = convertPixelCoordinatesToCMSpace({x: wall.x1, y: wall.y1});

            walls.push({
                points: [p0.x, p0.y, p1.x, p1.y],
                metaData: {
                    roomId: wall.roomId,
                    wallType: wall.wallType,
                    normalX: wall.normalX,
                    normalY: wall.normalY,
                }
            });
        });

        const doors: Array<DetectedDoor> = [];
        detectedDoors.forEach((door) => {
            const p0 = convertPixelCoordinatesToCMSpace({x: door.x0, y: door.y0});
            const p1 = convertPixelCoordinatesToCMSpace({x: door.x1, y: door.y1});

            doors.push({
                points: [p0.x, p0.y, p1.x, p1.y],
                metaData: {
                    doorId: door.doorId,
                    neighborDoorId: door.neighborDoorId,
                    doorType: door.doorType,
                    doorStatus: door.doorStatus,
                }
            });
        });

        // Full-replace semantics: ALWAYS send, even empty arrays.
        // Deleting the last wall/door must persist as "none left".
        saveWalls(walls);
        saveDoors(doors);
    }, [canEdit, saveWalls, saveDoors, detectedWalls, detectedDoors, convertPixelCoordinatesToCMSpace]);

    if (mapStructureEditPropertiesLoadError) {
        return (
            <Container>
                <Typography color="error">
                    Error loading {Capability.MapStructureEdit} properties
                </Typography>
                <Box m={1}/>
                <Button color="primary" variant="contained" onClick={() => {
                    return refetchMapStructureEditProperties();
                }}>
                    <RefreshIcon style={{marginRight: "0.25rem", marginLeft: "-0.25rem"}}/>
                    Retry
                </Button>
            </Container>
        );
    }

    if (mapStructureEditProperties === undefined && mapStructureEditPropertiesPending) {
        return (
            <Container>
                <CircularProgress/>
            </Container>
        );
    }

    if (mapStructureEditProperties === undefined) {
        return (
            <Container>
                <Typography align="center">
                    No {Capability.MapStructureEdit} properties
                </Typography>
            </Container>
        );
    }

    return (
        <Grid2 container spacing={1} direction="row-reverse" flexWrap="wrap-reverse" alignItems="center">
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
                <Grid2>
                    <ActionButton
                        color="inherit"
                        size="medium"
                        variant="extended"
                        disabled={saving}
                        onClick={onAddWall}
                    >
                        <AddIcon style={{marginRight: "0.25rem", marginLeft: "-0.25rem"}}/>
                        Wall ({detectedWalls.length})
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
                        disabled={saving}
                        onClick={onAddDoor}
                    >
                        <AddIcon style={{marginRight: "0.25rem", marginLeft: "-0.25rem"}}/>
                        Door ({detectedDoors.length})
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
                        disabled={saving || !detectedWalls.some(w => w.active)}
                        onClick={onStraighten}
                    >
                        <StraightenIcon style={{marginRight: "0.25rem", marginLeft: "-0.25rem"}}/>
                        Begradigen
                    </ActionButton>
                </Grid2>
            }
            {
                canEdit &&
                <Grid2>
                    <ActionButton
                        color="inherit"
                        size="medium"
                        disabled={saving || (detectedWalls.length === 0 && detectedDoors.length === 0)}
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
                        disabled={saving}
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
                        Editing detected structures requires the robot to be docked
                    </Typography>
                </Grid2>
            }
        </Grid2>
    );
};

export default StructureEditActions;
