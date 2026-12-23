import {AttachmentStateAttributeType, DockComponentStateAttributeType} from "./RawRobotState";

export enum Capability {
    AutoEmptyDockAutoEmptyIntervalControl = "AutoEmptyDockAutoEmptyIntervalControlCapability",
    AutoEmptyDockAutoEmptyDurationControl = "AutoEmptyDockAutoEmptyDurationControlCapability",
    AutoEmptyDockManualTrigger = "AutoEmptyDockManualTriggerCapability",
    BasicControl = "BasicControlCapability",
    CarpetModeControl = "CarpetModeControlCapability",
    CarpetSensorModeControl = "CarpetSensorModeControlCapability",
    CameraLightControl = "CameraLightControlCapability",
    CleanRouteControl = "CleanRouteControlCapability",
    CollisionAvoidantNavigation = "CollisionAvoidantNavigationControlCapability",
    CombinedVirtualRestrictions = "CombinedVirtualRestrictionsCapability",
    ConsumableMonitoring = "ConsumableMonitoringCapability",
    CurrentStatistics = "CurrentStatisticsCapability",
    DoNotDisturb = "DoNotDisturbCapability",
    FanSpeedControl = "FanSpeedControlCapability",
    FloorMaterialDirectionAwareNavigationControl = "FloorMaterialDirectionAwareNavigationControlCapability",
    GoToLocation = "GoToLocationCapability",
    KeyLock = "KeyLockCapability",
    Locate = "LocateCapability",
    ManualControl = "ManualControlCapability",
    HighResolutionManualControl = "HighResolutionManualControlCapability",
    MapReset = "MapResetCapability",
    MapSegmentEdit = "MapSegmentEditCapability",
    MapSegmentRename = "MapSegmentRenameCapability",
    MapSegmentType = "MapSegmentTypeCapability",
    MapFurniture = "MapFurnitureCapability",
    MapCarpet = "MapCarpetCapability",
    MapStructureEdit = "MapStructureEditCapability",
    MapPixelEdit = "MapPixelEditCapability",
    MapStainMarker = "MapStainMarkerCapability",
    MapSegmentMaterialControl = "MapSegmentMaterialControlCapability",
    MapSegmentation = "MapSegmentationCapability",
    MapSnapshot = "MapSnapshotCapability",
    MappingPass = "MappingPassCapability",
    MopDockMopWashTemperatureControl = "MopDockMopWashTemperatureControlCapability",
    MopDockMopDryingTimeControl = "MopDockMopDryingTimeControlCapability",
    ObstacleAvoidanceControl = "ObstacleAvoidanceControlCapability",
    PetObstacleAvoidanceControl = "PetObstacleAvoidanceControlCapability",
    MopExtensionControl = "MopExtensionControlCapability",
    MopTwistControl = "MopTwistControlCapability",
    MopExtensionFurnitureLegHandlingControl = "MopExtensionFurnitureLegHandlingControlCapability",
    MopDockCleanManualTrigger = "MopDockCleanManualTriggerCapability",
    MopDockDryManualTrigger = "MopDockDryManualTriggerCapability",
    MopDockMopAutoDryingControl = "MopDockMopAutoDryingControlCapability",
    OperationModeControl = "OperationModeControlCapability",
    PersistentMapControl = "PersistentMapControlCapability",
    SpeakerTest = "SpeakerTestCapability",
    SpeakerVolumeControl = "SpeakerVolumeControlCapability",
    TotalStatistics = "TotalStatisticsCapability",
    VoicePackManagement = "VoicePackManagementCapability",
    WaterUsageControl = "WaterUsageControlCapability",
    WifiConfiguration = "WifiConfigurationCapability",
    WifiScan = "WifiScanCapability",
    ZoneCleaning = "ZoneCleaningCapability",
    Quirks = "QuirksCapability",
    ExperimentalSettings = "ExperimentalSettingsCapability",
    CleaningStrategy = "CleaningStrategyCapability",
    CleaningTemplates = "CleaningTemplatesCapability",
    ObstacleImages = "ObstacleImagesCapability",
    MapAnnotations = "MapAnnotationsCapability",
    Duststreaming = "DuststreamingCapability",
}

export type Point = {
    x: number;
    y: number;
};

export interface Zone {
    points: {
        pA: Point;
        pB: Point;
        pC: Point;
        pD: Point;
    };
}

export interface ZoneActionRequestParameters {
    zones: Zone[];
    iterations?: number;
}

export interface ZoneProperties {
    addToActiveCleaning?: boolean;
    zoneCount: {
        min: number;
        max: number;
    };
    iterationCount: {
        min: number;
        max: number;
    };
}

export interface MapSegmentationProperties {
    iterationCount: {
        min: number;
        max: number;
    };
    customOrderSupport: boolean;
    hideShowSupported: boolean;
}

export interface Segment {
    id: string;
    name?: string;
    type?: number;
    index?: number;
}

export interface RobotInformation {
    manufacturer: string;
    modelName: string;
    modelDetails: {
        supportedAttachments: Array<AttachmentStateAttributeType>;
        supportedDockComponents: Array<DockComponentStateAttributeType>;
    }
    implementation: string;
}

export interface ValetudoInformation {
    embedded: boolean;
    systemId: string;
    welcomeDialogDismissed: boolean;
}

export interface ValetudoVersion {
    release: string;
    commit: string;
}

export enum CPUUsageType {
    USER = "user",
    NICE = "nice",
    SYS = "sys",
    IDLE = "idle",
    IRQ = "irq"
}

export interface SystemHostInfo {
    hostname: string;
    arch: string;
    mem: {
        total: number;
        free: number;
        valetudo_current: number;
        valetudo_max: number;
    };
    uptime: number;
    load: {
        1: number;
        5: number;
        15: number;
    };
    cpus: Array<{
        usage: Record<CPUUsageType, number>
    }>
}

export interface SystemRuntimeInfo {
    uptime: number;
    argv: Array<string>;
    execArgv: Array<string>;
    execPath: string;
    uid: number;
    gid: number;
    pid: number;
    versions: Record<string, string>;
    env: Record<string, string>;
    phoenix: {
        canReincarnate: boolean;
        generation: number;
    }
}

export enum MapSegmentMaterial {
    Generic = "generic",
    Tile = "tile",
    Wood = "wood",
    WoodHorizontal = "wood_horizontal",
    WoodVertical = "wood_vertical",
    Carpet = "carpet",
    CarpetLow = "carpet_low",
    CarpetHigh = "carpet_high"
}


export interface MapSegmentationActionRequestParameters {
    segment_ids: string[];
    iterations?: number;
    customOrder?: boolean;
}

export interface MapSegmentEditJoinRequestParameters {
    segment_a_id: string;
    segment_b_id: string;
}

export interface MapSegmentEditSplitRequestParameters {
    segment_id: string;
    pA: Point;
    pB: Point;
}

export interface MapSegmentRenameRequestParameters {
    segment_id: string;
    name: string;
}

export interface MapSegmentTypeProperties {
    supportedTypes: Array<{
        value: number;
        label: string;
    }>;
    cleaningProfilesSupported?: boolean;
}

export interface RoomCleaningProfile {
    suction: number;
    wetness: number;
    repetitions: number;
    mode: number;
}

export interface RoomCleaningSettings {
    revision: string;
    pending: boolean;
    unconfirmed?: boolean;
    enabled: boolean;
    position: number;
    order: string[];
    names?: Record<string, string>;
    customOrder: boolean;
    profile: RoomCleaningProfile;
}

export type RoomCleaningSettingsUpdate =
    | {action: "set_cleaning_profile"; segment_id: string; revision: string; profile: RoomCleaningProfile}
    | {action: "set_cleaning_order"; segment_id: string; revision: string; position: number}
    | {action: "set_cleaning_profiles_enabled"; enabled: boolean}
    | {action: "publish_room_settings"; revision: string; profiles?: Record<string, RoomCleaningProfile>;
        order?: string[]; types?: Record<string, number>; names?: Record<string, string>; enabled?: boolean};

export interface MapSegmentTypeRequestParameters {
    segment_id: string;
    type: number;
}

export interface MapSegmentMaterialControlRequestParameters {
    segment_id: string;
    material: MapSegmentMaterial;
}

export interface MapSegmentMaterialControlProperties {
    supportedMaterials: Array<MapSegmentMaterial>;
}

export type ConsumableType = "filter" | "brush" | "mop" | "detergent" | "bin" | "cleaning" ;
export type ConsumableSubType = "none" | "all" | "main" | "secondary" | "side_left" | "side_right" | "dock" | "sensor" | "wheel";
export type ConsumableUnit = "minutes" | "percent";

export interface ConsumableState {
    type: ConsumableType;
    subType?: ConsumableSubType;
    remaining: {
        value: number;
        unit: ConsumableUnit;
    }
}

export interface ConsumableId {
    type: ConsumableType;
    subType?: ConsumableSubType;
}

export interface ConsumableMeta {
    type: ConsumableType,
    subType: ConsumableSubType,
    unit: ConsumableUnit,
    maxValue?: number
}

export interface ConsumableProperties {
    availableConsumables: Array<ConsumableMeta>
}


export enum ValetudoTimerActionType {
    FULL_CLEANUP = "full_cleanup",
    SEGMENT_CLEANUP = "segment_cleanup"
}

export enum ValetudoTimerPreActionType {
    FAN_SPEED_CONTROL = "fan_speed_control",
    WATER_USAGE_CONTROL = "water_usage_control",
    OPERATION_MODE_CONTROL = "operation_mode_control"
}

export interface Timer {
    id: string;
    enabled: boolean;
    label?: string;
    dow: Array<number>;
    hour: number;
    minute: number;
    action: {
        type: ValetudoTimerActionType;
        params: Record<string, unknown>;
    };
    pre_actions?: Array<{
        type: ValetudoTimerPreActionType;
        params: Record<string, unknown>;
    }>;
}

export interface TimerInformation {
    [id: string]: Timer;
}

export interface TimerProperties {
    supportedActions: Array<ValetudoTimerActionType>;
    supportedPreActions: Array<ValetudoTimerPreActionType>
}

export interface MQTTConfiguration {
    enabled: boolean;
    connection: {
        host: string;
        port: number;
        tls: {
            enabled: boolean;
            ca: string;
            ignoreCertificateErrors: boolean;
        };
        authentication: {
            credentials: {
                enabled: boolean;
                username: string;
                password: string;
            };
            clientCertificate: {
                enabled: boolean;
                certificate: string;
                key: string;
            };
        };
    };
    identity: {
        identifier: string;
    };
    customizations: {
        topicPrefix: string;
    };
    optionalExposedCapabilities: Array<string>;
}

export interface MQTTStatus {
    state: "init" | "ready" | "disconnected" | "lost" | "alert",
    stats: {
        messages: {
            count: {
                received: number;
                sent: number;
            },
            bytes: {
                received: number;
                sent: number;
            }
        },
        connection: {
            connects: number;
            disconnects: number;
            reconnects: number;
            errors: number;
        }
    }
}

export interface MQTTProperties {
    defaults: {
        identity: {
            identifier: string;
        };
        customizations: {
            topicPrefix: string;
        };
    };
    optionalExposableCapabilities: Array<string>;
}

export interface HTTPBasicAuthConfiguration {
    enabled: boolean;
    username: string;
    password: string;
}

export interface NetworkAdvertisementConfiguration {
    enabled: boolean;
}

export interface NetworkAdvertisementProperties {
    port: number;
    zeroconfHostname: string;
}

export interface NTPClientState {
    __class: "ValetudoNTPClientDisabledState" | "ValetudoNTPClientEnabledState" | "ValetudoNTPClientErrorState" | "ValetudoNTPClientSyncedState";
    timestamp: string;
    type?: "unknown" | "transient" | "name_resolution" | "connection" | "persisting";
    message?: string;
    offset?: number;
}

export interface NTPClientStatus {
    state: NTPClientState,
    robotTime: string
}

export interface NTPClientConfiguration {
    enabled: boolean;
    server: string;
    port: number;
    interval: number;
    timeout: number;
}

export interface DuststreamingConfiguration {
    enabled: boolean;
}

export interface ValetudoEvent {
    __class: string;
    id: string;
    timestamp: string;
    processed: boolean;
    type?: string;
    subType?: string;
    message?: string;
    reason?: string;
    description?: string;
    previousVersion?: string;
    newVersion?: string;
    generation?: number;
}

export interface ValetudoEventInteraction {
    interaction: "ok" | "yes" | "no" | "reset";
}

// Helper for Hook
export interface ValetudoEventInteractionContext {
    id: string;
    interaction: ValetudoEventInteraction;
}

export enum LogLevel {
    trace = "trace",
    debug = "debug",
    info = "info",
    warn = "warn",
    error = "error"
}

export interface LogLevelResponse {
    current: string;
    presets: Array<LogLevel>;
}

export interface SetLogLevelRequest {
    level: LogLevel;
}

export interface LogLine {
    timestamp: Date,
    level: LogLevel,
    content: string
}

export interface SimpleToggleState {
    enabled: boolean;
}

export interface SpeakerVolumeState {
    volume: number;
}

export interface VoicePackManagementStatus {
    currentLanguage: string;
    operationStatus: {
        type: "idle" | "downloading" | "installing" | "error";
        progress?: number;
    }
}

export interface VoicePackManagementCommand {
    action: "download";
    url: string;
    language: string;
    hash: string;
}

export interface DoNotDisturbTime {
    hour: number;
    minute: number;
}

export interface DoNotDisturbConfiguration {
    enabled: boolean;
    start: DoNotDisturbTime;
    end: DoNotDisturbTime;
}

export interface WifiConfiguration {
    ssid: string;
    credentials: {
        type: "wpa2_psk";
        typeSpecificSettings: {
            password: string;
        };
    }

}

export interface WifiStatus {
    state: "connected" | "not_connected" | "unknown";
    details: {
        ssid?: string;
        downspeed?: number;
        upspeed?: number;
        signal?: number;
        ips?: string[];
        frequency?: "2.4ghz" | "5ghz";
    };
}

export interface WifiConfigurationProperties {
    provisionedReconfigurationSupported: boolean;
}

export interface ValetudoWifiNetwork {
    bssid: string,
    details: {
        ssid?: string,
        signal?: number
    }
}

export type ManualControlAction = "enable" | "disable" | "move";

export type ManualControlCommand = "forward" | "backward" | "rotate_clockwise" | "rotate_counterclockwise";

export interface ManualControlProperties {
    supportedMovementCommands: Array<ManualControlCommand>;
}

export interface ManualControlInteraction {
    action: ManualControlAction;
    movementCommand?: ManualControlCommand;
}

export interface ValetudoManualMovementVector {
    velocity: number;
    angle: number;
}

export interface HighResolutionManualControlInteraction {
    action: ManualControlAction;
    vector?: ValetudoManualMovementVector;
}

export enum ValetudoRestrictedZoneType {
    Regular = "regular",
    Mop = "mop"
}

export interface ValetudoRestrictedZone {
    type: ValetudoRestrictedZoneType,
    points: {
        pA: Point,
        pB: Point,
        pC: Point,
        pD: Point
    }
}

export interface CombinedVirtualRestrictionsUpdateRequestParameters {
    virtualWalls: Array<{
        points: {
            pA: Point,
            pB: Point
        }
    }>,
    restrictedZones: Array<ValetudoRestrictedZone>
}

export interface CombinedVirtualRestrictionsProperties {
    supportedRestrictedZoneTypes: Array<ValetudoRestrictedZoneType>
}

export interface UpdaterConfiguration {
    updateProvider: "github" | "github_nightly";
}

export interface UpdaterStateMetaData {
    progress: number | undefined;
}

export interface UpdaterState {
    __class: "ValetudoUpdaterIdleState" | "ValetudoUpdaterErrorState" | "ValetudoUpdaterApprovalPendingState" | "ValetudoUpdaterDownloadingState" | "ValetudoUpdaterApplyPendingState" | "ValetudoUpdaterDisabledState" | "ValetudoUpdaterNoUpdateRequiredState";
    timestamp: string;
    metaData: UpdaterStateMetaData;
    busy: boolean;
    type?: "unknown" | "not_embedded" | "not_docked" | "not_writable" | "not_enough_space" | "download_failed" | "no_matching_binary" | "missing_manifest" | "invalid_manifest" | "invalid_checksum";
    message?: string;
    currentVersion?: string;
    version?: string;
    releaseTimestamp?: string;
    changelog?: string;
    downloadUrl?: string;
    expectedHash?: string;
    downloadPath?: string;
}

export type ValetudoDataPointType = "count" | "time" | "area"

export interface ValetudoDataPoint {
    timestamp: string,
    type: ValetudoDataPointType,
    value: number
}

export interface StatisticsProperties {
    availableStatistics: Array<ValetudoDataPointType>
}

export type FirmwareSettingsCapability = Capability.Quirks | Capability.ExperimentalSettings | Capability.CleaningStrategy;

export interface Quirk {
    id: string,
    options: Array<string>,
    title: string,
    description: string,
    value: string
}

export interface SetQuirkValueCommand {
    id: string,
    value: string
}

export interface RobotProperties {
    firmwareVersion: string
}

export interface ValetudoCustomizations {
    friendlyName: string;
}

export type CarpetSensorMode = "off" | "avoid" | "lift" | "detach";

export interface CarpetSensorModePayload {
    mode: CarpetSensorMode
}
export interface CarpetSensorModeControlProperties {
    supportedModes: Array<CarpetSensorMode>
}

export type AutoEmptyDockAutoEmptyInterval = "off" | "infrequent" | "normal" | "frequent" ;

export interface AutoEmptyDockAutoEmptyIntervalPayload {
    interval: AutoEmptyDockAutoEmptyInterval
}
export interface AutoEmptyDockAutoEmptyIntervalProperties {
    supportedIntervals: Array<AutoEmptyDockAutoEmptyInterval>
}

export interface ObstacleImagesProperties {
    dimensions: {
        width: number,
        height: number
    }
}

export interface DuststreamingProperties {
    width: number,
    height: number,
    duststreamerInstalled: boolean
}

export type MopDockMopWashTemperature = "cold" | "warm" | "hot" | "scalding" | "boiling";

export interface MopDockMopWashTemperaturePayload {
    temperature: MopDockMopWashTemperature;
}

export interface MopDockMopWashTemperatureProperties {
    supportedTemperatures: Array<MopDockMopWashTemperature>;
}

export enum ValetudoMapAnnotationType {
    Threshold = "threshold",
    Curtain = "curtain",

    Ramp = "ramp",
    UnpassableThreshold = "unpassable_threshold",
}

export interface ValetudoMapAnnotation {
    type: ValetudoMapAnnotationType,
    points: Array<Point>,
    metaData?: Record<string, unknown>
}

export interface MapAnnotationsProperties {
    supportedAnnotationTypes: Array<ValetudoMapAnnotationType>
}

export enum ValetudoMapFurnitureType {
    BedsideTable = "bedside_table",
    WallAirConditioner = "wall_air_conditioning",
    Chair = "chair",
    Sofa = "sofa",
    EndTable = "end_table",
    TvMonitor = "tvmonitor",
    TvCabinet = "tv_cabinet",
    DiningTable = "dining_table",
    RangeHood = "range_hood",
    Cupboard = "cupboard",
    GasWaterHeater = "gas_water_heater",
    Toilet = "toilet",
    ShowerHead = "showerhead",
    ElectricWaterHeater = "electric_water_heater",
    Refrigerator = "refrigerator",
    WasherDryer = "washer_dryer",
    Door = "door",
    BlackDeskLeg = "black_desk_leg",
    FurnitureLeg = "furniture_leg",
    FurnitureLegBlack = "furniture_leg_black",
    FurnitureLegBar = "furniture_leg_bar",
}

export interface ValetudoMapFurniture {
    type: ValetudoMapFurnitureType | string,
    points: Array<Point>,
    metaData?: {
        id?: string | number,
        furnitureType?: string,
        typeId?: number,
        segmentId?: number,
        angle?: number,
        scale?: number,
        sizeType?: number,
        width?: number,
        height?: number,
        centerX?: number,
        centerY?: number,
        format?: number,
        sourceKey?: string,
    }
}

export interface MapFurnitureProperties {
    supportedFurnitureTypes: Array<string>
}

export interface ValetudoMapCarpet {
    points: Array<Point>,
    metaData?: {
        id?: string | number,
        ellipse?: boolean,
        carpetType?: number,
        noCarpet?: boolean,
    }
}

export interface MapCarpetProperties {
    supportedShapes: Array<string>
}

export interface DetectedWall {
    points: Array<number>,
    metaData?: {
        roomId?: number,
        floorType?: number,
        wallType?: number,
        normalX?: number,
        normalY?: number,
    }
}

export interface DetectedDoor {
    points: Array<number>,
    metaData?: {
        doorId?: number,
        neighborDoorId?: number,
        doorType?: number,
        doorStatus?: number,
    }
}

export interface MapStructureEditProperties {
    supportedWallTypes: Array<number>,
    supportedDoorTypes: Array<number>,
}

export interface ValetudoMapSnapshot {
    id: string,
    timestamp?: string,
}


export interface StainMarkerTypeInfo {
    id: string,
    label: string,
    origin: "detected" | "reclassified" | string,
    writePathConfirmed: boolean
}

export interface MapStainMarkerProperties {
    supportedMarkerTypes: Array<StainMarkerTypeInfo>
}

export interface ValetudoStainMarker {
    type: string,
    points: Array<{x: number, y: number}>,
    metaData?: {
        id?: string,
        vendorMapId?: string,
        [key: string]: unknown
    }
}

export interface MapStainMarkerState extends MapStainMarkerProperties {
    simulatedMarkers: Array<ValetudoStainMarker>
}


export type CleanRoute = "quick" | "normal" | "intensive" | "deep";

export interface CleanRoutePayload {
    route: CleanRoute
}

export interface CleanRouteControlProperties {
    supportedRoutes: Array<CleanRoute>,
    mopOnly: Array<CleanRoute>,
    oneTime: Array<CleanRoute>,
}

export type MopDockMopDryingDuration = "2h" | "3h" | "4h" | "5h" | "quiet" | "cold";

export interface MopDockMopDryingTimePayload {
    duration: MopDockMopDryingDuration
}

export interface MopDockMopDryingTimeControlProperties {
    supportedDurations: Array<MopDockMopDryingDuration>,
}

export type AutoEmptyDockAutoEmptyDuration = "auto" | "short" | "medium" | "long";

export interface AutoEmptyDockAutoEmptyDurationPayload {
    duration: AutoEmptyDockAutoEmptyDuration
}

export interface AutoEmptyDockAutoEmptyDurationControlProperties {
    supportedDurations: Array<AutoEmptyDockAutoEmptyDuration>,
}

export interface PixelFrameDTO {
    width: number;
    height: number;
    pixelSize: number;
    mapType: string;
    imageBase64: string;
    headerBase64: string;
}

export interface PixelFramesResponse {
    filePath: string;
    outer: PixelFrameDTO;
    rism: PixelFrameDTO | null;
}

export interface PixelEditDTO {
    x: number;
    y: number;
    type?: number;
    segmentId?: number;
    isWall?: number;
    isCarpet?: number;
}

export interface PixelEditsRequest {
    frame: "outer" | "rism";
    edits: Array<PixelEditDTO>;
}

// --- Cleaning templates, additive block ---
export type CleaningTemplateActionType = "full_cleanup" | "segment_cleanup" | "zone_cleanup";

export type CleaningTemplatePreActionType = "fan_speed_control" | "water_usage_control" | "operation_mode_control";

export interface CleaningTemplatePreAction {
    type: CleaningTemplatePreActionType;
    params: {
        value: string;
    };
}

export interface CleaningTemplate {
    // Optional when saving a new template: the server assigns a uuid if missing
    id?: string;
    label: string; // 1..24 characters
    vendorMapId: string;
    action: {
        type: CleaningTemplateActionType;
        params: {
            segment_ids?: string[]; // only segment_cleanup, order = cleaning order
            iterations?: number; // 1..4
            custom_order?: boolean; // only segment_cleanup
            zones?: Array<Zone>; // only zone_cleanup, coordinates in cm
        };
    };
    pre_actions: Array<CleaningTemplatePreAction>;
    settings: {
        quirks: Array<{id: string; value: string}>;
        cleanRoute?: CleanRoute;
        obstacleAvoidance?: boolean;
        petObstacleAvoidance?: boolean;
        collisionAvoidantNavigation?: boolean;
        mopExtension?: boolean;
        mopTwist?: boolean;
        mopExtensionFurnitureLegHandling?: boolean;
    };
    created?: string;
    modified?: string;
}

export interface CleaningTemplatesProperties {
    supportedActionTypes: Array<CleaningTemplateActionType>;
    supportedPreActionTypes: Array<CleaningTemplatePreActionType>;
    presets: {
        fan_speed_control: string[];
        water_usage_control: string[];
        operation_mode_control: string[];
    };
    quirks: Array<{
        id: string;
        title: string;
        options: string[];
        value: string;
    }>;
    supportedRoutes: string[]; // empty if CleanRouteControlCapability is missing
    toggles: {
        obstacleAvoidance: boolean;
        petObstacleAvoidance: boolean;
        collisionAvoidantNavigation: boolean;
        mopExtension: boolean;
        mopTwist: boolean;
        mopExtensionFurnitureLegHandling: boolean;
    };
    iterationCount: {
        min: number;
        max: number;
    };
    customOrderSupport: boolean;
    zoneCount: {
        min: number;
        max: number;
    };
}

export interface CleaningTemplatesState {
    templates: Array<CleaningTemplate>;
    properties: CleaningTemplatesProperties;
}

export type CleaningTemplatesAction =
    | {action: "save"; template: CleaningTemplate}
    | {action: "rename"; id: string; label: string}
    | {action: "delete"; id: string}
    | {action: "execute"; id: string};

