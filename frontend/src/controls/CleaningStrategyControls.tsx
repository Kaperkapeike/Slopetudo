import React from "react";
import {
    Accordion,
    AccordionDetails,
    AccordionSummary,
    Box,
    Grid2,
    MenuItem,
    Paper,
    Stack,
    TextField,
    Typography,
} from "@mui/material";
import {ExpandMore} from "@mui/icons-material";
import {Quirk, SetQuirkValueCommand} from "../api";

export const CLEAN_GENIUS_ID = "clean-genius-strategy";
const CLEAN_GENIUS_ORDER_ID = "clean-genius-order";

interface CleaningStrategyControlsProps {
    settings?: Quirk[];
    disabled: boolean;
    setSetting: (command: SetQuirkValueCommand) => void;
}

const strategyLabels: Record<string, string> = {
    off: "Manual",
    routine: "CleanGenius Routine",
    deep: "CleanGenius Deep",
};

const optionLabel = (setting: Quirk, value: string): string => {
    return setting.id === CLEAN_GENIUS_ID ? strategyLabels[value] : value[0].toUpperCase() + value.slice(1);
};

const CleaningStrategyControls = ({
    settings, disabled, setSetting,
}: CleaningStrategyControlsProps): React.ReactElement => {
    const strategy = settings?.find(setting => setting.id === CLEAN_GENIUS_ID);
    const order = settings?.find(setting => setting.id === CLEAN_GENIUS_ORDER_ID);
    const cleanGenius = strategy?.value === "routine" || strategy?.value === "deep";
    const cleanGeniusOptions = settings?.filter(setting => {
        return setting.id !== CLEAN_GENIUS_ID && setting.id !== CLEAN_GENIUS_ORDER_ID;
    });

    const settingControl = (setting: Quirk): React.ReactElement => {
        const available = setting.options.includes(setting.value);

        return (
            <TextField
                key={setting.id}
                select
                label={setting.title}
                value={available ? setting.value : ""}
                disabled={disabled || !available}
                helperText={available ? undefined : "Unavailable on this firmware"}
                onChange={event => {
                    setSetting({id: setting.id, value: event.target.value});
                }}
                fullWidth
                size="small"
            >
                {!available && <MenuItem value="" disabled>Unavailable</MenuItem>}
                {setting.options.map(value => (
                    <MenuItem key={value} value={value}>{optionLabel(setting, value)}</MenuItem>
                ))}
            </TextField>
        );
    };

    return (
        <Grid2>
            <Paper>
                <Box p={1.5}>
                    {strategy &&
                        <Stack spacing={1.5}>
                            {settingControl(strategy)}
                            {cleanGenius &&
                                <>
                                    {order && settingControl(order)}
                                    <Typography variant="body2" color="text.secondary">
                                        CleanGenius controls suction, water level and room settings.
                                    </Typography>
                                    {cleanGeniusOptions && cleanGeniusOptions.length > 0 &&
                                        <Accordion disableGutters elevation={0}>
                                            <AccordionSummary expandIcon={<ExpandMore/>}>CleanGenius options</AccordionSummary>
                                            <AccordionDetails>
                                                <Stack spacing={1.5}>
                                                    {cleanGeniusOptions.map(settingControl)}
                                                </Stack>
                                            </AccordionDetails>
                                        </Accordion>
                                    }
                                </>
                            }
                        </Stack>
                    }
                </Box>
            </Paper>
        </Grid2>
    );
};

export default CleaningStrategyControls;
