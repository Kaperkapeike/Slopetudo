import React from "react";
import {useSnackbar} from "notistack";
import {
    Alert,
    Box,
    Button,
    Checkbox,
    CircularProgress,
    Dialog,
    DialogActions,
    DialogContent,
    DialogTitle,
    FormControlLabel,
    MenuItem,
    Stack,
    TextField,
    Typography
} from "@mui/material";
import {
    EditLocationAlt as AdjustAreaIcon
} from "@mui/icons-material";
import {
    CleanRoute,
    CleaningTemplate,
    CleaningTemplateActionType,
    CleaningTemplatePreAction,
    CleaningTemplatePreActionType,
    RobotAttributeClass,
    useCleaningTemplatesMutation,
    useCleaningTemplatesStateQuery,
    useCleanRouteQuery,
    useCollisionAvoidantNavigationControlQuery,
    useMopExtensionControlQuery,
    useMopExtensionFurnitureLegHandlingControlQuery,
    useMopTwistControlQuery,
    useObstacleAvoidanceControlQuery,
    usePetObstacleAvoidanceControlQuery,
    useRobotAttributeQuery,
    useRobotMapQuery
} from "../api";
import {presetFriendlyNames} from "../presetUtils";
import {useTemplateAdjustment} from "../map/templateAdjustmentStore";

export const extractCleaningTemplatesErrorMessage = (error: unknown): string => {
    const e = error as {response?: {data?: unknown}; message?: string};
    const data = e?.response?.data;

    if (typeof data === "string") {
        return data;
    }
    if (data !== null && typeof data === "object" && typeof (data as {message?: unknown}).message === "string") {
        return (data as {message: string}).message;
    }

    return e?.message ?? String(error);
};

const preActionTypeToAttributeType: Record<CleaningTemplatePreActionType, "fan_speed" | "water_grade" | "operation_mode"> = {
    fan_speed_control: "fan_speed",
    water_usage_control: "water_grade",
    operation_mode_control: "operation_mode"
};

const preActionTypeLabels: Record<CleaningTemplatePreActionType, string> = {
    fan_speed_control: "Fan speed",
    water_usage_control: "Water grade",
    operation_mode_control: "Operation mode"
};

const friendlyPresetName = (value: string): string => {
    return (presetFriendlyNames as Record<string, string>)[value] ?? value;
};

type ToggleSettingsKey =
    "obstacleAvoidance" |
    "petObstacleAvoidance" |
    "collisionAvoidantNavigation" |
    "mopExtension" |
    "mopTwist" |
    "mopExtensionFurnitureLegHandling";

interface SaveCleaningTemplateDialogProps {
    open: boolean;
    onClose: () => void;
    actionType: CleaningTemplateActionType;
    actionParams: CleaningTemplate["action"]["params"];
    editTemplate?: CleaningTemplate;
}

/*
     The content is only mounted while the dialog is open so that all useState
     initializers run with the current props/editTemplate every time it opens.
     */
const SaveCleaningTemplateDialog = (props: SaveCleaningTemplateDialogProps): React.ReactElement => {
    return (
        <Dialog open={props.open} onClose={props.onClose} fullWidth maxWidth="sm">
            {props.open && <SaveCleaningTemplateDialogContent {...props} />}
        </Dialog>
    );
};

const SaveCleaningTemplateDialogContent = ({
    onClose,
    actionType,
    actionParams,
    editTemplate
}: SaveCleaningTemplateDialogProps): React.ReactElement => {
    const {enqueueSnackbar} = useSnackbar();
    const isEditMode = editTemplate !== undefined;
    const effectiveActionType = editTemplate?.action.type ?? actionType;
    const baseParams = editTemplate?.action.params ?? actionParams;
    const dialogTitle = isEditMode ? "Edit template" : "Save as template";

    const [name, setName] = React.useState(editTemplate?.label ?? "");
    // Per-quirk overrides; missing keys fall back to the mode-dependent defaults below
    const [quirkOverrides, setQuirkOverrides] = React.useState<Record<string, {included?: boolean; value?: string}>>({});
    const [presetOverrides, setPresetOverrides] = React.useState<Partial<Record<CleaningTemplatePreActionType, string>>>({});
    // null = untouched, so the mode-dependent default is used
    const [cleanRouteOverride, setCleanRouteOverride] = React.useState<string | null>(null);
    const [obstacleAvoidanceOverride, setObstacleAvoidanceOverride] = React.useState<boolean | null>(null);
    const [petObstacleAvoidanceOverride, setPetObstacleAvoidanceOverride] = React.useState<boolean | null>(null);
    const [collisionAvoidantNavigationOverride, setCollisionAvoidantNavigationOverride] = React.useState<boolean | null>(null);
    const [mopExtensionOverride, setMopExtensionOverride] = React.useState<boolean | null>(null);
    const [mopTwistOverride, setMopTwistOverride] = React.useState<boolean | null>(null);
    const [mopExtensionFurnitureLegHandlingOverride, setMopExtensionFurnitureLegHandlingOverride] = React.useState<boolean | null>(null);

    const [iterations, setIterations] = React.useState(baseParams.iterations ?? 1);
    const [customOrder, setCustomOrder] = React.useState(baseParams.custom_order ?? false);

    const {
        data: templatesState,
        isPending: statePending,
        isError: stateLoadError,
        refetch: refetchState
    } = useCleaningTemplatesStateQuery();
    const properties = templatesState?.properties;
    const toggles = properties?.toggles;

    const {data: mapData} = useRobotMapQuery();
    // In edit mode the template keeps its original map reference; the zones belong to that map
    const vendorMapId = isEditMode ? editTemplate?.vendorMapId : mapData?.metaData?.vendorMapId;

    const {data: presetAttributes} = useRobotAttributeQuery(RobotAttributeClass.PresetSelectionState);

    const routesSupported = (properties?.supportedRoutes.length ?? 0) > 0;
    const {data: currentCleanRoute} = useCleanRouteQuery(routesSupported);
    const {data: obstacleAvoidanceState} = useObstacleAvoidanceControlQuery(toggles?.obstacleAvoidance ?? false);
    const {data: petObstacleAvoidanceState} = usePetObstacleAvoidanceControlQuery(toggles?.petObstacleAvoidance ?? false);
    const {data: collisionAvoidantNavigationState} = useCollisionAvoidantNavigationControlQuery(toggles?.collisionAvoidantNavigation ?? false);
    const {data: mopExtensionState} = useMopExtensionControlQuery(toggles?.mopExtension ?? false);
    const {data: mopTwistState} = useMopTwistControlQuery(toggles?.mopTwist ?? false);
    const {data: mopExtensionFurnitureLegHandlingState} = useMopExtensionFurnitureLegHandlingControlQuery(toggles?.mopExtensionFurnitureLegHandling ?? false);

    // All non-trigger quirks are offerable since the value can be chosen freely
    const offerableQuirks = React.useMemo(() => {
        return (properties?.quirks ?? []).filter((quirk) => {
            const lowerCaseOptions = quirk.options.map(option => option.toLowerCase());

            return !lowerCaseOptions.some(option => option.includes("trigger"));
        });
    }, [properties]);

    const getTemplateQuirkValue = (quirkId: string): string | undefined => {
        return editTemplate?.settings.quirks.find(quirk => quirk.id === quirkId)?.value;
    };

    const getQuirkIncluded = (quirkId: string): boolean => {
        const override = quirkOverrides[quirkId]?.included;

        if (override !== undefined) {
            return override;
        }

        // Edit mode: only quirks present in the template are included by default
        return isEditMode ? getTemplateQuirkValue(quirkId) !== undefined : true;
    };

    const getQuirkValue = (quirkId: string, currentValue: string): string => {
        const override = quirkOverrides[quirkId]?.value;

        if (override !== undefined) {
            return override;
        }

        if (isEditMode) {
            return getTemplateQuirkValue(quirkId) ?? currentValue;
        }

        return currentValue;
    };

    const getQuirkValueOptions = (quirk: {id: string; options: Array<string>; value: string}): Array<string> => {
        const value = getQuirkValue(quirk.id, quirk.value);

        if (!quirk.options.includes(value)) {
            // e.g. a value stored in the template that is no longer offered by the robot
            return [value, ...quirk.options];
        }

        return quirk.options;
    };

    const getToggleDefault = (key: ToggleSettingsKey, liveEnabled: boolean | undefined): boolean => {
        if (isEditMode) {
            // Keys missing in the template default to the current robot state
            return editTemplate?.settings[key] ?? liveEnabled ?? false;
        }

        return liveEnabled ?? false;
    };

    const obstacleAvoidanceValue = obstacleAvoidanceOverride ?? getToggleDefault("obstacleAvoidance", obstacleAvoidanceState?.enabled);
    const petObstacleAvoidanceValue = petObstacleAvoidanceOverride ?? getToggleDefault("petObstacleAvoidance", petObstacleAvoidanceState?.enabled);
    const collisionAvoidantNavigationValue = collisionAvoidantNavigationOverride ?? getToggleDefault("collisionAvoidantNavigation", collisionAvoidantNavigationState?.enabled);
    const mopExtensionValue = mopExtensionOverride ?? getToggleDefault("mopExtension", mopExtensionState?.enabled);
    const mopTwistValue = mopTwistOverride ?? getToggleDefault("mopTwist", mopTwistState?.enabled);
    const mopExtensionFurnitureLegHandlingValue = mopExtensionFurnitureLegHandlingOverride ?? getToggleDefault("mopExtensionFurnitureLegHandling", mopExtensionFurnitureLegHandlingState?.enabled);

    const defaultCleanRoute = isEditMode ? (editTemplate?.settings.cleanRoute ?? "") : (currentCleanRoute ?? "");
    const cleanRouteValue = cleanRouteOverride ?? defaultCleanRoute;

    const getPresetDefault = (type: CleaningTemplatePreActionType): string | undefined => {
        const liveValue = presetAttributes?.find(attribute => attribute.type === preActionTypeToAttributeType[type])?.value;

        if (isEditMode) {
            return editTemplate?.pre_actions.find(preAction => preAction.type === type)?.params.value ?? liveValue;
        }

        return liveValue;
    };

    const getPresetValue = (type: CleaningTemplatePreActionType): string | undefined => {
        return presetOverrides[type] ?? getPresetDefault(type);
    };

    const getPresetOptions = (type: CleaningTemplatePreActionType): Array<string> => {
        const options = properties?.presets[type] ?? [];
        const value = getPresetValue(type);

        if (value !== undefined && value !== "" && !options.includes(value)) {
            // e.g. the template's stored value or a live "custom" value not in the current list
            return [value, ...options];
        }

        return options;
    };

    const preActions = React.useMemo<Array<CleaningTemplatePreAction>>(() => {
        return (properties?.supportedPreActionTypes ?? []).map((type): CleaningTemplatePreAction | null => {
            const value = getPresetValue(type);

            if (value === undefined || value === "" || value === "custom") {
                return null;
            }

            return {type: type, params: {value: value}};
        }).filter((preAction): preAction is CleaningTemplatePreAction => preAction !== null);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [properties, presetOverrides, presetAttributes, editTemplate]);

    const iterationMax = properties?.iterationCount.max ?? 1;
    const iterationOptions = Array.from({length: iterationMax}, (_, index) => index + 1);
    if (iterations < 1 || iterations > iterationMax) {
        iterationOptions.push(iterations);
    }

    // The area selection (segment ids / zones) is edited on the map, not in this dialog.
    // It comes from the template/props and is updated via the template adjustment store.
    const segmentIds = baseParams.segment_ids ?? [];
    const zones = baseParams.zones ?? [];
    const minZones = properties?.zoneCount.min ?? 1;
    const maxZones = properties?.zoneCount.max ?? 1;

    const trimmedName = name.trim();
    const nameValid = trimmedName.length > 0 && trimmedName.length <= 24;
    const segmentIdsValid = effectiveActionType !== "segment_cleanup" || segmentIds.length > 0;
    const zonesInputValid = effectiveActionType !== "zone_cleanup" || (zones.length >= minZones && zones.length <= maxZones);

    const {
        mutateAsync: saveTemplateAsync,
        isPending: savePending
    } = useCleaningTemplatesMutation({
        onError: (error) => {
            enqueueSnackbar(`Could not save template: ${extractCleaningTemplatesErrorMessage(error)}`, {
                variant: "error"
            });
        }
    });

    const canSave = nameValid && vendorMapId !== undefined && segmentIdsValid && zonesInputValid && !savePending;

    const setQuirkOverride = (quirkId: string, patch: {included?: boolean; value?: string}) => {
        setQuirkOverrides(previous => {
            return {
                ...previous,
                [quirkId]: {
                    ...previous[quirkId],
                    ...patch
                }
            };
        });
    };

    const handleAdjustAreaOnMap = () => {
        if (
            editTemplate?.id === undefined ||
            (effectiveActionType !== "segment_cleanup" && effectiveActionType !== "zone_cleanup")
        ) {
            return;
        }

        const draftTemplate = buildDraftTemplate();

        if (draftTemplate === null) {
            return;
        }

        // Hand over the complete current draft so the whole dialog state survives
        // the dialog -> map -> dialog roundtrip
        useTemplateAdjustment.getState().startAdjustment(editTemplate.id, effectiveActionType, draftTemplate);
        onClose();
    };

    const buildActionParams = (): CleaningTemplate["action"]["params"] => {
        switch (effectiveActionType) {
            case "full_cleanup":
                return {};
            case "segment_cleanup":
                return {
                    segment_ids: segmentIds,
                    iterations: iterations,
                    ...(properties?.customOrderSupport ? {custom_order: customOrder} : {})
                };
            case "zone_cleanup":
                return {
                    zones: zones,
                    iterations: iterations
                };
        }
    };

    const buildDraftTemplate = (): CleaningTemplate | null => {
        if (properties === undefined || vendorMapId === undefined) {
            return null;
        }

        const template: CleaningTemplate = {
            ...(editTemplate ?? {}),
            label: trimmedName,
            vendorMapId: vendorMapId,
            action: {
                type: effectiveActionType,
                params: buildActionParams()
            },
            pre_actions: preActions,
            settings: {
                quirks: offerableQuirks
                    .filter(quirk => getQuirkIncluded(quirk.id))
                    .map(quirk => ({id: quirk.id, value: getQuirkValue(quirk.id, quirk.value)})),
                ...(cleanRouteValue !== "" ? {cleanRoute: cleanRouteValue as CleanRoute} : {}),
                ...(toggles?.obstacleAvoidance ? {obstacleAvoidance: obstacleAvoidanceValue} : {}),
                ...(toggles?.petObstacleAvoidance ? {petObstacleAvoidance: petObstacleAvoidanceValue} : {}),
                ...(toggles?.collisionAvoidantNavigation ? {collisionAvoidantNavigation: collisionAvoidantNavigationValue} : {}),
                ...(toggles?.mopExtension ? {mopExtension: mopExtensionValue} : {}),
                ...(toggles?.mopTwist ? {mopTwist: mopTwistValue} : {}),
                ...(toggles?.mopExtensionFurnitureLegHandling ? {mopExtensionFurnitureLegHandling: mopExtensionFurnitureLegHandlingValue} : {})
            }
        };

        if (isEditMode) {
            template.id = editTemplate.id;
        }

        return template;
    };

    const handleSave = async () => {
        // eslint-disable-next-line no-console
        console.info("[Issue21] handleSave called", {canSave: canSave});

        if (!canSave) {
            return;
        }

        const template = buildDraftTemplate();

        if (template === null) {
            enqueueSnackbar("Robot settings are not loaded yet — please wait a moment and try again.", {
                variant: "warning"
            });
            return;
        }

        // eslint-disable-next-line no-console
        console.info("[Issue21] sending save", template);

        try {
            await saveTemplateAsync({action: "save", template: template});

            // eslint-disable-next-line no-console
            console.info("[Issue21] save resolved");

            enqueueSnackbar(
                isEditMode ? `Template "${trimmedName}" updated` : `Template "${trimmedName}" saved`,
                {variant: "success"}
            );
            onClose();
        } catch (error) {
            // eslint-disable-next-line no-console
            console.warn("[Issue21] save failed", error);

            enqueueSnackbar(`Could not save template: ${extractCleaningTemplatesErrorMessage(error)}`, {
                variant: "error"
            });
        }
    };

    if (statePending) {
        return (
            <>
                <DialogTitle>{dialogTitle}</DialogTitle>
                <DialogContent>
                    <CircularProgress/>
                </DialogContent>
            </>
        );
    }

    if (stateLoadError || properties === undefined) {
        return (
            <>
                <DialogTitle>{dialogTitle}</DialogTitle>
                <DialogContent>
                    <Typography color="error">Error loading cleaning template properties</Typography>
                    <Box m={1}/>
                    <Button color="primary" variant="contained" onClick={() => refetchState()}>
                        Retry
                    </Button>
                </DialogContent>
            </>
        );
    }

    const cleanRouteOptions = properties.supportedRoutes;
    const cleanRouteSelectOptions = cleanRouteValue !== "" && !cleanRouteOptions.includes(cleanRouteValue) ?
        [cleanRouteValue, ...cleanRouteOptions] :
        cleanRouteOptions;

    const adjustAreaButton = isEditMode && (effectiveActionType === "segment_cleanup" || effectiveActionType === "zone_cleanup") ? (
        <Button
            variant="outlined"
            startIcon={<AdjustAreaIcon/>}
            disabled={savePending}
            onClick={handleAdjustAreaOnMap}
            sx={{alignSelf: "flex-start"}}
        >
            Adjust area on map
        </Button>
    ) : null;

    return (
        <>
            <DialogTitle>{dialogTitle}</DialogTitle>
            <DialogContent>
                <Stack spacing={2} sx={{pt: 1}}>
                    {!isEditMode && vendorMapId === undefined && (
                        <Alert severity="warning">
                            No map data available yet. A template requires a map reference and cannot be saved right now.
                        </Alert>
                    )}
                    <TextField
                        label="Template name"
                        required
                        value={name}
                        onChange={event => setName(event.target.value)}
                        slotProps={{htmlInput: {maxLength: 24}}}
                        helperText={`${trimmedName.length}/24 characters`}
                        error={trimmedName.length > 24}
                    />

                    {effectiveActionType === "segment_cleanup" && (
                        <Box>
                            <Typography variant="subtitle2">Segments</Typography>
                            <Stack spacing={1} sx={{pt: 1}}>
                                <Typography variant="body2" color={segmentIdsValid ? "textPrimary" : "error"}>
                                    {segmentIds.length} segment{segmentIds.length === 1 ? "" : "s"} selected
                                    {segmentIdsValid ? " (cleaned in this order)" : " — at least one segment is required"}
                                </Typography>
                                <Typography variant="caption" color="text.secondary">
                                    {isEditMode ?
                                        "Use “Adjust area on map” to change the segment selection on the map." :
                                        "The selection is taken from the map."}
                                </Typography>
                                {adjustAreaButton}
                                <TextField
                                    select
                                    label="Iterations"
                                    value={iterations}
                                    onChange={event => setIterations(Number(event.target.value))}
                                >
                                    {iterationOptions.map(option => (
                                        <MenuItem key={option} value={option}>{option}</MenuItem>
                                    ))}
                                </TextField>
                                {properties.customOrderSupport && (
                                    <FormControlLabel
                                        control={
                                            <Checkbox
                                                checked={customOrder}
                                                onChange={event => setCustomOrder(event.target.checked)}
                                            />
                                        }
                                        label="Custom order"
                                    />
                                )}
                            </Stack>
                        </Box>
                    )}

                    {effectiveActionType === "zone_cleanup" && (
                        <Box>
                            <Typography variant="subtitle2">Zones</Typography>
                            <Stack spacing={1} sx={{pt: 1}}>
                                <Typography variant="body2" color={zonesInputValid ? "textPrimary" : "error"}>
                                    {zones.length} zone{zones.length === 1 ? "" : "s"} defined
                                    {!zonesInputValid ? ` — between ${minZones} and ${maxZones} zones are required` : ""}
                                </Typography>
                                <Typography variant="caption" color="text.secondary">
                                    {isEditMode ?
                                        "Use “Adjust area on map” to move, resize, delete or redraw zones on the map." :
                                        "The zones are taken from the map."}
                                </Typography>
                                {adjustAreaButton}
                                <TextField
                                    select
                                    label="Iterations"
                                    value={iterations}
                                    onChange={event => setIterations(Number(event.target.value))}
                                >
                                    {iterationOptions.map(option => (
                                        <MenuItem key={option} value={option}>{option}</MenuItem>
                                    ))}
                                </TextField>
                            </Stack>
                        </Box>
                    )}

                    <Box>
                        <Typography variant="subtitle2">Presets (applied before cleaning)</Typography>
                        <Stack spacing={1} sx={{pt: 1}}>
                            {properties.supportedPreActionTypes.map(type => {
                                const value = getPresetValue(type) ?? "";

                                return (
                                    <TextField
                                        key={type}
                                        select
                                        size="small"
                                        label={preActionTypeLabels[type]}
                                        value={value}
                                        onChange={event => setPresetOverrides(previous => ({...previous, [type]: event.target.value}))}
                                    >
                                        {value === "" && <MenuItem value="" disabled>—</MenuItem>}
                                        {getPresetOptions(type).map(option => (
                                            <MenuItem key={option} value={option}>
                                                {option === "custom" ? "custom (will not be saved)" : friendlyPresetName(option)}
                                            </MenuItem>
                                        ))}
                                    </TextField>
                                );
                            })}
                            {properties.supportedPreActionTypes.length === 0 && (
                                <Typography variant="body2" color="text.secondary">
                                    No presets supported by the robot.
                                </Typography>
                            )}
                        </Stack>
                    </Box>

                    {offerableQuirks.length > 0 && (
                        <Box>
                            <Typography variant="subtitle2">Quirks</Typography>
                            <Stack spacing={1} sx={{pt: 1}}>
                                {offerableQuirks.map(quirk => (
                                    <Stack
                                        key={quirk.id}
                                        direction="row"
                                        spacing={1}
                                        alignItems="center"
                                    >
                                        <FormControlLabel
                                            sx={{flexGrow: 1, mr: 0}}
                                            control={
                                                <Checkbox
                                                    checked={getQuirkIncluded(quirk.id)}
                                                    onChange={event => setQuirkOverride(quirk.id, {included: event.target.checked})}
                                                />
                                            }
                                            label={quirk.title}
                                        />
                                        <TextField
                                            select
                                            size="small"
                                            label="Value"
                                            value={getQuirkValue(quirk.id, quirk.value)}
                                            disabled={!getQuirkIncluded(quirk.id)}
                                            onChange={event => setQuirkOverride(quirk.id, {value: event.target.value})}
                                            sx={{minWidth: "10rem"}}
                                        >
                                            {getQuirkValueOptions(quirk).map(option => (
                                                <MenuItem key={option} value={option}>{option}</MenuItem>
                                            ))}
                                        </TextField>
                                    </Stack>
                                ))}
                            </Stack>
                        </Box>
                    )}

                    {routesSupported && (
                        <TextField
                            select
                            label="Clean route"
                            value={cleanRouteValue}
                            onChange={event => setCleanRouteOverride(event.target.value)}
                        >
                            <MenuItem value="">Don&apos;t include</MenuItem>
                            {cleanRouteSelectOptions.map(route => (
                                <MenuItem key={route} value={route}>{route}</MenuItem>
                            ))}
                        </TextField>
                    )}

                    {(toggles?.obstacleAvoidance || toggles?.petObstacleAvoidance || toggles?.collisionAvoidantNavigation) && (
                        <Box>
                            <Typography variant="subtitle2">Obstacle avoidance</Typography>
                            {toggles?.obstacleAvoidance && (
                                <FormControlLabel
                                    control={
                                        <Checkbox
                                            checked={obstacleAvoidanceValue}
                                            onChange={event => setObstacleAvoidanceOverride(event.target.checked)}
                                        />
                                    }
                                    label="Obstacle avoidance"
                                />
                            )}
                            {toggles?.petObstacleAvoidance && (
                                <FormControlLabel
                                    control={
                                        <Checkbox
                                            checked={petObstacleAvoidanceValue}
                                            onChange={event => setPetObstacleAvoidanceOverride(event.target.checked)}
                                        />
                                    }
                                    label="Pet obstacle avoidance"
                                />
                            )}
                            {toggles?.collisionAvoidantNavigation && (
                                <FormControlLabel
                                    control={
                                        <Checkbox
                                            checked={collisionAvoidantNavigationValue}
                                            onChange={event => setCollisionAvoidantNavigationOverride(event.target.checked)}
                                        />
                                    }
                                    label="Collision-avoidant navigation"
                                />
                            )}
                        </Box>
                    )}

                    {(toggles?.mopExtension || toggles?.mopTwist || toggles?.mopExtensionFurnitureLegHandling) && (
                        <Box>
                            <Typography variant="subtitle2">Mop extension</Typography>
                            {toggles?.mopExtension && (
                                <FormControlLabel
                                    control={
                                        <Checkbox
                                            checked={mopExtensionValue}
                                            onChange={event => setMopExtensionOverride(event.target.checked)}
                                        />
                                    }
                                    label="Mop extension"
                                />
                            )}
                            {toggles?.mopTwist && (
                                <FormControlLabel
                                    control={
                                        <Checkbox
                                            checked={mopTwistValue}
                                            onChange={event => setMopTwistOverride(event.target.checked)}
                                        />
                                    }
                                    label="Mop twist"
                                />
                            )}
                            {toggles?.mopExtensionFurnitureLegHandling && (
                                <FormControlLabel
                                    control={
                                        <Checkbox
                                            checked={mopExtensionFurnitureLegHandlingValue}
                                            onChange={event => setMopExtensionFurnitureLegHandlingOverride(event.target.checked)}
                                        />
                                    }
                                    label="Furniture leg handling"
                                />
                            )}
                        </Box>
                    )}
                </Stack>
            </DialogContent>
            <DialogActions>
                <Button onClick={onClose}>Cancel</Button>
                <Button
                    onClick={handleSave}
                    disabled={!canSave}
                    variant="contained"
                >
                    {isEditMode ? "Save changes" : "Save"}
                </Button>
            </DialogActions>
        </>
    );
};

export default SaveCleaningTemplateDialog;
