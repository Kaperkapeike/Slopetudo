import React from "react";
import {
    Alert, Box, Button, Dialog, DialogActions, DialogContent, DialogTitle, MenuItem, Slider, Stack, TextField, Typography
} from "@mui/material";
import {RoomCleaningProfile} from "../../../api";

const suctionOptions = ["Low", "Medium", "High", "Max"];
const modeOptions = ["Vacuum", "Mop", "Vacuum and mop"];
const wetnessMax = 32;

interface RoomSettingsDialogProps {
    label: string;
    name: string;
    type: number | undefined;
    supportedTypes: Array<{value: number, label: string}>;
    profile?: RoomCleaningProfile;
    disabled: boolean;
    nameDisabled: boolean;
    onClose: () => void;
    onName: (name: string) => void;
    onType: (type: number) => void;
    onProfile: (profile: RoomCleaningProfile) => void;
}

const RoomSettingsDialog = ({
    label, name, type, supportedTypes, profile, disabled, nameDisabled, onClose, onName, onType, onProfile
}: RoomSettingsDialogProps) => {
    const wetnessLabelId = React.useId();
    return (
        <Dialog open onClose={onClose} fullWidth maxWidth="sm">
            <DialogTitle>Room settings · {label}</DialogTitle>
            <DialogContent>
                <Stack spacing={2} sx={{pt: 1}}>
                    <TextField label="Room name" value={name} disabled={disabled || nameDisabled}
                        slotProps={{htmlInput: {maxLength: 64}}} onChange={event => onName(event.target.value)}/>
                    <TextField select label="Room type" value={supportedTypes.some(option => option.value === type) ? type : 0}
                        disabled={disabled} onChange={event => onType(Number(event.target.value))}>
                        <MenuItem value={0} disabled>Not set</MenuItem>
                        {supportedTypes.map(option => <MenuItem key={option.value} value={option.value}>{option.label}</MenuItem>)}
                    </TextField>
                    {profile ? <>
                        <Typography variant="subtitle1">Cleaning profile</Typography>
                        <Box sx={{display: "grid", gap: 2, gridTemplateColumns: {xs: "1fr", sm: "1fr 1fr 1.5fr"}}}>
                            <TextField select label="Suction" value={profile.suction} disabled={disabled}
                                onChange={event => onProfile({...profile, suction: Number(event.target.value)})}>
                                {suctionOptions.map((label, value) => <MenuItem key={value} value={value}>{label}</MenuItem>)}
                            </TextField>
                            <TextField select label="Passes" value={profile.repetitions} disabled={disabled}
                                onChange={event => onProfile({...profile, repetitions: Number(event.target.value)})}>
                                {[1, 2, 3].map(value => <MenuItem key={value} value={value}>{value}</MenuItem>)}
                            </TextField>
                            <TextField select label="Cleaning mode" value={profile.mode} disabled={disabled}
                                onChange={event => onProfile({...profile, mode: Number(event.target.value)})}>
                                {modeOptions.map((label, value) => <MenuItem key={value} value={value}>{label}</MenuItem>)}
                            </TextField>
                        </Box>
                        <Box sx={{px: 1}}>
                            <Stack direction="row" justifyContent="space-between">
                                <Typography id={wetnessLabelId} variant="body2">Mop wetness</Typography>
                                <Typography variant="body2" color="text.secondary">{profile.wetness} / {wetnessMax}</Typography>
                            </Stack>
                            <Slider aria-labelledby={wetnessLabelId} min={1} max={wetnessMax} step={1} value={profile.wetness}
                                valueLabelDisplay="auto" disabled={disabled}
                                onChange={(_, value) => {
                                    if (typeof value === "number") {
                                        onProfile({...profile, wetness: value});
                                    }
                                }}/>
                        </Box>
                    </> : <Alert severity="info">The robot has not reported a cleaning profile for this room.</Alert>}
                </Stack>
            </DialogContent>
            <DialogActions><Button onClick={onClose}>Close</Button></DialogActions>
        </Dialog>
    );
};

export default RoomSettingsDialog;
