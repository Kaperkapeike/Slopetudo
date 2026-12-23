import {Route} from "react-router";
import {Navigate, Routes} from "react-router-dom";
import MapManagement from "./MapManagement";
import EditMapPage from "../map/EditMapPage";
import CircularProgress from "@mui/material/CircularProgress";
import {useCapabilitiesSupported} from "../CapabilitiesProvider";
import {Capability, useDuststreamingConfigurationQuery, useQuirksQuery} from "../api";
import React from "react";
import RobotCoverageMapPage from "../map/RobotCoverageMapPage";
import SpectatorMapPage from "../map/SpectatorMapPage";

const PixelEditorPage = React.lazy(() => import("../map/PixelEditorPage"));

const OptionsRouter = (): React.ReactElement => {
    const [
        combinedVirtualRestrictionsCapabilitySupported,

        mapSegmentEditCapabilitySupported,
        mapSegmentRenameCapabilitySupported,

        mapAnnotationsCapabilitySupported,
        mapStainMarkerCapabilitySupported,
        mapPixelEditCapabilitySupported,

        duststreamingSupported,
    ] = useCapabilitiesSupported(
        Capability.CombinedVirtualRestrictions,

        Capability.MapSegmentEdit,
        Capability.MapSegmentRename,

        Capability.MapAnnotations,
        Capability.MapStainMarker,
        Capability.MapPixelEdit,

        Capability.Duststreaming
    );

    const {data: duststreamingConfiguration} = useDuststreamingConfigurationQuery({
        enabled: duststreamingSupported
    });
    const duststreamingPossible = duststreamingSupported && duststreamingConfiguration?.enabled !== false;

    const {data: experimentalQuirks} = useQuirksQuery(Capability.ExperimentalSettings);
    const stainMarkerSimulationEnabled = experimentalQuirks
        ?.find(q => q.id === "stain-marker-simulation")?.value === "on";

    return (
        <Routes>
            <Route path={""} element={<MapManagement />}/>

            {
                (mapSegmentEditCapabilitySupported || mapSegmentRenameCapabilitySupported) &&
                <Route
                    path={"segments"}
                    element={
                        <EditMapPage
                            mode={"segments"}
                        />
                    }
                />
            }
            {
                combinedVirtualRestrictionsCapabilitySupported &&
                <Route
                    path={"virtual_restrictions"}
                    element={
                        <EditMapPage
                            mode={"virtual_restrictions"}
                        />
                    }
                />
            }
            {
                mapAnnotationsCapabilitySupported &&
                <Route
                    path={"annotations"}
                    element={
                        <EditMapPage
                            mode={"annotations"}
                        />
                    }
                />
            }
            {
                mapPixelEditCapabilitySupported &&
                <Route
                    path={"pixel_edit"}
                    element={
                        <React.Suspense fallback={<CircularProgress aria-label="Karteneditor wird geladen"/>}>
                            <PixelEditorPage/>
                        </React.Suspense>
                    }
                />
            }

            {
                mapStainMarkerCapabilitySupported && stainMarkerSimulationEnabled &&
                <Route
                    path={"stain_markers"}
                    element={
                        <EditMapPage
                            mode={"stain_markers"}
                        />
                    }
                />
            }

            <Route path={"robot_coverage"} element={<RobotCoverageMapPage/>}/>

            <Route path={"spectator"} element={duststreamingPossible ? <SpectatorMapPage/> : <Navigate to="/" />}/>

            <Route path="*" element={<Navigate to="/" />} />
        </Routes>
    );
};

export default OptionsRouter;
