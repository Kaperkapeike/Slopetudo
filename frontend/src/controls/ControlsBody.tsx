import {Grid2} from "@mui/material";
import {
    AppRegistration as OperationModeIcon,
} from "@mui/icons-material";
import {
    Capability,
    useQuirksQuery,
    useRobotInformationQuery,
    useRobotStatusQuery,
    useSetQuirkValueMutation,
} from "../api";
import {useCapabilitiesSupported} from "../CapabilitiesProvider";
import BasicControls from "./BasicControls";
import CleaningTemplatesCard from "./CleaningTemplatesCard";
import CleaningStrategyControls, {CLEAN_GENIUS_ID} from "./CleaningStrategyControls";
import PresetSelectionControl from "./PresetSelection";
import RobotStatus from "./RobotStatus";
import Dock from "./Dock";
import CleaningOptions from "./CleaningOptions";
import CurrentStatistics from "./CurrentStatistics";
import Attachments from "./Attachments";
import {FanSpeedMediumIcon, WaterGradeLowIcon} from "../components/CustomIcons";
import React from "react";


const ControlsBody = (): React.ReactElement => {
    const [
        basicControls,
        fanSpeed,
        waterControl,
        operationMode,
        triggerEmptySupported,
        mopDockCleanTriggerSupported,
        mopDockDryTriggerSupported,
        currentStatistics,
        cleaningStrategySupported,
        cleaningTemplatesSupported,
    ] = useCapabilitiesSupported(
        Capability.BasicControl,
        Capability.FanSpeedControl,
        Capability.WaterUsageControl,
        Capability.OperationModeControl,
        Capability.AutoEmptyDockManualTrigger,
        Capability.MopDockCleanManualTrigger,
        Capability.MopDockDryManualTrigger,
        Capability.CurrentStatistics,
        Capability.CleaningStrategy,
        Capability.CleaningTemplates
    );

    const {
        data: robotInformation,
    } = useRobotInformationQuery();
    const {data: status} = useRobotStatusQuery();
    const strategyQuery = useQuirksQuery(Capability.CleaningStrategy, cleaningStrategySupported);
    const strategyMutation = useSetQuirkValueMutation(Capability.CleaningStrategy);
    const showCleaningStrategy = cleaningStrategySupported && (strategyQuery.data?.length ?? 0) > 0;
    const selectedStrategy = strategyQuery.data?.find(setting => setting.id === CLEAN_GENIUS_ID)?.value;
    const cleanGeniusActive = selectedStrategy === "routine" || selectedStrategy === "deep";
    const canEditStrategy = (status?.value === "idle" || status?.value === "docked") && status.flag !== "resumable";
    const manualSettingsDisabled = showCleaningStrategy && (cleanGeniusActive || strategyMutation.isPending);


    return (
        <Grid2 container spacing={1.5} direction="column" sx={{userSelect: "none"}}>
            {showCleaningStrategy &&
                <CleaningStrategyControls
                    settings={strategyQuery.data}
                    disabled={!canEditStrategy || strategyMutation.isPending}
                    setSetting={strategyMutation.mutate}
                />
            }
            {basicControls && <BasicControls startDisabled={strategyMutation.isPending} />}
            {cleaningTemplatesSupported && <CleaningTemplatesCard/>}

            <RobotStatus />

            {operationMode && (
                <PresetSelectionControl
                    capability={Capability.OperationModeControl}
                    label="Mode"
                    disabled={manualSettingsDisabled}
                    icon={
                        <OperationModeIcon
                            fontSize="small"
                        />
                    }
                />
            )}

            {fanSpeed && (
                <PresetSelectionControl
                    capability={Capability.FanSpeedControl}
                    label="Fan"
                    disabled={manualSettingsDisabled}
                    icon={
                        <FanSpeedMediumIcon
                            fontSize="small"
                        />
                    }
                />
            )}
            {waterControl && (
                <PresetSelectionControl
                    capability={Capability.WaterUsageControl}
                    label="Water"
                    disabled={manualSettingsDisabled}
                    icon={<WaterGradeLowIcon fontSize="small" />}
                />
            )}

            {
                (triggerEmptySupported || mopDockCleanTriggerSupported || mopDockDryTriggerSupported) &&

                <Dock/>
            }

            <CleaningOptions/>

            {
                robotInformation &&
                robotInformation.modelDetails.supportedAttachments.length > 0 &&

                <Attachments/>
            }

            {currentStatistics && <CurrentStatistics/>}
        </Grid2>
    );
};

export default ControlsBody;
