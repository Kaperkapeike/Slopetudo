import {Box, Button, CircularProgress, styled, Typography, useTheme} from "@mui/material";
import {
    Capability,
    useHiddenSegmentsQuery,
    useRobotMapQuery,
    useRobotStatusQuery
} from "../api";
import {useCapabilitiesSupported} from "../CapabilitiesProvider";
import EditMap, { mode } from "./EditMap";
import {SegmentEditHelp} from "./res/SegmentEditHelp";
import {VirtualRestrictionEditHelp} from "./res/VirtualRestrictionEditHelp";
import {useSnackbar} from "notistack";
import React from "react";
import {MapAnnotationsHelp} from "./res/MapAnnotationsHelp";
import {StainMarkerEditHelp} from "./res/StainMarkerEditHelp";
import {useSegmentTypeLabels} from "./useSegmentTypeLabels";


const Container = styled(Box)({
    flex: "1",
    height: "100%",
    display: "flex",
    flexFlow: "column",
    justifyContent: "center",
    alignItems: "center",
});

const EditMapPage = (props: {
    mode: mode;
}): React.ReactElement => {
    const {
        data: mapData,
        isPending: mapIsPending,
        isError: mapLoadError,
        refetch: refetchMap
    } = useRobotMapQuery();
    const {
        data: robotStatus,
        isPending: robotStatusPending
    } = useRobotStatusQuery();

    const [
        combinedVirtualRestrictionsCapabilitySupported,

        mapSegmentEditCapabilitySupported,
        mapSegmentRenameCapabilitySupported,
        mapSegmentMaterialControlCapabilitySupported,

        mapAnnotationsCapabilitySupported,
        mapFurnitureCapabilitySupported,
        mapStainMarkerCapabilitySupported,
        mapCarpetCapabilitySupported,
        mapStructureEditCapabilitySupported,
    ] = useCapabilitiesSupported(
        Capability.CombinedVirtualRestrictions,

        Capability.MapSegmentEdit,
        Capability.MapSegmentRename,
        Capability.MapSegmentMaterialControl,

        Capability.MapAnnotations,
        Capability.MapFurniture,
        Capability.MapStainMarker,
        Capability.MapCarpet,
        Capability.MapStructureEdit
    );

    const theme = useTheme();
    const {enqueueSnackbar} = useSnackbar();
    const segmentTypeLabels = useSegmentTypeLabels();

    /*
     * hidden rooms are grayed out on the map.
     * Only fetched in the segments editor, where hide/show is operated.
     */
    const {data: hiddenSegments} = useHiddenSegmentsQuery(props.mode === "segments");
    const hiddenSegmentIds = React.useMemo(() => {
        return (hiddenSegments ?? []).map(id => String(id));
    }, [hiddenSegments]);

    let helpText = "";

    if (props.mode === "segments") {
        helpText = SegmentEditHelp;
    } else if (props.mode === "virtual_restrictions") {
        helpText = VirtualRestrictionEditHelp;
    } else if (props.mode === "annotations") {
        helpText = MapAnnotationsHelp;
    } else if (props.mode === "structure_edit") {
        helpText = "View and edit walls and doors detected by the robot's sensors. Changes are written back to the firmware. This feature is experimental and write formats are not yet verified on all models.";
    } else if (props.mode === "stain_markers") {
        helpText = StainMarkerEditHelp;
    }

    if (mapLoadError) {
        return (
            <Container>
                <Typography color="error">Error loading map data</Typography>
                <Box m={1}/>
                <Button color="primary" variant="contained" onClick={() => {
                    return refetchMap();
                }}>
                    Retry
                </Button>
            </Container>
        );
    }

    if ((!mapData && mapIsPending) || (!robotStatus && robotStatusPending)) {
        return (
            <Container>
                <CircularProgress/>
            </Container>
        );
    }

    if (!mapData) {
        return (
            <Container>
                <Typography align="center">No map data</Typography>;
            </Container>
        );
    }

    if (!robotStatus) {
        return (
            <Container>
                <Typography align="center">No robot status</Typography>;
            </Container>
        );
    }

    return <EditMap
        rawMap={mapData}
        paletteMode={theme.palette.mode}
        mode={props.mode}
        helpText={helpText}
        robotStatus={robotStatus}
        enqueueSnackbar={enqueueSnackbar}
        segmentTypeLabels={segmentTypeLabels}
        hiddenSegmentIds={props.mode === "segments" ? hiddenSegmentIds : undefined}

        supportedCapabilities={{
            [Capability.CombinedVirtualRestrictions]: combinedVirtualRestrictionsCapabilitySupported,

            [Capability.MapSegmentEdit]: mapSegmentEditCapabilitySupported,
            [Capability.MapSegmentRename]: mapSegmentRenameCapabilitySupported,
            [Capability.MapSegmentMaterialControl]: mapSegmentMaterialControlCapabilitySupported,
            [Capability.MapAnnotations]: mapAnnotationsCapabilitySupported,
            [Capability.MapFurniture]: mapFurnitureCapabilitySupported,
            [Capability.MapStainMarker]: mapStainMarkerCapabilitySupported,
            [Capability.MapCarpet]: mapCarpetCapabilitySupported,
            [Capability.MapStructureEdit]: mapStructureEditCapabilitySupported
        }}
    />;
};

export default EditMapPage;
