import React, {FunctionComponent} from "react";
import {
    Box,
    Divider,
    FormControl,
    Grid2,
    MenuItem,
    Paper,
    Select,
    SelectChangeEvent,
    Typography
} from "@mui/material";
import {
    Capability,
    FirmwareSettingsCapability,
    Quirk,
    useQuirksQuery,
    useSetQuirkValueMutation
} from "../../api";

import {QuirksHelp} from "./res/QuirksHelp";
import {Science as ExperimentalSettingsIcon, Star as QuirksIcon} from "@mui/icons-material";
import PaperContainer from "../../components/PaperContainer";
import DetailPageHeaderRow from "../../components/DetailPageHeaderRow";

const QuirkControl: FunctionComponent<{
    quirk: Quirk,
    capability: FirmwareSettingsCapability,
    style?: React.CSSProperties
}> = (props) => {
    const {mutate: setQuirkValue, isPending: quirkValueSetting} = useSetQuirkValueMutation(props.capability);
    const unavailable = !props.quirk.options.includes(props.quirk.value);
    const handleChange = React.useCallback(
        (event: SelectChangeEvent<string>) => {
            setQuirkValue({
                id: props.quirk.id,
                value: event.target.value
            });
        },
        [props.quirk.id, setQuirkValue]
    );


    return (
        <Grid2
            style={props.style}
            sx={{
                width: {
                    "xs": "100%",
                    "sm": "60%"
                },
                marginLeft: "auto",
                marginRight: "auto"
            }}
        >
            <Paper
                sx={{
                    boxShadow: 3,
                    padding: "1rem"
                }}
            >
                <FormControl
                    variant="standard"
                    style={{
                        width: "100%"
                    }}
                >
                    <Typography variant="body1" sx={{mb: 0}}>
                        {props.quirk.title}
                    </Typography>
                    <Divider sx={{mt: 1}} style={{marginBottom: "1rem"}}/>
                    <Select
                        id={props.quirk.id + "-select"}
                        value={unavailable ? "" : props.quirk.value}
                        onChange={handleChange}
                        disabled={quirkValueSetting || unavailable}
                        displayEmpty
                        inputProps={{"aria-label": props.quirk.title}}
                    >
                        {unavailable && <MenuItem value="" disabled>Unavailable on this firmware</MenuItem>}
                        {
                            props.quirk.options.map((o, i) => {
                                return (
                                    <MenuItem
                                        value={o}
                                        key={`${o}_${i}`}
                                    >
                                        {o}
                                    </MenuItem>
                                );
                            })
                        }
                    </Select>
                    <Typography
                        variant="body2"
                        sx={{mb: 1}}
                        style={{marginTop: "1rem"}}
                    >
                        {props.quirk.description}
                    </Typography>
                </FormControl>
            </Paper>
        </Grid2>
    );
};

const Quirks: FunctionComponent<{capability?: FirmwareSettingsCapability}> = ({capability = Capability.Quirks}) => {
    const experimental = capability === Capability.ExperimentalSettings;
    const {
        data: quirks,
        isError: quirksLoadingError,
        isPending: quirksPending,
        isFetching: quirksFetching,
        refetch: refetchQuirks
    } = useQuirksQuery(capability);

    const quirksContent = React.useMemo(() => {
        if (quirksLoadingError) {
            return (
                <Typography color="error" style={{textAlign: "center"}}>
                    {experimental ? "Error loading experimental settings." : "Error loading quirks."}
                </Typography>
            );
        }

        if (!quirksPending && (!quirks || (Array.isArray(quirks) && quirks.length === 0))) {
            return (
                <Typography style={{textAlign: "center"}}>
                    {experimental ? "No experimental settings available." : "No quirks. You might want to reload"}
                </Typography>
            );
        }

        if (!quirks) {
            return;
        }


        const sortedQuirks = [...quirks].sort((qA, qB) => {
            return qA.title.localeCompare(qB.title);
        });

        return (
            <>
                {
                    sortedQuirks.map((quirk, i) => {
                        return <QuirkControl
                            quirk={quirk}
                            capability={capability}
                            key={quirk.id}
                            style={i === quirks.length -1 ? {} : {paddingBottom: "1rem"}}
                        />;
                    })
                }
            </>
        );


    }, [capability, experimental, quirksLoadingError, quirksPending, quirks]);


    return (
        <PaperContainer>
            <Grid2 container direction="row">
                <Box style={{width: "100%"}}>
                    <DetailPageHeaderRow
                        title={experimental ? "Experimental" : "Quirks"}
                        icon={experimental ? <ExperimentalSettingsIcon/> : <QuirksIcon/>}
                        helpText={experimental ?
                            "These settings depend on the Dreame firmware. Test the obstacle retry option separately from CleanGenius." :
                            QuirksHelp}
                        onRefreshClick={() => {
                            refetchQuirks().catch(() => {
                                /* intentional */
                            });
                        }}
                        isRefreshing={quirksFetching}
                    />

                    <Grid2 container direction="column" style={{marginTop: "1rem"}}>
                        {quirksContent}
                    </Grid2>
                </Box>
            </Grid2>
        </PaperContainer>
    );
};

export default Quirks;
