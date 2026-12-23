import {
    Capability,
    useCleanZonesMutation,
    useAddZoneMutation,
    useRobotStatusQuery,
    useZonePropertiesQuery,
} from "../../../api";
import {useCapabilitiesSupported} from "../../../CapabilitiesProvider";
import React from "react";
import {useSnackbar} from "notistack";
import {Box, Button, CircularProgress, Container, Grid2, Typography} from "@mui/material";
import { useLongPress } from "use-long-press";
import {ActionButton} from "../../Styled";
import ZoneClientStructure from "../../structures/client_structures/ZoneClientStructure";
import IntegrationHelpDialog from "../../../components/IntegrationHelpDialog";
import SaveCleaningTemplateDialog from "../../../components/SaveCleaningTemplateDialog";
import {PointCoordinates} from "../../utils/types";
import {IterationsIcon} from "../../../assets/icon_components/IterationsIcon";
import {
    Clear as ClearIcon,
    PlayArrow as GoIcon,
    Add as AddIcon,
    SaveAs as SaveTemplateIcon,
    Check as ApplyIcon
} from "@mui/icons-material";

interface ZoneActionsProperties {
    zones: ZoneClientStructure[];
    adjustmentActive?: boolean;
    onApplyAdjustment?: () => void;
    onCancelAdjustment?: () => void;

    convertPixelCoordinatesToCMSpace(coordinates: PointCoordinates) : PointCoordinates

    onClear(): void;

    onAdd(): void;
}

const ZoneActions = (
    props: ZoneActionsProperties
): React.ReactElement => {
    const { zones, convertPixelCoordinatesToCMSpace, onClear, onAdd, adjustmentActive = false, onApplyAdjustment, onCancelAdjustment } = props;
    const {enqueueSnackbar} = useSnackbar();
    const [iterationCount, setIterationCount] = React.useState(1);
    const [integrationHelpDialogOpen, setIntegrationHelpDialogOpen] = React.useState(false);
    const [integrationHelpDialogPayload, setIntegrationHelpDialogPayload] = React.useState("");
    const [saveTemplateDialogOpen, setSaveTemplateDialogOpen] = React.useState(false);
    const [cleaningTemplatesSupported] = useCapabilitiesSupported(Capability.CleaningTemplates);

    const { data: status } = useRobotStatusQuery((state) => {
        return state.value;
    });
    const {
        mutate: cleanTemporaryZones,
        isPending: cleanTemporaryZonesIsExecuting
    } = useCleanZonesMutation({
        onSuccess: onClear,
    });
    const {mutate: addZone, isPending: addZoneIsExecuting} = useAddZoneMutation({
        onSuccess: () => {
            onClear();
            enqueueSnackbar("Zone added to the current cleaning", {variant: "success"});
        },
    });
    const {
        data: zoneProperties,
        isPending: zonePropertiesPending,
        isError: zonePropertiesLoadError,
        refetch: refetchZoneProperties,
    } = useZonePropertiesQuery();

    const canClean = status === "idle" || status === "docked" || status === "paused" || status === "returning" || status === "error";
    const didSelectZones = zones.length > 0;
    const canAddZone = status === "cleaning" && zoneProperties?.addToActiveCleaning === true;
    const isExecuting = cleanTemporaryZonesIsExecuting || addZoneIsExecuting;
    const zoneLimit = canAddZone ? 1 : zoneProperties?.zoneCount.max ?? 1;

    const zonesForAPI = React.useMemo(() => {
        return zones.map((zone) => {
            return {
                points: {
                    pA: convertPixelCoordinatesToCMSpace({
                        x: zone.x0,
                        y: zone.y0
                    }),
                    pB: convertPixelCoordinatesToCMSpace({
                        x: zone.x1,
                        y: zone.y0
                    }),
                    pC: convertPixelCoordinatesToCMSpace({
                        x: zone.x1,
                        y: zone.y1
                    }),
                    pD: convertPixelCoordinatesToCMSpace({
                        x: zone.x0,
                        y: zone.y1
                    })
                }
            };
        });
    }, [zones, convertPixelCoordinatesToCMSpace]);

    const handleClick = React.useCallback(() => {
        if (canAddZone && zones.length === 1) {
            addZone({zones: zonesForAPI});
            return;
        }
        if (!didSelectZones || !canClean) {
            return;
        }

        cleanTemporaryZones({
            zones: zonesForAPI,
            iterations: iterationCount
        });
    }, [canAddZone, zones.length, addZone, canClean, didSelectZones, zonesForAPI, iterationCount, cleanTemporaryZones]);

    const handleLongClick = React.useCallback(() => {
        setIntegrationHelpDialogPayload(JSON.stringify({
            action: canAddZone ? "add_to_active_cleaning" : "clean",
            zones: zonesForAPI,
            ...(canAddZone ? {} : {iterations: iterationCount})
        }, null, 2));

        setIntegrationHelpDialogOpen(true);
    }, [zonesForAPI, iterationCount, canAddZone]);

    const setupClickHandlers = useLongPress(
        handleLongClick,
        {
            onCancel: (event) => {
                handleClick();
            },
            threshold: 500,
            captureEvent: true,
            cancelOnMovement: true,
        }
    );

    const handleIterationToggle = React.useCallback(() => {
        if (zoneProperties) {
            setIterationCount(iterationCount % zoneProperties.iterationCount.max + 1);
        }
    }, [iterationCount, setIterationCount, zoneProperties]);

    if (zonePropertiesLoadError) {
        return (
            <Container>
                <Typography color="error">
                    Error loading {Capability.ZoneCleaning} properties
                </Typography>
                <Box m={1}/>
                <Button color="primary" variant="contained" onClick={() => {
                    return refetchZoneProperties();
                }}>
                    Retry
                </Button>
            </Container>
        );
    }

    if (zoneProperties === undefined && zonePropertiesPending) {
        return (
            <Container>
                <CircularProgress/>
            </Container>
        );
    }

    if (zoneProperties === undefined) {
        return (
            <Container>
                <Typography align="center">
                    No {Capability.ZoneCleaning} properties
                </Typography>
                ;
            </Container>
        );
    }

    return (
        <>
            <Grid2 container spacing={1} direction="row-reverse" flexWrap="wrap-reverse">
                {adjustmentActive &&
                    <Grid2>
                        <Button
                            variant="contained"
                            color="primary"
                            size="medium"
                            disabled={!didSelectZones}
                            onClick={() => {
                                onApplyAdjustment?.();
                            }}
                            startIcon={<ApplyIcon/>}
                            sx={{pointerEvents: "auto"}}
                        >
                            Apply selection
                        </Button>
                    </Grid2>
                }
                {adjustmentActive &&
                    <Grid2>
                        <ActionButton
                            color="inherit"
                            size="medium"
                            variant="extended"
                            onClick={() => {
                                onCancelAdjustment?.();
                            }}
                        >
                            <ClearIcon style={{marginRight: "0.25rem", marginLeft: "-0.25rem"}}/>
                            Cancel
                        </ActionButton>
                    </Grid2>
                }
                {!adjustmentActive &&
                <Grid2>
                    <ActionButton
                        disabled={isExecuting || (canAddZone ? zones.length !== 1 : !didSelectZones || !canClean)}
                        color="inherit"
                        size="medium"
                        variant="extended"
                        {...setupClickHandlers()}
                    >
                        <GoIcon style={{marginRight: "0.25rem", marginLeft: "-0.25rem"}}/>
                        {canAddZone ? "Add zone" : `Clean ${zones.length} zones`}
                        {isExecuting && (
                            <CircularProgress
                                color="inherit"
                                size={18}
                                style={{ marginLeft: 10 }}
                            />
                        )}
                    </ActionButton>
                </Grid2>
                }
                {
                    !adjustmentActive && cleaningTemplatesSupported && didSelectZones && !canAddZone &&
                    <Grid2>
                        <ActionButton
                            color="inherit"
                            size="medium"
                            variant="extended"
                            disabled={isExecuting}
                            onClick={() => {
                                setSaveTemplateDialogOpen(true);
                            }}
                            title="Save the drawn zones as a cleaning template"
                        >
                            <SaveTemplateIcon style={{marginRight: "0.25rem", marginLeft: "-0.25rem"}}/>
                            Save as template
                        </ActionButton>
                    </Grid2>
                }
                {
                    !adjustmentActive && !canAddZone && zoneProperties.iterationCount.max > 1 &&
                    <Grid2>
                        <ActionButton
                            color="inherit"
                            size="medium"
                            variant="extended"
                            style={{
                                textTransform: "initial"
                            }}
                            onClick={handleIterationToggle}
                            title="Iteration Count"
                        >
                            <IterationsIcon iterationCount={iterationCount}/>
                        </ActionButton>
                    </Grid2>
                }
                <Grid2>
                    <ActionButton
                        disabled={zones.length >= zoneLimit || isExecuting}
                        color="inherit"
                        size="medium"
                        variant="extended"
                        onClick={onAdd}
                    >
                        <AddIcon style={{marginRight: "0.25rem", marginLeft: "-0.25rem"}}/>
                        Add ({zones.length}/{zoneLimit})
                    </ActionButton>
                </Grid2>
                {
                    didSelectZones &&
                    <Grid2>
                        <ActionButton
                            disabled={isExecuting}
                            color="inherit"
                            size="medium"
                            variant="extended"
                            onClick={onClear}
                        >
                            <ClearIcon style={{marginRight: "0.25rem", marginLeft: "-0.25rem"}}/>
                            Clear
                        </ActionButton>
                    </Grid2>
                }
                {
                    (!adjustmentActive && didSelectZones && !canClean && !canAddZone) &&
                    <Grid2>
                        <Typography variant="caption" color="textSecondary">
                            Cannot start zone cleaning while the robot is busy
                        </Typography>
                    </Grid2>
                }
            </Grid2>
            {!adjustmentActive && canAddZone && zones.length > 1 && (
                <Typography variant="caption" color="textSecondary">
                    Clear the selection and select one zone to add.
                </Typography>
            )}
            <IntegrationHelpDialog
                dialogOpen={integrationHelpDialogOpen}
                setDialogOpen={(open: boolean) => {
                    setIntegrationHelpDialogOpen(open);
                }}
                coordinatesWarning={true}
                helperText={"To start a cleanup of the currently drawn zones with the currently configured parameters via MQTT or REST, simply use this payload."}
                payload={integrationHelpDialogPayload}
            />
            <SaveCleaningTemplateDialog
                open={saveTemplateDialogOpen}
                onClose={() => {
                    setSaveTemplateDialogOpen(false);
                }}
                actionType="zone_cleanup"
                actionParams={{
                    zones: zonesForAPI,
                    iterations: iterationCount
                }}
            />
        </>
    );
};

export default ZoneActions;
