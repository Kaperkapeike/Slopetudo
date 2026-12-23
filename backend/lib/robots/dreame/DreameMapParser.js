const DreameConst = require("./DreameConst");
const Logger = require("../../Logger");
const mapEntities = require("../../entities/map");
const uuid = require("uuid");
const ValetudoMapFurniture = require("../../entities/core/ValetudoMapFurniture");
const zlib = require("zlib");

/** @type {WeakMap<import("../../entities/map/ValetudoMap"), {profiles: Record<string, number[]>, order: Array<Record<string, number>>|undefined}>} */
const roomCleaningData = new WeakMap();

/**
 * P-Frames contain relative changes to the previous I- or even P-Frame
 *
 * That means that e.g. positions parsed from p-frames require the most recent previous absolute position to make sense
 */

class DreameMapParser {
    /**
     * This expects the already inflated buffer.
     * Since there are no magic bytes, there's no real way to do sanity checking which is sad.
     *
     * :(
     *
     * @param {Buffer} buf
     * @param {MapDataType} [mapType]
     * @returns {Promise<null|import("../../entities/map/ValetudoMap")>}
     */
    static async PARSE(buf, mapType = MAP_DATA_TYPES.REGULAR) {
        //Maps are always at least 27 bytes in size
        if (!buf || buf.length < HEADER_SIZE) {
            return null;
        }

        const parsedHeader = DreameMapParser.PARSE_HEADER(buf.subarray(0, HEADER_SIZE));


        // Since P-Frame parsing is much harder than I-Frame parsing, we're skipping them
        if (parsedHeader.frame_type !== FRAME_TYPES.I) {
            return null;
        }

        const layers = [];
        const entities = [];
        const metaData = {};
        let roomProfiles;
        let roomOrder;

        if (parsedHeader.robot_position.valid === true) {
            entities.push(
                new mapEntities.PointMapEntity({
                    points: [
                        parsedHeader.robot_position.x,
                        parsedHeader.robot_position.y
                    ],
                    metaData: {
                        angle: DreameMapParser.CONVERT_ANGLE_TO_VALETUDO(parsedHeader.robot_position.angle)
                    },
                    type: mapEntities.PointMapEntity.TYPE.ROBOT_POSITION
                })
            );
        }

        if (parsedHeader.charger_position.valid === true) {
            entities.push(
                new mapEntities.PointMapEntity({
                    points: [
                        parsedHeader.charger_position.x,
                        parsedHeader.charger_position.y
                    ],
                    metaData: {
                        angle: DreameMapParser.CONVERT_ANGLE_TO_VALETUDO(parsedHeader.charger_position.angle)
                    },
                    type: mapEntities.PointMapEntity.TYPE.CHARGER_LOCATION
                })
            );
        }


        if (buf.length >= HEADER_SIZE + parsedHeader.width * parsedHeader.height) {
            const imageData = buf.subarray(HEADER_SIZE, HEADER_SIZE + parsedHeader.width * parsedHeader.height);
            const activeSegmentIds = [];
            const segmentNames = {};
            const segmentMaterials = {};
            const segmentTypes = {};
            const segmentTypeIndexes = {};
            let additionalData = {};

            try {
                additionalData = JSON.parse(buf.subarray(parsedHeader.width * parsedHeader.height + HEADER_SIZE).toString());
            } catch (e) {
                Logger.warn("Error while parsing additional map data", e);
            }

            if (additionalData.sa && Array.isArray(additionalData.sa)) {
                additionalData.sa.forEach(sa => {
                    activeSegmentIds.push(sa[0].toString());
                });
            }

            if (additionalData.curid !== undefined) {
                metaData.vendorMapId = parseInt(additionalData.curid);
            }

            if (mapType === MAP_DATA_TYPES.REGULAR && additionalData.cleanset) {
                try {
                    const profiles = typeof additionalData.cleanset === "string" ?
                        JSON.parse(additionalData.cleanset) :
                        additionalData.cleanset;

                    if (profiles && typeof profiles === "object" && !Array.isArray(profiles)) {
                        roomProfiles = profiles;
                    }
                } catch (e) {
                    Logger.warn("Invalid Dreame room cleaning profiles", e);
                }
            }

            if (mapType === MAP_DATA_TYPES.REGULAR && Array.isArray(additionalData.cleanareaorder)) {
                roomOrder = additionalData.cleanareaorder;
            }

            if (additionalData.seg_inf) {
                Object.keys(additionalData.seg_inf).forEach(segmentId => {
                    if (additionalData.seg_inf[segmentId].name) {
                        segmentNames[segmentId] = Buffer.from(additionalData.seg_inf[segmentId].name, "base64").toString("utf8");
                    }

                    if (additionalData.seg_inf[segmentId].type !== undefined) {
                        segmentTypes[segmentId] = additionalData.seg_inf[segmentId].type;
                    }

                    if (additionalData.seg_inf[segmentId].index !== undefined) {
                        segmentTypeIndexes[segmentId] = additionalData.seg_inf[segmentId].index;
                    }

                    if (additionalData.seg_inf[segmentId].material !== undefined) {
                        let material;
                        switch (additionalData.seg_inf[segmentId].material) {
                            case 0:
                                material = mapEntities.MapLayer.MATERIAL.GENERIC;
                                break;
                            case 1:
                                material = mapEntities.MapLayer.MATERIAL.WOOD_HORIZONTAL;

                                if (additionalData.seg_inf[segmentId].direction === 90) {
                                    material = mapEntities.MapLayer.MATERIAL.WOOD_VERTICAL;
                                }

                                break;
                            case 2:
                                material = mapEntities.MapLayer.MATERIAL.TILE;
                                break;
                            case 5:
                                material = mapEntities.MapLayer.MATERIAL.CARPET_HIGH;
                                break;
                            case 6:
                                material = mapEntities.MapLayer.MATERIAL.CARPET_LOW;
                                break;
                            case 7:
                                material = mapEntities.MapLayer.MATERIAL.CARPET;
                                break;
                            default:
                                Logger.warn("Unhandled segment material", additionalData.seg_inf[segmentId].material);
                        }

                        segmentMaterials[segmentId] = material;
                    }
                });
            }

            layers.push(...DreameMapParser.PARSE_IMAGE(parsedHeader, activeSegmentIds, segmentNames, segmentMaterials, segmentTypes, segmentTypeIndexes, imageData, mapType));

            /**
             * Contains saved map data such as virtual restrictions as well as segments
             *
             * ris 2 seems to represent that the rism data shall be applied to the map while ris 1 only appears
             * after the robot complains about being unable to use the map
             *
             * With vSLAM robots, ris doesn't automatically switch from 1 to 2 after the initial cleanup.
             * Instead, it requires the start of another cleanup
             * Because of that, we also need to check for iscleanlog, so that a vSlam user gets to see their
             * newly mapped segments without any instantly aborted second cleanups.
             */
            if (additionalData.rism && (additionalData.ris === 2 || additionalData.iscleanlog === true)) {
                const rismResult = await DreameMapParser.PARSE(await DreameMapParser.PREPROCESS(additionalData.rism), MAP_DATA_TYPES.RISM);

                if (rismResult instanceof mapEntities.ValetudoMap) {
                    rismResult.entities.forEach(e => {
                        if (e instanceof mapEntities.PointMapEntity) {
                            if (e.type === mapEntities.PointMapEntity.TYPE.ROBOT_POSITION && parsedHeader.robot_position.valid === false) {
                                entities.push(e);
                            }
                            if (e.type === mapEntities.PointMapEntity.TYPE.CHARGER_LOCATION && parsedHeader.charger_position.valid === false) {
                                entities.push(e);
                            }
                        } else if (e instanceof mapEntities.PolygonMapEntity) {
                            if (
                                e.type === mapEntities.PolygonMapEntity.TYPE.NO_GO_AREA ||
                                e.type === mapEntities.PolygonMapEntity.TYPE.NO_MOP_AREA ||
                                e.type === mapEntities.PolygonMapEntity.TYPE.CARPET ||
                                e.type === mapEntities.PolygonMapEntity.TYPE.RAMP
                            ) {
                                entities.push(e);
                            }
                        } else if (e instanceof mapEntities.LineMapEntity) {
                            if (
                                e.type === mapEntities.LineMapEntity.TYPE.VIRTUAL_WALL ||
                                e.type === mapEntities.LineMapEntity.TYPE.THRESHOLD ||
                                e.type === mapEntities.LineMapEntity.TYPE.UNPASSABLE_THRESHOLD ||
                                e.type === mapEntities.LineMapEntity.TYPE.CURTAIN ||
                                e.type === mapEntities.LineMapEntity.TYPE.DETECTED_WALL ||
                                e.type === mapEntities.LineMapEntity.TYPE.DOOR
                            ) {
                                entities.push(e);
                            }
                        }
                    });

                    rismResult.layers.forEach(l => {
                        if (l.metaData.segmentId !== undefined) {
                            if (activeSegmentIds.includes(l.metaData.segmentId)) { //required for the 1C
                                l.metaData.active = true;
                            }

                            if (layers.findIndex(eL => {
                                return eL.metaData.segmentId === l.metaData.segmentId;
                            }) === -1) {
                                layers.push(l);
                            } else {
                                if (l.metaData.name) {
                                    layers.find(eL => {
                                        return eL.metaData.segmentId === l.metaData.segmentId;
                                    }).metaData.name = l.metaData.name;
                                }
                                if (l.metaData.material) {
                                    layers.find(eL => {
                                        return eL.metaData.segmentId === l.metaData.segmentId;
                                    }).metaData.material = l.metaData.material;
                                }
                            }
                        } else {
                            if (layers.findIndex(eL => {
                                return eL.type === l.type;
                            }) === -1) {
                                layers.push(l);
                            }
                        }
                    });

                    if (rismResult.metaData?.dreamePendingMapChange !== undefined) {
                        metaData.dreamePendingMapChange = rismResult.metaData.dreamePendingMapChange;
                    }
                }
            }


            if (additionalData.tr) {
                const paths = DreameMapParser.PARSE_PATH(parsedHeader, additionalData.tr, additionalData.l2r === 1);

                if (paths?.length > 0) {
                    entities.push(...paths);
                }

            }

            if (Array.isArray(additionalData.da)) { //1C
                entities.push(
                    ...DreameMapParser.PARSE_AREAS(
                        parsedHeader,
                        [additionalData.da],
                        mapEntities.PolygonMapEntity.TYPE.ACTIVE_ZONE
                    )
                );
            }

            if (additionalData.da2 && Array.isArray(additionalData.da2.areas)) {
                entities.push(
                    ...DreameMapParser.PARSE_AREAS(
                        parsedHeader,
                        additionalData.da2.areas,
                        mapEntities.PolygonMapEntity.TYPE.ACTIVE_ZONE
                    )
                );
            }

            if (additionalData.vw) {
                if (Array.isArray(additionalData.vw.rect)) {
                    entities.push(
                        ...DreameMapParser.PARSE_AREAS(
                            parsedHeader,
                            additionalData.vw.rect,
                            mapEntities.PolygonMapEntity.TYPE.NO_GO_AREA
                        )
                    );
                }

                if (Array.isArray(additionalData.vw.mop)) {
                    entities.push(
                        ...DreameMapParser.PARSE_AREAS(
                            parsedHeader,
                            additionalData.vw.mop,
                            mapEntities.PolygonMapEntity.TYPE.NO_MOP_AREA
                        )
                    );
                }

                if (Array.isArray(additionalData.vw.line)) {
                    entities.push(
                        ...DreameMapParser.PARSE_LINES(
                            parsedHeader,
                            additionalData.vw.line,
                            mapEntities.LineMapEntity.TYPE.VIRTUAL_WALL
                        )
                    );
                }

                /**
                 * Manually added carpets ("addcpt") and user-marked no-carpet zones
                 * ("nocpt", suppresses auto-detected carpets).
                 *
                 * Entry format (verified live on FW 4.3.9_1782 and against the
                 * dreame-vacuum reference implementation):
                 *   [x1, y1, x2, y2, (id), (ellipse), (carpet_type), (hidden), (tassel[5])]
                 * - id:          int[4], optional
                 * - ellipse:     int[5], 1 = ellipse inscribed in the bounding box (round carpet)
                 * - carpet_type: int[6], firmware appends the default 7 on read-back
                 * Coordinates may be serialized as floats by the firmware.
                 */
                if (Array.isArray(additionalData.vw.addcpt)) {
                    entities.push(
                        ...DreameMapParser.PARSE_CARPETS(additionalData.vw.addcpt, false)
                    );
                }

                if (Array.isArray(additionalData.vw.nocpt)) {
                    entities.push(
                        ...DreameMapParser.PARSE_CARPETS(additionalData.vw.nocpt, true)
                    );
                }

                // Apparently there's also .cliff?
            }

            /*
                vws contains the user-editable thresholds and ramps:
                {
                    "vwsl":    [[x0, y0, x1, y1], ...],  // passable thresholds
                    "npthrsd": [[x0, y0, x1, y1], ...],  // unpassable thresholds (FW 4.3.9_1782+)
                    "ramp":    [[x0, y0, x1, y1, angle], ...]
                }

                The firmware's vws handling is gated on the presence of
                "vwsl", therefore writes must always include all three lists.
                "temp" must never be set.
             */
            if (additionalData.vws) {
                if (Array.isArray(additionalData.vws.vwsl)) {
                    entities.push(
                        ...DreameMapParser.PARSE_LINES(
                            parsedHeader,
                            additionalData.vws.vwsl,
                            mapEntities.LineMapEntity.TYPE.THRESHOLD
                        )
                    );
                }

                if (Array.isArray(additionalData.vws.npthrsd)) {
                    entities.push(
                        ...DreameMapParser.PARSE_LINES(
                            parsedHeader,
                            additionalData.vws.npthrsd,
                            mapEntities.LineMapEntity.TYPE.UNPASSABLE_THRESHOLD
                        )
                    );
                }

                if (Array.isArray(additionalData.vws.ramp)) {
                    entities.push(
                        ...DreameMapParser.PARSE_RAMPS(
                            parsedHeader,
                            additionalData.vws.ramp
                        )
                    );
                }
            }

            if (additionalData.ct) {
                if (Array.isArray(additionalData.ct.line)) {
                    entities.push(
                        ...DreameMapParser.PARSE_LINES(
                            parsedHeader,
                            additionalData.ct.line,
                            mapEntities.LineMapEntity.TYPE.CURTAIN
                        )
                    );
                }
            }

            /*
                walls_info contains the physical walls and doors detected by the robot's
                LIDAR during mapping, organized by storey and room. This is distinct from
                user-drawn virtual walls (vw.line) and restricted zones (vw.rect, vw.mop).

                Structure (firmware 4.3.9_1782, verified against robot-test/map_trailing.json):
                {
                    "version_flag": 3,
                    "storeys": [
                        {
                            "rooms": [
                                {
                                    "room_id": 6,
                                    "floor_type": 2,
                                    "walls": [
                                        {
                                            "type": 1,
                                            "beg_pt_x": 9825, "beg_pt_y": -9325,
                                            "end_pt_x": 7225, "end_pt_y": -9325,
                                            "normal_x": 0.0, "normal_y": -1.0
                                        }
                                    ]
                                }
                            ],
                            "doors": [
                                {
                                    "door_type": 0, "door_id": 3, "nei_door_id": 1,
                                    "door_status": 0,
                                    "beg_pt_x": 2625, "beg_pt_y": -475,
                                    "end_pt_x": 2625, "end_pt_y": -1875
                                }
                            ]
                        }
                    ]
                }

                file-based map editor
            */
            if (additionalData.walls_info && Array.isArray(additionalData.walls_info.storeys)) {
                entities.push(
                    ...DreameMapParser.PARSE_WALLS_INFO(parsedHeader, additionalData.walls_info)
                );
            }

            /*
                rec_vw can be an object of recommendations by the robot firmware that may look like this:

                {
                    "vwsl":    [[x1, y1, x2, y2], ...],   // passable thresholds
                    "npthrsd": [[x1, y1, x2, y2], ...],   // impassable thresholds
                    "rect":    [[x1, y1, x2, y2], ...],   // no-go zones
                    "mop":     [[x1, y1, x2, y2], ...],   // no-mop zones
                    "line":    [[x1, y1, x2, y2], ...],   // virtual walls
                    "carpet":  [[x1, y1, x2, y2], ...]    // carpets
                }
             */

            /*
                TODO RESEARCH

                There can be an spoint object. No idea what that does
                There can also be multiple tpoint points. No idea when or why that happens or what it does either
             */
            if (additionalData.pointinfo && Array.isArray(additionalData.pointinfo.tpoint) && additionalData.pointinfo.tpoint.length === 1) {
                const goToPoint = DreameMapParser.CONVERT_TO_VALETUDO_COORDINATES(
                    additionalData.pointinfo.tpoint[0][0],
                    additionalData.pointinfo.tpoint[0][1],
                );

                entities.push(new mapEntities.PointMapEntity({
                    points: [
                        goToPoint.x,
                        goToPoint.y,
                    ],
                    type: mapEntities.PointMapEntity.TYPE.GO_TO_TARGET
                }));
            }

            if (additionalData.suw > 0) {
                /*
                    6 = New Map in Single-map
                    5 = New Map in Multi-map

                    other values TBD
                 */
                metaData.dreamePendingMapChange = true;
            }

            if (additionalData.ai_obstacle?.length > 0) {
                additionalData.ai_obstacle.forEach((obstacle) => {
                    const coords = DreameMapParser.CONVERT_TO_VALETUDO_COORDINATES(
                        parseFloat(obstacle[0]),
                        parseFloat(obstacle[1])
                    );
                    const type = DreameConst.AI_CLASSIFIER_IDS[obstacle[2]] ?? `Unknown ID ${obstacle[2]}`;
                    const confidence = `${Math.round(parseFloat(obstacle[3])*100)}%`;
                    const image = obstacle[5] !== undefined ? obstacle[5] : undefined;

                    if (HIDDEN_OBSTACLE_TYPES.includes(obstacle[2])) {
                        return;
                    }

                    entities.push(new mapEntities.PointMapEntity({
                        points: [
                            coords.x,
                            coords.y,
                        ],
                        type: mapEntities.PointMapEntity.TYPE.OBSTACLE,
                        metaData: {
                            label: `${type} (${confidence})`,
                            id: uuid.v5(
                                `${obstacle[2]}_${obstacle[0]}_${obstacle[1]}`,
                                OBSTACLE_ID_NAMESPACE
                            ),
                            image: image
                        }
                    }));
                });
            }

            if (additionalData.carpet_info) {
                for (const [carpetId, carpetInfo] of Object.entries(additionalData.carpet_info)) {
                    const pA = DreameMapParser.CONVERT_TO_VALETUDO_COORDINATES(carpetInfo[0], carpetInfo[1]);
                    const pB = DreameMapParser.CONVERT_TO_VALETUDO_COORDINATES(carpetInfo[2], carpetInfo[3]);

                    //I'm way too lazy to figure out which dreame model uses which order of coordinates
                    const xCoords = [pA.x, pB.x].sort((a, b) => {
                        return a-b;
                    });
                    const yCoords = [pA.y, pB.y].sort((a, b) => {
                        return a-b;
                    });

                    entities.push(new mapEntities.PolygonMapEntity({
                        points: [
                            xCoords[0], yCoords[0],
                            xCoords[1], yCoords[0],
                            xCoords[1], yCoords[1],
                            xCoords[0], yCoords[1]
                        ],
                        type: mapEntities.PolygonMapEntity.TYPE.CARPET,
                        metaData: {
                            id: carpetId
                        }
                    }));

                }
            }

            if (additionalData.carpet_polygon) {
                for (const [carpetId, carpetPolygon] of Object.entries(additionalData.carpet_polygon)) {
                    const coords = carpetPolygon[0];
                    const points = [];

                    for (let i = 0; i < coords.length; i = i + 2) {
                        const p = DreameMapParser.CONVERT_TO_VALETUDO_COORDINATES(coords[i], coords[i+1]);

                        points.push(p.x, p.y);
                    }

                    entities.push(new mapEntities.PolygonMapEntity({
                        points: points,
                        type: mapEntities.PolygonMapEntity.TYPE.CARPET,
                        metaData: {
                            id: carpetId
                        }
                    }));

                }
            }

            /**
             * Furniture markers (manually placed by user, distinct from ai_obstacle).
             *
             * Two formats are known from the dreame-vacuum reference implementation:
             *
             * Format 1 — "funiture_info" (note the typo in the key name):
             *   [furniture_id, type, segment_id, width, height, unused,
             *    center_x, center_y, unused, angle, unused, scale, size_type]
             *   Has stable furniture_id and segment_id.
             *
             * Format 0 — "ai_furniture_user" / "ai_furniture_new" / "ai_furniture":
             *   [center_x, center_y, type, size_type, x0, y0, width, height, angle, scale]
             *   No stable ID. Priority: ai_furniture_user > ai_furniture_new > ai_furniture.
             *
             * The type IDs match DreameConst.AI_CLASSIFIER_IDS and the firmware
             * strings (build 4.3.9_1782).
             * @param {Array<object>} furnitureInfoArray
             */
            const parseFurnitureFormat1 = (furnitureInfoArray) => {
                if (!Array.isArray(furnitureInfoArray)) {
                    return;
                }

                furnitureInfoArray.forEach((entry) => {
                    if (!Array.isArray(entry) || entry.length < 14) {
                        return;
                    }

                    const furnitureId = entry[0];
                    const typeId = entry[1];
                    const segmentId = entry[2];
                    const width = parseFloat(entry[3]);
                    const height = parseFloat(entry[4]);
                    const centerX = parseFloat(entry[6]);
                    const centerY = parseFloat(entry[7]);
                    const angle = parseFloat(entry[9]) || 0;
                    const scale = parseFloat(entry[12]) || 1.0;
                    const sizeType = entry[13];

                    if (isNaN(centerX) || isNaN(centerY) || width <= 0 || height <= 0) {
                        return;
                    }

                    const furnitureType = ValetudoMapFurniture.DREAME_TYPE_ID_MAP[typeId] ??
                        `unknown_${typeId}`;

                    // Convert center + dimensions to corner points
                    const halfWidth = (width * scale) / 2;
                    const halfHeight = (height * scale) / 2;

                    const pA = DreameMapParser.CONVERT_TO_VALETUDO_COORDINATES(centerX - halfWidth, centerY - halfHeight);
                    const pB = DreameMapParser.CONVERT_TO_VALETUDO_COORDINATES(centerX + halfWidth, centerY + halfHeight);

                    const xCoords = [pA.x, pB.x].sort((a, b) => a - b);
                    const yCoords = [pA.y, pB.y].sort((a, b) => a - b);

                    entities.push(new mapEntities.PolygonMapEntity({
                        points: [
                            xCoords[0], yCoords[0],
                            xCoords[1], yCoords[0],
                            xCoords[1], yCoords[1],
                            xCoords[0], yCoords[1]
                        ],
                        type: mapEntities.PolygonMapEntity.TYPE.FURNITURE,
                        metaData: {
                            id: furnitureId,
                            furnitureType: furnitureType,
                            typeId: typeId,
                            segmentId: segmentId,
                            angle: DreameMapParser.CONVERT_ANGLE_TO_VALETUDO(angle),
                            scale: scale,
                            sizeType: sizeType,
                            width: width,
                            height: height,
                            centerX: centerX,
                            centerY: centerY,
                            format: 1
                        }
                    }));
                });
            };

            const parseFurnitureFormat0 = (furnitureArray, keyName) => {
                if (!Array.isArray(furnitureArray)) {
                    return;
                }

                furnitureArray.forEach((entry, index) => {
                    if (!Array.isArray(entry) || entry.length < 4) {
                        return;
                    }

                    const centerX = parseFloat(entry[0]);
                    const centerY = parseFloat(entry[1]);
                    const typeId = entry[2];
                    const sizeType = entry[3];

                    const width = entry.length >= 8 ? parseFloat(entry[6]) : 0;
                    const height = entry.length >= 8 ? parseFloat(entry[7]) : 0;
                    let angle = entry.length >= 9 ? parseFloat(entry[8]) : 0;
                    const scale = entry.length >= 10 ? parseFloat(entry[9]) : 1.0;

                    // For the "ai_furniture" key (not _new or _user), the angle is flipped (180 <-> 0)
                    if (keyName === "ai_furniture") {
                        angle = angle === 180 ? 0 : (angle === 0 ? 180 : angle);
                    }

                    if (isNaN(centerX) || isNaN(centerY)) {
                        return;
                    }

                    const furnitureType = ValetudoMapFurniture.DREAME_TYPE_ID_MAP[typeId] ??
                        `unknown_${typeId}`;

                    let points;
                    if (width > 0 && height > 0) {
                        // The L40 can repeat the center in the two origin fields
                        // after saving. Anchor the rectangle to the reported center.
                        const pA = DreameMapParser.CONVERT_TO_VALETUDO_COORDINATES(centerX - width / 2, centerY - height / 2);
                        const pB = DreameMapParser.CONVERT_TO_VALETUDO_COORDINATES(centerX + width / 2, centerY + height / 2);

                        const xCoords = [pA.x, pB.x].sort((a, b) => a - b);
                        const yCoords = [pA.y, pB.y].sort((a, b) => a - b);

                        points = [
                            xCoords[0], yCoords[0],
                            xCoords[1], yCoords[0],
                            xCoords[1], yCoords[1],
                            xCoords[0], yCoords[1]
                        ];
                    } else {
                        // No dimensions available, use a small marker around the center
                        const p = DreameMapParser.CONVERT_TO_VALETUDO_COORDINATES(centerX, centerY);
                        const markerSize = 20; // 20mm marker
                        points = [
                            p.x - markerSize, p.y - markerSize,
                            p.x + markerSize, p.y - markerSize,
                            p.x + markerSize, p.y + markerSize,
                            p.x - markerSize, p.y + markerSize
                        ];
                    }

                    entities.push(new mapEntities.PolygonMapEntity({
                        points: points,
                        type: mapEntities.PolygonMapEntity.TYPE.FURNITURE,
                        metaData: {
                            id: `fmt0_${keyName}_${index}`,
                            furnitureType: furnitureType,
                            typeId: typeId,
                            angle: DreameMapParser.CONVERT_ANGLE_TO_VALETUDO(angle),
                            scale: scale,
                            sizeType: sizeType,
                            width: width,
                            height: height,
                            centerX: centerX,
                            centerY: centerY,
                            format: 0,
                            sourceKey: keyName
                        }
                    }));
                });
            };

            // Format 1: the firmware emits both "funiture_info" (typo) and
            // "furniture_info" (correct spelling). Support both.
            if (additionalData.funiture_info) {
                parseFurnitureFormat1(additionalData.funiture_info);
            } else if (additionalData.furniture_info) {
                parseFurnitureFormat1(additionalData.furniture_info);
            }

            // Format 0: ai_furniture_user > ai_furniture_new > ai_furniture (priority order)
            if (additionalData.ai_furniture_user) {
                parseFurnitureFormat0(additionalData.ai_furniture_user, "ai_furniture_user");
            } else if (additionalData.ai_furniture_new) {
                parseFurnitureFormat0(additionalData.ai_furniture_new, "ai_furniture_new");
            } else if (additionalData.ai_furniture) {
                parseFurnitureFormat0(additionalData.ai_furniture, "ai_furniture");
            }

            // Alternative: furniture_areas from SendMapBuildResult
            // Format: { "<id>": [[x1, y1, x2, y2, ...], ...] } or similar
            if (additionalData.furniture_areas && !additionalData.funiture_info && !additionalData.furniture_info) {
                for (const [furnitureId, areas] of Object.entries(additionalData.furniture_areas)) {
                    if (!Array.isArray(areas) || areas.length === 0) {
                        continue;
                    }

                    const coords = Array.isArray(areas[0]) ? areas[0] : areas;
                    const points = [];

                    for (let i = 0; i < coords.length; i += 2) {
                        const p = DreameMapParser.CONVERT_TO_VALETUDO_COORDINATES(
                            parseFloat(coords[i]),
                            parseFloat(coords[i + 1])
                        );
                        points.push(p.x, p.y);
                    }

                    if (points.length >= 4) {
                        entities.push(new mapEntities.PolygonMapEntity({
                            points: points,
                            type: mapEntities.PolygonMapEntity.TYPE.FURNITURE,
                            metaData: {
                                id: furnitureId,
                                furnitureType: "unknown",
                                sourceKey: "furniture_areas",
                                format: 2
                            }
                        }));
                    }
                }
            }

        } else {
            //Just a header
            return null;
        }

        // While the map is technically valid at this point, we still ignore it as we don't need a map with 0 pixels
        if (layers.length === 0) {
            return null;
        }

        const map = new mapEntities.ValetudoMap({
            metaData: metaData,
            size: {
                x: MAX_X,
                y: MAX_Y
            },
            pixelSize: parsedHeader.pixelSize,
            layers: layers,
            entities: entities
        });

        if (roomProfiles) {
            roomCleaningData.set(map, {profiles: roomProfiles, order: roomOrder});
        }

        return map;
    }

    /** @param {import("../../entities/map/ValetudoMap")} map */
    static getRoomCleaningData(map) {
        return roomCleaningData.get(map);
    }

    static PARSE_HEADER(buf) {
        const parsedHeader = {
            robot_position: {},
            charger_position: {}
        };

        parsedHeader.id = buf.readInt16LE();
        parsedHeader.frame_id = buf.readInt16LE(2);
        parsedHeader.frame_type = buf.readInt8(4);

        parsedHeader.robot_position = DreameMapParser.CONVERT_TO_VALETUDO_COORDINATES(buf.readInt16LE(5), buf.readInt16LE(7));
        parsedHeader.robot_position.angle = buf.readInt16LE(9);
        parsedHeader.robot_position.valid = true;

        parsedHeader.charger_position = DreameMapParser.CONVERT_TO_VALETUDO_COORDINATES(buf.readInt16LE(11), buf.readInt16LE(13));
        parsedHeader.charger_position.angle = buf.readInt16LE(15);
        parsedHeader.charger_position.valid = true;

        parsedHeader.pixelSize = Math.round(buf.readInt16LE(17) / 10);

        parsedHeader.width = buf.readInt16LE(19);
        parsedHeader.height = buf.readInt16LE(21);

        parsedHeader.left = Math.round((buf.readInt16LE(23) + HALF_INT16 )/ 10);
        parsedHeader.top = Math.round((buf.readInt16LE(25) + HALF_INT16) / 10);


        if (buf.readInt16LE(5) === HALF_INT16_UPPER_HALF && buf.readInt16LE(7) === HALF_INT16_UPPER_HALF) {
            parsedHeader.robot_position.valid = false;
        }

        if (buf.readInt16LE(11) === HALF_INT16_UPPER_HALF && buf.readInt16LE(13) === HALF_INT16_UPPER_HALF) {
            parsedHeader.charger_position.valid = false;
        }

        return parsedHeader;
    }

    static PARSE_IMAGE(parsedHeader, activeSegmentIds, segmentNames, segmentMaterials, segmentTypes, segmentTypeIndexes, buf, mapType) {
        const floorPixels = [];
        const wallPixels = [];
        const segments = {};

        const layers = [];

        for (let i = 0; i < parsedHeader.height; i++) {
            for (let j = 0; j < parsedHeader.width; j++) {

                const coords = [
                    j + ((parsedHeader.left)/parsedHeader.pixelSize),
                    i + ((parsedHeader.top)/parsedHeader.pixelSize)
                ];

                /**
                 * The valetudo map origin is in the top left corner
                 * The dreame map origin is in the bottom left corner
                 *
                 * Therefore, we need to flip this and every Y coordinate
                 */
                coords[1] = (MAX_Y / parsedHeader.pixelSize) - coords[1];

                coords[0] = Math.round(coords[0]);
                coords[1] = Math.round(coords[1]);



                if (mapType === MAP_DATA_TYPES.REGULAR) {
                    /**
                     * A regular Pixel is one byte consisting of
                     *      000000               00
                     *      The segment ID       The Type
                     */
                    const px = buf[(i * parsedHeader.width) + j];

                    const segmentId = px >> 2;

                    if (segmentId > 0 && segmentId < 62) { //62 is newly discovered floor
                        if (!segments[segmentId]) {
                            segments[segmentId] = [];
                        }

                        segments[segmentId].push(coords);
                    } else {
                        switch (px & 0b00000011) {
                            case PIXEL_TYPES.NONE:
                                break;
                            case PIXEL_TYPES.FLOOR:
                            case PIXEL_TYPES.CARPET:
                                floorPixels.push(coords);
                                break;
                            case PIXEL_TYPES.WALL:
                                wallPixels.push(coords);
                                break;
                            default:
                                Logger.warn("Unhandled pixel type", px);
                        }
                    }
                } else if (mapType === MAP_DATA_TYPES.RISM) {
                    /**
                     * A rism Pixel is one byte consisting of
                     *      1            1                000000
                     *      isWall flag  isCarpet flag    The Segment ID
                     */
                    const px = buf[(i * parsedHeader.width) + j];

                    const segmentId = px & 0b00111111;
                    const wallFlag = px >> 7;

                    /*
                        TODO: figure out what to do with the carpet information
                        px >> 6 & 0b00000001
                    */

                    if (wallFlag) {
                        wallPixels.push(coords);
                    } else if (segmentId > 0) {
                        if (!segments[segmentId]) {
                            segments[segmentId] = [];
                        }

                        segments[segmentId].push(coords);
                    }
                }
            }
        }

        if (floorPixels.length > 0) {
            layers.push(
                new mapEntities.MapLayer({
                    pixels: floorPixels.sort(mapEntities.MapLayer.COORDINATE_TUPLE_SORT).flat(),
                    type: mapEntities.MapLayer.TYPE.FLOOR
                })
            );
        }

        if (wallPixels.length > 0) {
            layers.push(
                new mapEntities.MapLayer({
                    pixels: wallPixels.sort(mapEntities.MapLayer.COORDINATE_TUPLE_SORT).flat(),
                    type: mapEntities.MapLayer.TYPE.WALL
                })
            );
        }

        Object.keys(segments).forEach(segmentId => {
            const metaData = {
                segmentId: segmentId,
                active: activeSegmentIds.includes(segmentId),
                source: mapType
            };

            if (segmentNames[segmentId]) {
                metaData.name = segmentNames[segmentId];
            }

            if (segmentMaterials[segmentId]) {
                metaData.material = segmentMaterials[segmentId];
            }

            if (segmentTypes[segmentId] !== undefined) {
                metaData.type = segmentTypes[segmentId];
            }

            if (segmentTypeIndexes[segmentId] !== undefined) {
                metaData.index = segmentTypeIndexes[segmentId];
            }

            layers.push(
                new mapEntities.MapLayer({
                    pixels: segments[segmentId].sort(mapEntities.MapLayer.COORDINATE_TUPLE_SORT).flat(),
                    type: mapEntities.MapLayer.TYPE.SEGMENT,
                    metaData: metaData
                })
            );
        });

        return layers;
    }

    static PARSE_PATH(parsedHeader, traceString, appendRobotPosition) {
        const paths = [];

        const unprocessedPaths = [];
        let currentUnprocessedPath = undefined;

        let currentPosition = {
            x: 0,
            y: 0
        };
        let match;

        while ((match = PATH_REGEX.exec(traceString)) !== null) {
            if (
                match.groups.operator === PATH_OPERATORS.START ||
                match.groups.operator === PATH_OPERATORS.MOP_START ||
                match.groups.operator === PATH_OPERATORS.DUAL_START
            ) {
                currentUnprocessedPath = [];
                unprocessedPaths.push(currentUnprocessedPath);

                currentPosition.x = parseInt(match.groups.x);
                currentPosition.y = parseInt(match.groups.y);
            } else if (match.groups.operator === PATH_OPERATORS.RELATIVE_LINE) {
                currentPosition.x += parseInt(match.groups.x);
                currentPosition.y += parseInt(match.groups.y);
            } else {
                throw new Error(`Invalid path operator ${match.groups.operator}`);
            }

            currentUnprocessedPath.push({
                x: currentPosition.x,
                y: currentPosition.y
            });
        }

        unprocessedPaths.forEach((unprocessedPoints, i) => {
            let processedPathPoints = [];

            unprocessedPoints.forEach(e => {
                const p = DreameMapParser.CONVERT_TO_VALETUDO_COORDINATES(e.x, e.y);

                processedPathPoints.push(p.x, p.y);
            });

            //Add the robot position to the last of all paths
            if (i === unprocessedPaths.length-1 && appendRobotPosition) {
                processedPathPoints.push(parsedHeader.robot_position.x, parsedHeader.robot_position.y);
            }

            paths.push(
                new mapEntities.PathMapEntity({
                    points: processedPathPoints,
                    type: mapEntities.PathMapEntity.TYPE.PATH
                })
            );
        });


        return paths;
    }

    static PARSE_AREAS(parsedHeader, areas, type) {
        return areas.map(a => {
            const pA = DreameMapParser.CONVERT_TO_VALETUDO_COORDINATES(a[0], a[1]);
            const pB = DreameMapParser.CONVERT_TO_VALETUDO_COORDINATES(a[2], a[3]);

            //I'm way too lazy to figure out which dreame model uses which order of coordinates
            const xCoords = [pA.x, pB.x].sort((a, b) => {
                return a-b;
            });
            const yCoords = [pA.y, pB.y].sort((a, b) => {
                return a-b;
            });


            return new mapEntities.PolygonMapEntity({
                type: type,
                points: [
                    xCoords[0], yCoords[0],
                    xCoords[1], yCoords[0],
                    xCoords[1], yCoords[1],
                    xCoords[0], yCoords[1]
                ]
            });
        });
    }

    /**
     * Parses vw.addcpt / vw.nocpt entries into carpet polygon entities.
     *
     * Entry format: [x1, y1, x2, y2, (id), (ellipse), (carpet_type), ...]
     * - ellipse (int[5]) == 1: round carpet; an ellipse inscribed in the
     *   bounding box is approximated as a polygon.
     *
     * @param {Array<Array<number>>} carpets
     * @param {boolean} isNoCarpet true for vw.nocpt (user-marked no-carpet zones)
     * @returns {Array<import("../../entities/map/entities/PolygonMapEntity")>}
     */
    static PARSE_CARPETS(carpets, isNoCarpet) {
        return carpets.map(c => {
            const pA = DreameMapParser.CONVERT_TO_VALETUDO_COORDINATES(c[0], c[1]);
            const pB = DreameMapParser.CONVERT_TO_VALETUDO_COORDINATES(c[2], c[3]);

            const xCoords = [pA.x, pB.x].sort((a, b) => {
                return a-b;
            });
            const yCoords = [pA.y, pB.y].sort((a, b) => {
                return a-b;
            });

            const ellipse = c.length > 5 && String(c[5]) === "1";

            const metaData = {
                noCarpet: isNoCarpet
            };

            if (c.length > 4 && c[4] !== null && c[4] !== undefined) {
                metaData.id = c[4];
            }
            if (ellipse) {
                metaData.ellipse = true;
            }
            if (c.length > 6 && c[6] !== null && c[6] !== undefined) {
                metaData.carpetType = c[6];
            }

            let points;

            if (ellipse) {
                // Approximate the ellipse inscribed in the bounding box as a polygon
                const centerX = (xCoords[0] + xCoords[1]) / 2;
                const centerY = (yCoords[0] + yCoords[1]) / 2;
                const radiusX = (xCoords[1] - xCoords[0]) / 2;
                const radiusY = (yCoords[1] - yCoords[0]) / 2;

                points = [];

                const SEGMENTS = 48;

                for (let i = 0; i < SEGMENTS; i++) {
                    const angle = (i / SEGMENTS) * 2 * Math.PI;

                    points.push(
                        Math.round(centerX + radiusX * Math.cos(angle)),
                        Math.round(centerY + radiusY * Math.sin(angle))
                    );
                }
            } else {
                points = [
                    xCoords[0], yCoords[0],
                    xCoords[1], yCoords[0],
                    xCoords[1], yCoords[1],
                    xCoords[0], yCoords[1]
                ];
            }

            return new mapEntities.PolygonMapEntity({
                type: mapEntities.PolygonMapEntity.TYPE.CARPET,
                points: points,
                metaData: metaData
            });
        });
    }

    static PARSE_LINES(parsedHeader, lines, type) {
        return lines.map(a => {
            const pA = DreameMapParser.CONVERT_TO_VALETUDO_COORDINATES(a[0], a[1]);
            const pB = DreameMapParser.CONVERT_TO_VALETUDO_COORDINATES(a[2], a[3]);


            return new mapEntities.LineMapEntity({
                type: type,
                points: [pA.x,pA.y,pB.x,pB.y]
            });
        });
    }

    /**
     * Parses the walls_info object from the map payload. Contains LIDAR-detected
     * physical walls and doors, organized by storey and room.
     *
     * @param {object} parsedHeader
     * @param {object} wallsInfo
     * @returns {Array<import("../../entities/map/entities/LineMapEntity")>}
     */
    static PARSE_WALLS_INFO(parsedHeader, wallsInfo) {
        const entities = [];

        if (!wallsInfo || !Array.isArray(wallsInfo.storeys)) {
            return entities;
        }

        wallsInfo.storeys.forEach(storey => {
            if (Array.isArray(storey.rooms)) {
                storey.rooms.forEach(room => {
                    if (Array.isArray(room.walls)) {
                        room.walls.forEach(wall => {
                            const pA = DreameMapParser.CONVERT_TO_VALETUDO_COORDINATES(
                                wall.beg_pt_x,
                                wall.beg_pt_y
                            );
                            const pB = DreameMapParser.CONVERT_TO_VALETUDO_COORDINATES(
                                wall.end_pt_x,
                                wall.end_pt_y
                            );

                            /*
                             * Skip degenerate "walls" with identical start and
                             * end points. The L40 firmware emits those (10 in the
                             * reference dump); they are points, not walls, and
                             * cannot be meaningfully displayed or edited.
                             */
                            if (pA.x === pB.x && pA.y === pB.y) {
                                return;
                            }

                            entities.push(new mapEntities.LineMapEntity({
                                type: mapEntities.LineMapEntity.TYPE.DETECTED_WALL,
                                points: [pA.x, pA.y, pB.x, pB.y],
                                metaData: {
                                    roomId: room.room_id,
                                    floorType: room.floor_type,
                                    wallType: wall.type,
                                    normalX: wall.normal_x,
                                    normalY: wall.normal_y
                                }
                            }));
                        });
                    }
                });
            }

            if (Array.isArray(storey.doors)) {
                storey.doors.forEach(door => {
                    const pA = DreameMapParser.CONVERT_TO_VALETUDO_COORDINATES(
                        door.beg_pt_x,
                        door.beg_pt_y
                    );
                    const pB = DreameMapParser.CONVERT_TO_VALETUDO_COORDINATES(
                        door.end_pt_x,
                        door.end_pt_y
                    );

                    // Skip degenerate doors (start == end), same rationale as walls
                    if (pA.x === pB.x && pA.y === pB.y) {
                        return;
                    }

                    entities.push(new mapEntities.LineMapEntity({
                        type: mapEntities.LineMapEntity.TYPE.DOOR,
                        points: [pA.x, pA.y, pB.x, pB.y],
                        metaData: {
                            doorId: door.door_id,
                            neighborDoorId: door.nei_door_id,
                            doorType: door.door_type,
                            doorStatus: door.door_status
                        }
                    }));
                });
            }
        });

        return entities;
    }

    static PARSE_RAMPS(parsedHeader, ramps) {
        return ramps.map(r => {
            const pA = DreameMapParser.CONVERT_TO_VALETUDO_COORDINATES(r[0], r[1]);
            const pB = DreameMapParser.CONVERT_TO_VALETUDO_COORDINATES(r[2], r[3]);
            const angle = r[4];

            const minX = Math.min(pA.x, pB.x);
            const minY = Math.min(pA.y, pB.y);
            const maxX = Math.max(pA.x, pB.x);
            const maxY = Math.max(pA.y, pB.y);

            const corners = [
                { x: minX, y: minY },
                { x: maxX, y: minY },
                { x: maxX, y: maxY },
                { x: minX, y: maxY }
            ];

            const centerX = (minX + maxX) / 2;
            const centerY = (minY + maxY) / 2;
            const angleRad = -angle * Math.PI / 180;

            const rotatedCorners = corners.map(point => {
                const translatedX = point.x - centerX;
                const translatedY = point.y - centerY;

                const rotatedX = translatedX * Math.cos(angleRad) - translatedY * Math.sin(angleRad);
                const rotatedY = translatedX * Math.sin(angleRad) + translatedY * Math.cos(angleRad);

                return {
                    x: Math.round(rotatedX + centerX),
                    y: Math.round(rotatedY + centerY)
                };
            });

            return new mapEntities.PolygonMapEntity({
                type: mapEntities.PolygonMapEntity.TYPE.RAMP,
                points: [
                    rotatedCorners[0].x, rotatedCorners[0].y,
                    rotatedCorners[1].x, rotatedCorners[1].y,
                    rotatedCorners[2].x, rotatedCorners[2].y,
                    rotatedCorners[3].x, rotatedCorners[3].y
                ],
                metaData: {
                    angle: angle
                }
            });
        });
    }

    /**
     * Uploaded dreame Maps are actually base64url strings of zlib compressed data
     *
     * https://tools.ietf.org/html/rfc4648#section-5
     *
     *
     *
     * @param {Buffer|string} data
     * @returns {Promise<Buffer|null>}
     */
    static async PREPROCESS(data) {
        // As string.toString() is a no-op, we don't need to check the type beforehand
        const base64String = data.toString().replace(/_/g, "/").replace(/-/g, "+");

        try {
            // intentional return await
            return await new Promise((resolve, reject) => {
                zlib.inflate(Buffer.from(base64String, "base64"), (err, result) => {
                    if (!err) {
                        resolve(result);
                    } else {
                        reject(err);
                    }
                });
            });
        } catch (e) {
            Logger.error("Error while preprocessing map", e);

            return null;
        }
    }
}

const PIXEL_TYPES = Object.freeze({
    NONE: 0,
    FLOOR: 1,
    WALL: 2,
    CARPET: 3
});

const FRAME_TYPES = Object.freeze({
    I: 73,
    P: 80
});

const PATH_REGEX = /(?<operator>[SMWL])(?<x>-?\d+),(?<y>-?\d+)/g;
const PATH_OPERATORS = {
    START: "S",
    MOP_START: "M",
    DUAL_START: "W",
    RELATIVE_LINE: "L"
};

/**
 *  @typedef {string} MapDataType
 *  @enum {string}
 *
 */
const MAP_DATA_TYPES = Object.freeze({
    REGULAR: "regular",
    RISM: "rism" //Room-information Saved Map
});

const HALF_INT16 = 32768;
const HALF_INT16_UPPER_HALF = 32767;
const HEADER_SIZE = 27;
const MAX_X = Math.round(((HALF_INT16 + HALF_INT16_UPPER_HALF)/10));
const MAX_Y = Math.round(((HALF_INT16 + HALF_INT16_UPPER_HALF)/10));

DreameMapParser.HALF_INT16 = HALF_INT16;

/**
 * Dreame coordinates are signed INT16. Valetudo coordinates are unsigned
 * Therefore, every absolute position needs to be shifted by half an INT16
 *
 * The valetudo map origin is in the top left corner
 * The dreame map origin is in the bottom left corner
 *
 * Therefore, we need to flip this and every Y coordinate
 *
 *
 * @param {number} x
 * @param {number} y
 * @returns {{x: number, y: number}}
 */
DreameMapParser.CONVERT_TO_VALETUDO_COORDINATES = function(x, y) {
    return {
        x: Math.round((x + HALF_INT16)/10),
        y: MAX_Y - Math.round((y + HALF_INT16)/10)
    };
};

/**
 *
 * @param {number} x
 * @param {number} y
 * @returns {{x: number, y: number}}
 */
DreameMapParser.CONVERT_TO_DREAME_COORDINATES = function(x, y) {
    return {
        x: (x*10) - HALF_INT16,
        y: (-1 * HALF_INT16) - ((y - MAX_Y) * 10) //thanks denna!
    };
};

/**
 * @param {number} angle
 * @return {number}
 */
DreameMapParser.CONVERT_ANGLE_TO_VALETUDO = function(angle) {
    //This flips the angle at the Y-axis due to our different coordinate system and then substracts 90° from it
    return ((angle < 180 ? 180 - angle : 360 - angle + 180) + 270) % 360;
};

const HIDDEN_OBSTACLE_TYPES = ["200", "204"];
const OBSTACLE_ID_NAMESPACE = "f90e13dc-3728-4267-bd90-43caa3f460e5";

module.exports = DreameMapParser;
