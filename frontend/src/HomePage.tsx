import {Box, Divider, Grid2, styled} from "@mui/material";
import ControlsBody from "./controls";
import {useIsMobileView} from "./hooks";
import {FullHeightGrid} from "./components/FullHeightGrid";
import LiveMapPage from "./map/LiveMapPage";
import MobileControls from "./controls/MobileControls";
import React from "react";
import {useTemplateAdjustment} from "./map/templateAdjustmentStore";

const ScrollableGrid = styled(Grid2)({
    overflow: "auto",
});

const HomePage = (): React.ReactElement => {
    const mobileView = useIsMobileView();
    const [mobileControlsOpen, setMobileControlsOpen] = React.useState(false);

    const adjustmentPhase = useTemplateAdjustment(state => state.phase);
    const adjustmentTemplateId = useTemplateAdjustment(state => state.templateId);

    /*
        Template adjustment: on mobile the controls sheet covers the map.
        While the user adjusts a template's area on the map (phase "map"), close the
        sheet so the map is visible. When the user returns to the edit dialog
        (phase "modal" with an active session), open the sheet again.
     */
    React.useEffect(() => {
        if (!mobileView) {
            return;
        }

        if (adjustmentPhase === "map") {
            setMobileControlsOpen(false);
        } else if (adjustmentPhase === "modal" && adjustmentTemplateId !== null) {
            setMobileControlsOpen(true);
        }
    }, [adjustmentPhase, adjustmentTemplateId, mobileView]);

    if (mobileView) {
        return (
            <Box sx={{
                height: "100%",
                width: "100%",
                overflow: "hidden"
            }}>
                <Box sx={{
                    height: "calc(100% - 68px)",
                    display: mobileControlsOpen ? "none" : "inherit"
                }}>
                    <LiveMapPage/>
                </Box>
                <Box sx={{
                    height: "5%",
                    display: mobileControlsOpen ? "inherit" : "none"
                }}>
                    &nbsp;
                </Box>

                <MobileControls
                    open={mobileControlsOpen}
                    setOpen={setMobileControlsOpen}
                />
            </Box>
        );
    }

    return (
        <FullHeightGrid container direction="row" justifyContent="space-evenly">
            <Grid2 size="grow">
                <LiveMapPage/>
            </Grid2>
            <Divider orientation="vertical"/>
            <ScrollableGrid size={{sm:4, md: 4, lg: 4, xl: 3}}>
                <Box m={1}>
                    <ControlsBody/>
                </Box>
            </ScrollableGrid>
        </FullHeightGrid>
    );
};

export default HomePage;
