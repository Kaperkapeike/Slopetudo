import React from "react";
import {useSnackbar} from "notistack";
import {
    Box,
    Button,
    Dialog,
    DialogActions,
    DialogContent,
    DialogTitle,
    IconButton,
    List,
    ListItem,
    ListItemText,
    TextField,
    Typography
} from "@mui/material";
import {
    Bolt as BoltIcon,
    Delete as DeleteIcon,
    Edit as RenameIcon,
    EditNote as EditTemplateIcon,
    PlayArrow as ExecuteIcon
} from "@mui/icons-material";
import {
    CleaningTemplate,
    CleaningTemplatesAction,
    useCleaningTemplatesMutation,
    useCleaningTemplatesStateQuery
} from "../api";
import ControlsCard from "./ControlsCard";
import ConfirmationDialog from "../components/ConfirmationDialog";
import SaveCleaningTemplateDialog, {extractCleaningTemplatesErrorMessage} from "../components/SaveCleaningTemplateDialog";
import {useTemplateAdjustment} from "../map/templateAdjustmentStore";

const describeTemplate = (template: CleaningTemplate): string => {
    switch (template.action.type) {
        case "full_cleanup":
            return "Full cleanup";
        case "segment_cleanup": {
            const count = template.action.params.segment_ids?.length ?? 0;
            const iterations = template.action.params.iterations ?? 1;

            return `${count} segment${count === 1 ? "" : "s"}${iterations > 1 ? `, ${iterations} iterations` : ""}`;
        }
        case "zone_cleanup": {
            const count = template.action.params.zones?.length ?? 0;

            return `${count} zone${count === 1 ? "" : "s"}`;
        }
    }
};

const CleaningTemplatesCard = (): React.ReactElement => {
    const {enqueueSnackbar} = useSnackbar();
    const [renameTarget, setRenameTarget] = React.useState<CleaningTemplate | null>(null);
    const [renameLabel, setRenameLabel] = React.useState("");
    const [deleteTarget, setDeleteTarget] = React.useState<CleaningTemplate | null>(null);
    const [editTarget, setEditTarget] = React.useState<CleaningTemplate | null>(null);
    const [editDialogOpen, setEditDialogOpen] = React.useState(false);

    // Ref mirror of editTarget so the store subscription below never closes over stale state
    const editTargetRef = React.useRef<CleaningTemplate | null>(null);
    React.useEffect(() => {
        editTargetRef.current = editTarget;
    }, [editTarget]);

    /*
        Coordinate the edit dialog with the template adjustment store:
        - phase "map": the user went to the map to adjust the area; hide the dialog
          but keep the edit target so we can reopen it afterwards
        - phase "modal" (coming from "map"): merge the complete draft template captured at
          adjustment start into the edit target and reopen the dialog with it as
          defaults. The map selection (applySelection) wins for segment_ids/zones
          if present; on cancel the map drafts are null and the drafted selection
          is restored unchanged
        - phase "idle": nothing to do
     */
    React.useEffect(() => {
        return useTemplateAdjustment.subscribe((state, prevState) => {
            const currentEditTarget = editTargetRef.current;

            if (currentEditTarget === null) {
                return;
            }

            if (state.phase === "map" && state.templateId === currentEditTarget.id) {
                setEditDialogOpen(false);
            } else if (state.phase === "modal" && prevState.phase === "map" && state.templateId === currentEditTarget.id) {
                const draftTemplate = state.draftTemplate;
                const draftSegmentIds = state.draftSegmentIds;
                const draftZones = state.draftZones;

                setEditTarget(previous => {
                    if (previous === null || draftTemplate === null) {
                        return previous;
                    }

                    const params = {...draftTemplate.action.params};

                    if (draftSegmentIds !== null) {
                        params.segment_ids = draftSegmentIds;
                    }
                    if (draftZones !== null) {
                        params.zones = draftZones;
                    }

                    return {
                        ...draftTemplate,
                        id: previous.id,
                        action: {...draftTemplate.action, params: params}
                    };
                });
                setEditDialogOpen(true);
            }
        });
    }, []);

    const handleEditOpen = React.useCallback((template: CleaningTemplate) => {
        setEditTarget(template);
        setEditDialogOpen(true);
    }, []);

    const handleEditDialogClose = React.useCallback(() => {
        const adjustmentState = useTemplateAdjustment.getState();

        if (adjustmentState.phase === "map" && adjustmentState.templateId === editTargetRef.current?.id) {
            /*
                The dialog was closed because an adjustment on the map just started.
                Keep the edit target; the dialog reopens when the phase returns to "modal".
             */
            setEditDialogOpen(false);
            return;
        }

        // Normal close (cancel or after save): end a possibly active adjustment session
        if (adjustmentState.phase !== "idle") {
            adjustmentState.finishAdjustment();
        }

        setEditDialogOpen(false);
        setEditTarget(null);
    }, []);

    const {
        data: templatesState,
        isPending: statePending,
        isError: stateLoadError,
        refetch: refetchState
    } = useCleaningTemplatesStateQuery();

    const {
        mutate: sendAction,
        isPending: actionPending
    } = useCleaningTemplatesMutation({
        onError: (error) => {
            enqueueSnackbar(`Cleaning template action failed: ${extractCleaningTemplatesErrorMessage(error)}`, {
                variant: "error"
            });
        },
        onSuccess: (_data, command: CleaningTemplatesAction) => {
            switch (command.action) {
                case "execute": {
                    const label = templatesState?.templates.find(t => t.id === command.id)?.label ?? command.id;
                    enqueueSnackbar(`Started template "${label}"`, {variant: "success"});
                    break;
                }
                case "rename":
                    setRenameTarget(null);
                    break;
                case "delete":
                    setDeleteTarget(null);
                    break;
                case "save":
                    break;
            }
        }
    });

    const templates = templatesState?.templates ?? [];

    const handleExecute = React.useCallback((template: CleaningTemplate) => {
        if (!template.id) {
            return;
        }

        sendAction({action: "execute", id: template.id});
    }, [sendAction]);

    const handleRenameOpen = React.useCallback((template: CleaningTemplate) => {
        setRenameTarget(template);
        setRenameLabel(template.label);
    }, []);

    const handleRenameSave = React.useCallback(() => {
        const id = renameTarget?.id;
        const label = renameLabel.trim();

        if (!id || label.length === 0 || label.length > 24) {
            return;
        }

        sendAction({action: "rename", id: id, label: label});
    }, [renameTarget, renameLabel, sendAction]);

    const handleDeleteAccept = React.useCallback(() => {
        const id = deleteTarget?.id;

        if (!id) {
            return;
        }

        sendAction({action: "delete", id: id});
    }, [deleteTarget, sendAction]);

    let body: React.ReactNode;
    if (stateLoadError) {
        body = (
            <Box px={1} py={1}>
                <Typography color="error">Error loading cleaning templates</Typography>
                <Box m={1}/>
                <Button color="primary" variant="contained" onClick={() => refetchState()}>
                    Retry
                </Button>
            </Box>
        );
    } else if (templates.length === 0) {
        body = (
            <Typography variant="body2" color="text.secondary" sx={{px: 1, py: 1}}>
                No cleaning templates saved yet. Use &quot;Save as template&quot; in the segment or zone
                actions on the map or in the basic controls.
            </Typography>
        );
    } else {
        body = (
            <List disablePadding>
                {templates.map(template => (
                    <ListItem
                        key={template.id}
                        disableGutters
                        secondaryAction={
                            <Box sx={{display: "flex"}}>
                                <IconButton
                                    aria-label={`Execute ${template.label}`}
                                    title="Execute"
                                    disabled={actionPending || !template.id}
                                    onClick={() => handleExecute(template)}
                                >
                                    <ExecuteIcon/>
                                </IconButton>
                                <IconButton
                                    aria-label={`Rename ${template.label}`}
                                    title="Rename"
                                    disabled={actionPending || !template.id}
                                    onClick={() => handleRenameOpen(template)}
                                >
                                    <RenameIcon/>
                                </IconButton>
                                <IconButton
                                    aria-label={`Edit ${template.label}`}
                                    title="Edit"
                                    disabled={actionPending || !template.id}
                                    onClick={() => handleEditOpen(template)}
                                >
                                    <EditTemplateIcon/>
                                </IconButton>
                                <IconButton
                                    aria-label={`Delete ${template.label}`}
                                    title="Delete"
                                    disabled={actionPending || !template.id}
                                    onClick={() => setDeleteTarget(template)}
                                >
                                    <DeleteIcon/>
                                </IconButton>
                            </Box>
                        }
                    >
                        <ListItemText
                            primary={template.label}
                            secondary={describeTemplate(template)}
                        />
                    </ListItem>
                ))}
            </List>
        );
    }

    return (
        <>
            <ControlsCard title="Quick access" icon={BoltIcon} pending={actionPending} isLoading={statePending}>
                {body}
            </ControlsCard>

            <Dialog
                open={renameTarget !== null}
                onClose={() => setRenameTarget(null)}
                fullWidth
                maxWidth="xs"
            >
                <DialogTitle>Rename template</DialogTitle>
                <DialogContent>
                    <TextField
                        autoFocus
                        fullWidth
                        label="Template name"
                        value={renameLabel}
                        onChange={event => setRenameLabel(event.target.value)}
                        slotProps={{htmlInput: {maxLength: 24}}}
                        helperText={`${renameLabel.trim().length}/24 characters`}
                        error={renameLabel.trim().length > 24}
                        sx={{mt: 1}}
                    />
                </DialogContent>
                <DialogActions>
                    <Button onClick={() => setRenameTarget(null)}>Cancel</Button>
                    <Button
                        onClick={handleRenameSave}
                        disabled={renameLabel.trim().length === 0 || renameLabel.trim().length > 24 || actionPending}
                        variant="contained"
                    >
                        Rename
                    </Button>
                </DialogActions>
            </Dialog>

            <ConfirmationDialog
                title={`Delete template "${deleteTarget?.label ?? ""}"?`}
                text="This cannot be undone."
                open={deleteTarget !== null}
                onClose={() => setDeleteTarget(null)}
                onAccept={handleDeleteAccept}
            />

            <SaveCleaningTemplateDialog
                open={editDialogOpen && editTarget !== null}
                onClose={handleEditDialogClose}
                editTemplate={editTarget ?? undefined}
                actionType={editTarget?.action.type ?? "full_cleanup"}
                actionParams={editTarget?.action.params ?? {}}
            />
        </>
    );
};

export default CleaningTemplatesCard;
