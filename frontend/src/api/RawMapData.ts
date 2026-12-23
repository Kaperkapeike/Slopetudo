export interface RawMapData {
    metaData: RawMapDataMetaData;
    size: {
        x: number;
        y: number;
    };
    pixelSize: number;
    layers: RawMapLayer[];
    entities: RawMapEntity[];
}

export interface RawMapEntity {
    metaData: RawMapEntityMetaData;
    points: number[];
    type: RawMapEntityType;
}

export interface RawMapEntityMetaData {
    angle?: number;
    label?: string;
    id?: string | number;
    furnitureType?: string;
    typeId?: number;
    segmentId?: number;
    scale?: number;
    sizeType?: number;
    width?: number;
    height?: number;
    centerX?: number;
    centerY?: number;
    format?: number;
    sourceKey?: string;
    ellipse?: boolean;
    carpetType?: number;
    noCarpet?: boolean;
    roomId?: number;
    floorType?: number;
    wallType?: number;
    normalX?: number;
    normalY?: number;
    doorId?: number;
    neighborDoorId?: number;
    doorType?: number;
    doorStatus?: number;
    simulatedStainMarker?: boolean;
    simulated?: boolean;
    markerTypeId?: string;
    markerOrigin?: string;
}

export interface RawMapLayer {
    metaData: RawMapLayerMetaData;
    type: RawMapLayerType;
    pixels: number[];
    compressedPixels?: number[];
    dimensions: {
        x: RawMapLayerDimension;
        y: RawMapLayerDimension;
        pixelCount: number;
    };
}

export interface RawMapLayerDimension {
    min: number;
    max: number;
    mid: number;
    avg: number;
}

export interface RawMapLayerMetaData {
    area: number;
    segmentId?: string;
    name?: string;
    active?: boolean;
    material?: RawMapLayerMaterial;
    type?: number;
    index?: number;
}

export enum RawMapLayerType {
    Floor = "floor",
    Segment = "segment",
    Wall = "wall",
}

export enum RawMapLayerMaterial {
    Generic = "generic",
    Tile = "tile",
    Wood = "wood",
    WoodHorizontal = "wood_horizontal",
    WoodVertical = "wood_vertical",
    Carpet = "carpet",
    CarpetLow = "carpet_low",
    CarpetHigh = "carpet_high"
}

export enum RawMapEntityType {
    ChargerLocation = "charger_location",
    RobotPosition = "robot_position",
    GoToTarget = "go_to_target",
    Obstacle = "obstacle",
    Path = "path",
    PredictedPath = "predicted_path",
    VirtualWall = "virtual_wall",
    NoGoArea = "no_go_area",
    NoMopArea = "no_mop_area",
    ActiveZone = "active_zone",
    Carpet = "carpet",
    Threshold = "threshold",
    UnpassableThreshold = "unpassable_threshold",
    Curtain = "curtain",
    Ramp = "ramp",
    Furniture = "furniture",
    DetectedWall = "detected_wall",
    Door = "door",
}

export interface RawMapDataMetaData {
    version: number;
    nonce: string;
    vendorMapId?: string;
}
