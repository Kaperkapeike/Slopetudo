import {Box, Button, CircularProgress, styled, Typography, useTheme} from "@mui/material";
import {Capability, prefetchObstacleImagesProperties, useHiddenSegmentsQuery, useMapSegmentationPropertiesQuery, useRobotMapQuery} from "../api";
import LiveMap from "./LiveMap";
import {useCapabilitiesSupported} from "../CapabilitiesProvider";
import {useSegmentTypeLabels} from "./useSegmentTypeLabels";
import React from "react";
import {useQueryClient} from "@tanstack/react-query";


const Container = styled(Box)({
    flex: "1",
    height: "100%",
    display: "flex",
    flexFlow: "column",
    justifyContent: "center",
    alignItems: "center",
});

const LiveMapPage = (props: Record<string, never> ): React.ReactElement => {
    const queryClient = useQueryClient();
    const segmentTypeLabels = useSegmentTypeLabels();
    const {
        data: mapData,
        isPending: mapIsPending,
        isError: mapLoadError,
        refetch: refetchMap
    } = useRobotMapQuery();

    const [
        goToLocationCapabilitySupported,
        mapSegmentationCapabilitySupported,
        zoneCleaningCapabilitySupported,

        obstacleImagesSupported,
    ] = useCapabilitiesSupported(
        Capability.GoToLocation,
        Capability.MapSegmentation,
        Capability.ZoneCleaning,

        Capability.ObstacleImages
    );

    // If the capability is supported, we prefetch the properties now, so that the image size
    // is already available once the user opens a dialog
    // => This prevents the content from jumping around
    if (obstacleImagesSupported) {
        prefetchObstacleImagesProperties(queryClient).catch(err => {
            // eslint-disable-next-line no-console
            console.error("Prefetching obstacle image properties failed", err);
        });
    }

    const {
        data: mapSegmentationProperties,
        isPending: mapSegmentationPropertiesPending
    } = useMapSegmentationPropertiesQuery(mapSegmentationCapabilitySupported);

    const theme = useTheme();

    /*
     * hidden rooms are not rendered on the main map either.
     * Fetched unconditionally so the main map always reflects the
     * firmware-side hide state.
     */
    const {data: hiddenSegments} = useHiddenSegmentsQuery();
    const hiddenSegmentIds = React.useMemo(() => {
        return (hiddenSegments ?? []).map(id => String(id));
    }, [hiddenSegments]);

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

    if (
        (!mapData && mapIsPending) ||
        (mapSegmentationCapabilitySupported && !mapSegmentationProperties && mapSegmentationPropertiesPending)
    ) {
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

    return <LiveMap
        rawMap={mapData}
        paletteMode={theme.palette.mode}
        trackSegmentSelectionOrder={mapSegmentationProperties ? mapSegmentationProperties.customOrderSupport : false}
        segmentTypeLabels={segmentTypeLabels}
        hiddenSegmentIds={hiddenSegmentIds}

        supportedCapabilities={{
            [Capability.MapSegmentation]: mapSegmentationCapabilitySupported,
            [Capability.ZoneCleaning]: zoneCleaningCapabilitySupported,
            [Capability.GoToLocation]: goToLocationCapabilitySupported
        }}
    />;
};

export default LiveMapPage;
