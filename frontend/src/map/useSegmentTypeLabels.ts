import React from "react";
import {Capability, useMapSegmentTypePropertiesQuery, useQuirksQuery} from "../api";
import {useCapabilitiesSupported} from "../CapabilitiesProvider";

/**
 * Returns a mapping of vendor-specific segment type codes to display labels
 * when the experimental "Room type management" toggle is enabled and the robot
 * supports the MapSegmentTypeCapability. Returns undefined otherwise, which
 * hides the room type labels on the map.
 */
export const useSegmentTypeLabels = (): Record<number, string> | undefined => {
    const [mapSegmentTypeCapabilitySupported] = useCapabilitiesSupported(Capability.MapSegmentType);
    const {data: experimentalQuirks} = useQuirksQuery(Capability.ExperimentalSettings);

    const roomTypeManagementEnabled = experimentalQuirks?.find(quirk => quirk.id === "room-type-management")?.value === "on";
    const enabled = roomTypeManagementEnabled && mapSegmentTypeCapabilitySupported;

    const {data: typeProperties} = useMapSegmentTypePropertiesQuery(enabled);

    return React.useMemo(() => {
        if (!enabled || !typeProperties) {
            return undefined;
        }

        const labels: Record<number, string> = {};
        for (const supportedType of typeProperties.supportedTypes) {
            labels[supportedType.value] = supportedType.label;
        }

        return labels;
    }, [enabled, typeProperties]);
};
