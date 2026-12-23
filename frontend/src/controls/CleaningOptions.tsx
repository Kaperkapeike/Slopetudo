import React from "react";
import {Button, Dialog, DialogActions, DialogContent, DialogTitle, List, Stack} from "@mui/material";
import {LayersClear, Settings, Shield, WaterDrop} from "@mui/icons-material";
import {Capability, Quirk, useQuirksQuery, useSetQuirkValueMutation} from "../api";
import {useCapabilitiesSupported} from "../CapabilitiesProvider";
import {ToggleSwitchListMenuItem} from "../components/list_menu/ToggleSwitchListMenuItem";
import {
    CleanRouteOption,
    CollisionAvoidantNavigationOption,
    ObstacleAvoidanceOption,
    PetObstacleAvoidanceOption
} from "../robot/capabilities/NavigationOptions";
import ControlsCard from "./ControlsCard";

const DETACH_MOPS = "4a52e16b-3c73-479d-b308-7f0bbdde0884";
const PRE_WET_MOPS = "66adac0f-0a16-4049-b6ac-080ef702bb39";

interface MopOptionProps {
    quirk: Quirk;
    onValue: string;
    offValue: string;
    description: string;
    icon: React.ReactElement;
}

const MopOption = ({quirk, onValue, offValue, description, icon}: MopOptionProps) => {
    const {mutate, isPending} = useSetQuirkValueMutation(Capability.Quirks);
    const available = quirk.value === onValue || quirk.value === offValue;

    return (
        <ToggleSwitchListMenuItem
            primaryLabel={quirk.title}
            secondaryLabel={description}
            value={quirk.value === onValue}
            setValue={enabled => mutate({id: quirk.id, value: enabled ? onValue : offValue})}
            disabled={!available || isPending}
            loadError={!available}
            icon={icon}
        />
    );
};

const CleaningOptions = (): React.ReactElement | null => {
    const [collisionAvoidance, obstacles, petObstacles, routes, quirks] = useCapabilitiesSupported(
        Capability.CollisionAvoidantNavigation,
        Capability.ObstacleAvoidanceControl,
        Capability.PetObstacleAvoidanceControl,
        Capability.CleanRouteControl,
        Capability.Quirks
    );
    const {data: settings} = useQuirksQuery(Capability.Quirks, quirks);
    const detachMops = settings?.find(quirk => quirk.id === DETACH_MOPS);
    const preWetMops = settings?.find(quirk => quirk.id === PRE_WET_MOPS);
    const hasObstacleSettings = collisionAvoidance || obstacles || petObstacles;
    const [obstacleDialogOpen, setObstacleDialogOpen] = React.useState(false);
    const titleId = React.useId();

    if (!hasObstacleSettings && !routes && !detachMops && !preWetMops) {
        return null;
    }

    return (
        <ControlsCard title="Cleaning options" icon={Settings}>
            <Stack spacing={0.5}>
                {hasObstacleSettings && (
                    <Button
                        fullWidth
                        color="inherit"
                        variant="outlined"
                        startIcon={<Shield/>}
                        aria-haspopup="dialog"
                        onClick={() => setObstacleDialogOpen(true)}
                    >
                        Obstacle avoidance
                    </Button>
                )}
                {(detachMops || preWetMops || routes) && (
                    <List disablePadding>
                        {detachMops && (
                            <MopOption
                                quirk={detachMops}
                                onValue="on"
                                offValue="off"
                                description="Leave the mop pads at the dock when vacuuming only."
                                icon={<LayersClear/>}
                            />
                        )}
                        {preWetMops && (
                            <MopOption
                                quirk={preWetMops}
                                onValue="Wet"
                                offValue="Dry"
                                description="Wet the mop pads before cleaning."
                                icon={<WaterDrop/>}
                            />
                        )}
                        {routes && <CleanRouteOption/>}
                    </List>
                )}
            </Stack>
            <Dialog
                open={obstacleDialogOpen}
                onClose={() => setObstacleDialogOpen(false)}
                aria-labelledby={titleId}
                fullWidth
                maxWidth="xs"
            >
                <DialogTitle id={titleId}>Obstacle avoidance</DialogTitle>
                <DialogContent dividers sx={{px: 0}}>
                    <List disablePadding>
                        {collisionAvoidance && <CollisionAvoidantNavigationOption/>}
                        {obstacles && <ObstacleAvoidanceOption/>}
                        {petObstacles && <PetObstacleAvoidanceOption/>}
                    </List>
                </DialogContent>
                <DialogActions>
                    <Button onClick={() => setObstacleDialogOpen(false)}>Close</Button>
                </DialogActions>
            </Dialog>
        </ControlsCard>
    );
};

export default CleaningOptions;
