import {
    useMapSnapshotsQuery,
    useMapSnapshotCreateMutation,
    useMapSnapshotRestoreMutation,
} from "../api";
import React from "react";
import {Box, CircularProgress, Typography} from "@mui/material";
import {
    Save as SaveIcon,
    Restore as RestoreIcon,
    Refresh as RefreshIcon,
} from "@mui/icons-material";
import {ButtonListMenuItem} from "../components/list_menu/ButtonListMenuItem";
import {SpacerListMenuItem} from "../components/list_menu/SpacerListMenuItem";
import ConfirmationDialog from "../components/ConfirmationDialog";

const SnapshotActions = (props: {editor?: boolean, onRestoreSuccess?: () => void}): React.ReactElement => {
    const {editor, onRestoreSuccess} = props;
    const {
        data: snapshots,
        isPending: snapshotsPending,
        isError: snapshotsError,
        refetch: refetchSnapshots,
    } = useMapSnapshotsQuery();

    const {
        mutate: createSnapshot,
        isPending: snapshotCreating,
    } = useMapSnapshotCreateMutation();

    const {
        mutate: restoreSnapshot,
        isPending: snapshotRestoring,
    } = useMapSnapshotRestoreMutation({onSuccess: onRestoreSuccess});

    const [restoreDialogOpen, setRestoreDialogOpen] = React.useState(false);
    const [selectedSnapshotId, setSelectedSnapshotId] = React.useState<string | null>(null);

    const handleRestoreClick = (id: string) => {
        setSelectedSnapshotId(id);
        setRestoreDialogOpen(true);
    };

    const handleRestoreConfirm = () => {
        if (selectedSnapshotId) {
            restoreSnapshot(selectedSnapshotId);
        }
        setRestoreDialogOpen(false);
        setSelectedSnapshotId(null);
    };

    if (snapshotsError) {
        return (
            <ButtonListMenuItem
                primaryLabel={editor ? "Kartenstände" : "Map Snapshots"}
                secondaryLabel={editor ? "Kartenstände konnten nicht geladen werden" : "Error loading snapshots"}
                icon={<RefreshIcon/>}
                buttonLabel={editor ? "Erneut laden" : "Retry"}
                action={() => refetchSnapshots()}
                actionLoading={snapshotsPending}
            />
        );
    }

    return (
        <>
            <ButtonListMenuItem
                primaryLabel={editor ? "Aktuellen Kartenstand sichern" : "Create Map Snapshot"}
                secondaryLabel={editor ? "" : "Backup the current map to the robot's filesystem"}
                icon={<SaveIcon/>}
                buttonLabel={editor ? "Sichern" : "Create"}
                action={() => createSnapshot()}
                actionLoading={snapshotCreating}
            />

            {snapshotsPending && (
                <Box display="flex" justifyContent="center" p={1}>
                    <CircularProgress size={24}/>
                </Box>
            )}

            {snapshots && snapshots.length > 0 && (
                <>
                    <SpacerListMenuItem/>
                    <Box px={2} py={1}>
                        <Typography variant="subtitle2" color="textSecondary">
                            {editor ? "Gesicherte Stände" : "Available Snapshots"} ({snapshots.length})
                        </Typography>
                    </Box>
                    {snapshots.map(snapshot => (
                        <ButtonListMenuItem
                            key={snapshot.id}
                            primaryLabel={editor && snapshot.timestamp ? new Date(snapshot.timestamp).toLocaleString() : snapshot.id}
                            secondaryLabel={editor ? "" : (snapshot.timestamp ?
                                new Date(snapshot.timestamp).toLocaleString() : "Unknown date")}
                            icon={<RestoreIcon/>}
                            buttonLabel={editor ? "Wiederherstellen" : "Restore"}
                            buttonColor="warning"
                            action={() => handleRestoreClick(snapshot.id)}
                            actionLoading={snapshotRestoring}
                        />
                    ))}
                </>
            )}

            {snapshots && snapshots.length === 0 && !snapshotsPending && (
                <Box px={2} py={1}>
                    <Typography variant="caption" color="textSecondary">
                        {editor ? "Noch keine gesicherten Kartenstände." : "No snapshots available. Create one first."}
                    </Typography>
                </Box>
            )}

            <ConfirmationDialog
                title={editor ? "Kartenstand wiederherstellen?" : "Restore map snapshot?"}
                text={editor ? "Der gesicherte Kartenstand wird zurückgeschrieben. Damit die Firmware ihn einliest, ist ein Neustart erforderlich." : (
                    <>
                        Do you really want to restore snapshot <strong>{selectedSnapshotId}</strong>?<br/>
                        <br/>
                        <strong>Warning:</strong> A robot reboot is required after restore
                        for the firmware to reload the map. The current map will be replaced.
                    </>
                )}
                open={restoreDialogOpen}
                onClose={() => {
                    setRestoreDialogOpen(false);
                    setSelectedSnapshotId(null);
                }}
                onAccept={handleRestoreConfirm}
            />
        </>
    );
};

export default SnapshotActions;
