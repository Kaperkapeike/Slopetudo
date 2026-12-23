import {create} from "zustand";
import {CleaningTemplate, Zone} from "../api/types";

export type TemplateAdjustmentActionType = "segment_cleanup" | "zone_cleanup";

export interface TemplateAdjustmentMapSelection {
    segment_ids?: Array<string>;
    zones?: Array<Zone>; // coordinates in cm
}

interface TemplateAdjustmentState {
    /**
     * "idle":  no adjustment session active (normal state)
     * "map":   the user is adjusting the area selection on the map
     * "modal": the user returned from the map; the edit dialog should reopen with the draft values
     */
    phase: "idle" | "map" | "modal";
    /** Monotonically increasing id, incremented on every startAdjustment (detects re-adjusts) */
    sessionId: number;
    templateId: string | null;
    actionType: TemplateAdjustmentActionType | null;
    /**
     * The complete dialog draft (built exactly like the save payload) captured when
     * the adjustment starts. Preserves the whole dialog state (name, quirks, presets,
     * clean route, toggles, action params) across the dialog -> map -> dialog roundtrip.
     */
    draftTemplate: CleaningTemplate | null;
    /**
     * The area selection as adjusted on the map. Only set by applySelection;
     * null while the user has not applied a map selection (e.g. on cancel),
     * in which case the selection from draftTemplate is restored unchanged.
     */
    draftSegmentIds: Array<string> | null;
    draftZones: Array<Zone> | null;
}

interface TemplateAdjustmentStore extends TemplateAdjustmentState {
    startAdjustment: (templateId: string, actionType: TemplateAdjustmentActionType, draftTemplate: CleaningTemplate) => void;
    applySelection: (selection: TemplateAdjustmentMapSelection) => void;
    cancelAdjustment: () => void;
    finishAdjustment: () => void;
}

/**
 * Global store coordinating the "adjust template area on the map" flow.
 *
 * Flow: edit dialog -> startAdjustment (phase "map", draftTemplate captured, LiveMap
 *       preloads the selection from it)
 *       -> user edits on the map -> applySelection (phase "modal", map drafts set)
 *       or cancelAdjustment (phase "modal", map drafts stay null)
 *       -> edit dialog reopens with the merged draft
 *       -> save or finishAdjustment (phase "idle", everything cleared)
 */
export const useTemplateAdjustment = create<TemplateAdjustmentStore>()((set) => {
    return {
        phase: "idle",
        sessionId: 0,
        templateId: null,
        actionType: null,
        draftTemplate: null,
        draftSegmentIds: null,
        draftZones: null,

        startAdjustment: (templateId, actionType, draftTemplate) => {
            set((state) => {
                return {
                    phase: "map",
                    sessionId: state.sessionId + 1,
                    templateId: templateId,
                    actionType: actionType,
                    draftTemplate: draftTemplate,
                    draftSegmentIds: null,
                    draftZones: null
                };
            });
        },

        applySelection: (selection) => {
            set((state) => {
                return {
                    phase: "modal",
                    draftSegmentIds: selection.segment_ids !== undefined ? selection.segment_ids : state.draftSegmentIds,
                    draftZones: selection.zones !== undefined ? selection.zones : state.draftZones
                };
            });
        },

        cancelAdjustment: () => {
            // Back to the dialog without applying a map selection:
            // the map drafts stay null, so the draft template is restored unchanged
            set({phase: "modal"});
        },

        finishAdjustment: () => {
            set({
                phase: "idle",
                templateId: null,
                actionType: null,
                draftTemplate: null,
                draftSegmentIds: null,
                draftZones: null
            });
        }
    };
});
