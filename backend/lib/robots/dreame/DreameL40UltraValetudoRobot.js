const capabilities = require("./capabilities");
const CleaningStrategyCapability = require("../../core/capabilities/CleaningStrategyCapability");
const CleaningTemplatesCapability = require("../../core/capabilities/CleaningTemplatesCapability");
const DreameGen2ValetudoRobot = require("./DreameGen2ValetudoRobot");
const DreameGen4ValetudoRobot = require("./DreameGen4ValetudoRobot");

const DreameQuirkFactory = require("./DreameQuirkFactory");
const DreameValetudoRobot = require("./DreameValetudoRobot");
const entities = require("../../entities");
const ExperimentalSettingsCapability = require("../../core/capabilities/ExperimentalSettingsCapability");
const LinuxDuststreamingCapability = require("../common/linuxCapabilities/LinuxDuststreamingCapability");
const Logger = require("../../Logger");
const MiioValetudoRobot = require("../MiioValetudoRobot");
const QuirksCapability = require("../../core/capabilities/QuirksCapability");
const ValetudoMapAnnotation = require("../../entities/core/ValetudoMapAnnotation");
const ValetudoSelectionPreset = require("../../entities/core/ValetudoSelectionPreset");
const {IMAGE_FILE_FORMAT} = require("../../utils/const");

const stateAttrs = entities.state.attributes;

class DreameL40UltraValetudoRobot extends DreameGen4ValetudoRobot {

    /**
     *
     * @param {object} options
     * @param {import("../../Configuration")} options.config
     * @param {import("../../ValetudoEventStore")} options.valetudoEventStore
     */
    constructor(options) {
        super(
            Object.assign(
                {},
                {
                    operationModes: Object.freeze({
                        [stateAttrs.PresetSelectionStateAttribute.MODE.VACUUM_AND_MOP]: 0,
                        [stateAttrs.PresetSelectionStateAttribute.MODE.MOP]: 1,
                        [stateAttrs.PresetSelectionStateAttribute.MODE.VACUUM]: 2,
                        [stateAttrs.PresetSelectionStateAttribute.MODE.VACUUM_THEN_MOP]: 3,
                    }),
                    highResolutionWaterGrades: true
                },
                options,
            )
        );

        this.registerCapability(new capabilities.DreameMapSegmentationCapability({
            robot: this,
            miot_actions: {
                start: {
                    siid: DreameGen2ValetudoRobot.MIOT_SERVICES.VACUUM_2.SIID,
                    aiid: DreameGen2ValetudoRobot.MIOT_SERVICES.VACUUM_2.ACTIONS.START.AIID
                },
                /*
                 * MAP edit action for hiding/showing segments.
                 * Firmware key "delsr" - see DreameMapSegmentationCapability.
                 */
                map_edit: {
                    siid: DreameGen2ValetudoRobot.MIOT_SERVICES.MAP.SIID,
                    aiid: DreameGen2ValetudoRobot.MIOT_SERVICES.MAP.ACTIONS.EDIT.AIID
                }
            },
            miot_properties: {
                mode: {
                    piid: DreameGen2ValetudoRobot.MIOT_SERVICES.VACUUM_2.PROPERTIES.MODE.PIID
                },
                additionalCleanupParameters: {
                    piid: DreameGen2ValetudoRobot.MIOT_SERVICES.VACUUM_2.PROPERTIES.ADDITIONAL_CLEANUP_PROPERTIES.PIID
                },
                mapDetails: {
                    piid: DreameGen2ValetudoRobot.MIOT_SERVICES.MAP.PROPERTIES.MAP_DETAILS.PIID
                },
                actionResult: {
                    piid: DreameGen2ValetudoRobot.MIOT_SERVICES.MAP.PROPERTIES.ACTION_RESULT.PIID
                }
            },
            segmentCleaningModeId: 18,
            iterationsSupported: 4,
            customOrderSupported: true,
            newOrder: true
        }));


        const quirkFactory = new DreameQuirkFactory({
            robot: this
        });

        this.registerCapability(new capabilities.DreameWaterUsageControlCapability({
            robot: this,
            presets: Object.keys(this.waterGrades).map(k => {
                return new ValetudoSelectionPreset({name: k, value: this.waterGrades[k]});
            }),
            siid: DreameGen2ValetudoRobot.MIOT_SERVICES.MOP_EXPANSION.SIID,
            piid: DreameGen2ValetudoRobot.MIOT_SERVICES.MOP_EXPANSION.PROPERTIES.HIGH_RES_WATER_USAGE.PIID
        }));

        this.registerCapability(new capabilities.DreameZoneCleaningCapability({
            robot: this,
            miot_actions: {
                start: {
                    siid: DreameGen2ValetudoRobot.MIOT_SERVICES.VACUUM_2.SIID,
                    aiid: DreameGen2ValetudoRobot.MIOT_SERVICES.VACUUM_2.ACTIONS.START.AIID
                }
            },
            miot_properties: {
                mode: {
                    piid: DreameGen2ValetudoRobot.MIOT_SERVICES.VACUUM_2.PROPERTIES.MODE.PIID
                },
                additionalCleanupParameters: {
                    piid: DreameGen2ValetudoRobot.MIOT_SERVICES.VACUUM_2.PROPERTIES.ADDITIONAL_CLEANUP_PROPERTIES.PIID
                }
            },
            zoneCleaningModeId: 19,
            maxZoneCount: 4,
            addToActiveCleaning: true
        }));

        this.registerCapability(new capabilities.DreameConsumableMonitoringCapability({
            robot: this,
            miot_properties: {
                main_brush: {
                    siid: DreameGen2ValetudoRobot.MIOT_SERVICES.MAIN_BRUSH.SIID,
                    piid: DreameGen2ValetudoRobot.MIOT_SERVICES.MAIN_BRUSH.PROPERTIES.TIME_LEFT.PIID
                },
                side_brush: {
                    siid: DreameGen2ValetudoRobot.MIOT_SERVICES.SIDE_BRUSH.SIID,
                    piid: DreameGen2ValetudoRobot.MIOT_SERVICES.SIDE_BRUSH.PROPERTIES.TIME_LEFT.PIID
                },
                filter: {
                    siid: DreameGen2ValetudoRobot.MIOT_SERVICES.FILTER.SIID,
                    piid: DreameGen2ValetudoRobot.MIOT_SERVICES.FILTER.PROPERTIES.TIME_LEFT.PIID
                },
                sensor: {
                    siid: DreameGen2ValetudoRobot.MIOT_SERVICES.SENSOR.SIID,
                    piid: DreameGen2ValetudoRobot.MIOT_SERVICES.SENSOR.PROPERTIES.TIME_LEFT.PIID
                },
                wheel: {
                    siid: DreameGen2ValetudoRobot.MIOT_SERVICES.WHEEL.SIID,
                    piid: DreameGen2ValetudoRobot.MIOT_SERVICES.WHEEL.PROPERTIES.TIME_LEFT.PIID
                }
            },
            miot_actions: {
                reset_main_brush: {
                    siid: DreameGen2ValetudoRobot.MIOT_SERVICES.MAIN_BRUSH.SIID,
                    aiid: DreameGen2ValetudoRobot.MIOT_SERVICES.MAIN_BRUSH.ACTIONS.RESET.AIID
                },
                reset_side_brush: {
                    siid: DreameGen2ValetudoRobot.MIOT_SERVICES.SIDE_BRUSH.SIID,
                    aiid: DreameGen2ValetudoRobot.MIOT_SERVICES.SIDE_BRUSH.ACTIONS.RESET.AIID
                },
                reset_filter: {
                    siid: DreameGen2ValetudoRobot.MIOT_SERVICES.FILTER.SIID,
                    aiid: DreameGen2ValetudoRobot.MIOT_SERVICES.FILTER.ACTIONS.RESET.AIID
                },
                reset_sensor: {
                    siid: DreameGen2ValetudoRobot.MIOT_SERVICES.SENSOR.SIID,
                    aiid: DreameGen2ValetudoRobot.MIOT_SERVICES.SENSOR.ACTIONS.RESET.AIID
                },
                reset_wheel: {
                    siid: DreameGen2ValetudoRobot.MIOT_SERVICES.WHEEL.SIID,
                    aiid: DreameGen2ValetudoRobot.MIOT_SERVICES.WHEEL.ACTIONS.RESET.AIID
                }
            },
        }));

        this.registerCapability(new capabilities.DreameOperationModeControlCapability({
            robot: this,
            presets: Object.keys(this.operationModes).map(k => {
                return new ValetudoSelectionPreset({name: k, value: this.operationModes[k]});
            }),
            siid: DreameGen2ValetudoRobot.MIOT_SERVICES.VACUUM_2.SIID,
            piid: DreameGen2ValetudoRobot.MIOT_SERVICES.VACUUM_2.PROPERTIES.MOP_DOCK_SETTINGS.PIID
        }));

        this.registerCapability(new capabilities.DreameCarpetSensorModeControlCapability({
            robot: this,
            liftSupported: true,
            detachSupported: true
        }));

        this.registerCapability(new capabilities.DreameObstacleImagesCapability({
            robot: this,
            fileFormat: IMAGE_FILE_FORMAT.JPG,
            dimensions: {
                width: 672,
                height: 504
            }
        }));

        this.registerCapability(new LinuxDuststreamingCapability({
            robot: this,
            platform: LinuxDuststreamingCapability.PLATFORM.DREAME_MR813,
            device: "/dev/video0",
            dimensions: {
                width: 640,
                height: 480
            }
        }));

        this.registerCapability(new capabilities.DreameMapSegmentMaterialControlCapability({
            robot: this,
            miot_actions: {
                map_edit: {
                    siid: DreameGen2ValetudoRobot.MIOT_SERVICES.MAP.SIID,
                    aiid: DreameGen2ValetudoRobot.MIOT_SERVICES.MAP.ACTIONS.EDIT.AIID
                }
            },
            miot_properties: {
                mapDetails: {
                    piid: DreameGen2ValetudoRobot.MIOT_SERVICES.MAP.PROPERTIES.MAP_DETAILS.PIID
                },
                actionResult: {
                    piid: DreameGen2ValetudoRobot.MIOT_SERVICES.MAP.PROPERTIES.ACTION_RESULT.PIID
                }
            },
            supportedMaterials: [
                capabilities.DreameMapSegmentMaterialControlCapability.MATERIAL.GENERIC,
                capabilities.DreameMapSegmentMaterialControlCapability.MATERIAL.TILE,
                capabilities.DreameMapSegmentMaterialControlCapability.MATERIAL.WOOD_VERTICAL,
                capabilities.DreameMapSegmentMaterialControlCapability.MATERIAL.WOOD_HORIZONTAL,
                capabilities.DreameMapSegmentMaterialControlCapability.MATERIAL.CARPET,
                capabilities.DreameMapSegmentMaterialControlCapability.MATERIAL.CARPET_LOW,
                capabilities.DreameMapSegmentMaterialControlCapability.MATERIAL.CARPET_HIGH,
            ]
        }));

        /*
         * Experimental room type management. Reading seg_inf.type is
         * confirmed live on this model; the write path follows the dreame-vacuum
         * reference wire format (nsr with type+index+mapid) and still requires
         * live verification, hence the feature is gated behind the experimental
         * "Room type management" toggle (default: off).
         *
         * Writable room types are 1-15 per the reference implementation
         * (Tasshack/dreame-vacuum types.py; firmware name table in MT_SendAreaInfo
         * confirms the range). Type 0 is the custom-name mode and is handled by
         * the rename capability, not here. Firmware evidence on this model:
         * seg_inf.type values 4, 5, 6, 8 observed live; the CleanGenius cleanset
         * table (GetAmazingCleanCleansets) only covers indices 0-8 and clamps
         * higher types (9-14 -> 0, 15 -> 2).
         */
        const mapSegmentTypeCapability = new capabilities.DreameMapSegmentTypeCapability({
            robot: this,
            miot_actions: {
                map_edit: {
                    siid: DreameGen2ValetudoRobot.MIOT_SERVICES.MAP.SIID,
                    aiid: DreameGen2ValetudoRobot.MIOT_SERVICES.MAP.ACTIONS.EDIT.AIID
                }
            },
            miot_properties: {
                mapDetails: {
                    piid: DreameGen2ValetudoRobot.MIOT_SERVICES.MAP.PROPERTIES.MAP_DETAILS.PIID
                },
                actionResult: {
                    piid: DreameGen2ValetudoRobot.MIOT_SERVICES.MAP.PROPERTIES.ACTION_RESULT.PIID
                }
            },
            supportedTypes: [
                {value: 1, label: "Living Room"},
                {value: 2, label: "Bedroom"},
                {value: 3, label: "Study"},
                {value: 4, label: "Kitchen"},
                {value: 5, label: "Dining Room"},
                {value: 6, label: "Bathroom"},
                {value: 7, label: "Balcony"},
                {value: 8, label: "Corridor"},
                {value: 9, label: "Utility Room"},
                {value: 10, label: "Closet"},
                {value: 11, label: "Meeting Room"},
                {value: 12, label: "Office"},
                {value: 13, label: "Fitness Area"},
                {value: 14, label: "Recreation Area"},
                {value: 15, label: "Secondary Bedroom"}
            ]
        });
        this.registerCapability(mapSegmentTypeCapability);

        /*
         * Experimental furniture management. Reading furniture data
         * (funiture_info / ai_furniture*) from the map payload follows the
         * dreame-vacuum reference implementation. The write path uses
         * "mapfurniture_v2" via the firmware's map edit interface; the entry
         * format implemented here is live-verified on the L40 Ultra. The feature is gated behind the experimental
         * "Furniture management" toggle (default: off).
         *
         * Furniture is distinct from automatically detected obstacles
         * (ai_obstacle): furniture is manually placed by the user, obstacles
         * are detected by the AI camera during cleaning.
         */
        const mapFurnitureCapability = new capabilities.DreameMapFurnitureCapability({
            robot: this,
            miot_actions: {
                map_edit: {
                    siid: DreameGen2ValetudoRobot.MIOT_SERVICES.MAP.SIID,
                    aiid: DreameGen2ValetudoRobot.MIOT_SERVICES.MAP.ACTIONS.EDIT.AIID
                }
            },
            miot_properties: {
                mapDetails: {
                    piid: DreameGen2ValetudoRobot.MIOT_SERVICES.MAP.PROPERTIES.MAP_DETAILS.PIID
                },
                actionResult: {
                    piid: DreameGen2ValetudoRobot.MIOT_SERVICES.MAP.PROPERTIES.ACTION_RESULT.PIID
                }
            }
        });
        this.registerCapability(mapFurnitureCapability);

        /*
         * Experimental map structure editing. Reading walls_info
         * (LIDAR-detected walls and doors) is implemented in DreameMapParser.
         * The write path uses "wallInfoV3" (round-trip of the walls_info
         * format) and "doorInfoV3" (8-int arrays) as read by
         * the firmware's map edit interface. The exact write semantics are not
         * yet live-verified, hence the feature is gated behind the experimental
         * "Map structure editing" toggle (default: off).
         *
         * Detected walls/doors are distinct from user-drawn virtual walls
         * (vw.line) and restricted zones (vw.rect, vw.mop).
         */
        const mapStructureEditCapability = new capabilities.DreameMapStructureEditCapability({
            robot: this,
            miot_actions: {
                map_edit: {
                    siid: DreameGen2ValetudoRobot.MIOT_SERVICES.MAP.SIID,
                    aiid: DreameGen2ValetudoRobot.MIOT_SERVICES.MAP.ACTIONS.EDIT.AIID
                }
            },
            miot_properties: {
                mapDetails: {
                    piid: DreameGen2ValetudoRobot.MIOT_SERVICES.MAP.PROPERTIES.MAP_DETAILS.PIID
                },
                actionResult: {
                    piid: DreameGen2ValetudoRobot.MIOT_SERVICES.MAP.PROPERTIES.ACTION_RESULT.PIID
                }
            }
        });
        this.registerCapability(mapStructureEditCapability);

        /*
         * Map snapshot backup/restore. Filesystem-based approach:
         * copies /data/ri.dat and /data/DivideMap/ to /data/valetudo_map_snapshots/.
         * The Dreame firmware does not expose map backup/restore via a documented
         * MIoT action (unlike Roborock's get_recover_maps/recover_map).
         * After restore, a robot reboot is required for the firmware to reload
         * the map from the restored persistence file.
         */
        this.registerCapability(new capabilities.DreameMapSnapshotCapability({
            robot: this
        }));

        /*
         * Pixel-level map editor. Edits the map persistence file
         * /data/ri/<mapid>.dat2 via DreameMapFileAdapter (byte-preserving
         * frame writer) and the PNG layers via DreameMapPngAdapter.
         * Gated behind robot.implementationSpecificConfig.mapPixelEditEnabled
         * (default: off) because writing the persistence file directly
         * bypasses firmware validation.
         */
        this.registerCapability(new capabilities.DreameMapPixelEditCapability({
            robot: this
        }));

        /*
         * Manual carpet management. Write format verified live on
         * FW 4.3.9_1782: {"cpt": {"addcpt": [[x1,y1,x2,y2,id,(ellipse)]]}}
         * via MIoT MAP EDIT (siid 6, aiid 2, piid 4), full-replace semantics.
         * The map payload reports carpets under vw.addcpt/vw.nocpt, which
         * DreameMapParser reads into carpet entities.
         */
        this.registerCapability(new capabilities.DreameMapCarpetCapability({
            robot: this,
            miot_actions: {
                map_edit: {
                    siid: DreameGen2ValetudoRobot.MIOT_SERVICES.MAP.SIID,
                    aiid: DreameGen2ValetudoRobot.MIOT_SERVICES.MAP.ACTIONS.EDIT.AIID
                }
            },
            miot_properties: {
                mapDetails: {
                    piid: DreameGen2ValetudoRobot.MIOT_SERVICES.MAP.PROPERTIES.MAP_DETAILS.PIID
                },
                actionResult: {
                    piid: DreameGen2ValetudoRobot.MIOT_SERVICES.MAP.PROPERTIES.ACTION_RESULT.PIID
                }
            }
        }));
        /**
         * Experimental stain/particle marker simulation.
         *
         * Valetudo-local simulation of the nine ai_obstacle marker types.
         * Display only - no write path to the firmware is confirmed.
         * Gated behind the "Stain marker simulation" toggle (default: off).
         */
        const mapStainMarkerCapability = new capabilities.DreameMapStainMarkerCapability({
            robot: this
        });
        this.registerCapability(mapStainMarkerCapability);

        this.registerCapability(new capabilities.DreameMapAnnotationsCapability({
            robot: this,
            supportedAnnotationTypes: [
                ValetudoMapAnnotation.TYPE.THRESHOLD,
                ValetudoMapAnnotation.TYPE.UNPASSABLE_THRESHOLD,
                ValetudoMapAnnotation.TYPE.CURTAIN,
                ValetudoMapAnnotation.TYPE.RAMP,
            ],
            miot_actions: {
                map_edit: {
                    siid: DreameL40UltraValetudoRobot.MIOT_SERVICES.MAP.SIID,
                    aiid: DreameL40UltraValetudoRobot.MIOT_SERVICES.MAP.ACTIONS.EDIT.AIID
                }
            },
            miot_properties: {
                mapDetails: {
                    piid: DreameL40UltraValetudoRobot.MIOT_SERVICES.MAP.PROPERTIES.MAP_DETAILS.PIID
                },
                actionResult: {
                    piid: DreameL40UltraValetudoRobot.MIOT_SERVICES.MAP.PROPERTIES.ACTION_RESULT.PIID
                }
            }
        }));


        [
            capabilities.DreameCarpetModeControlCapability,
            capabilities.DreameKeyLockCapability,
            capabilities.DreameAutoEmptyDockManualTriggerCapability,
            capabilities.DreameMopDockCleanManualTriggerCapability,
            capabilities.DreameMopDockDryManualTriggerCapability,
            capabilities.DreameAICameraGoToLocationCapability,
            capabilities.DreameAICameraLineLaserObstacleAvoidanceControlCapability,
            capabilities.DreamePetObstacleAvoidanceControlCapability,
            capabilities.DreameCollisionAvoidantNavigationControlCapability,
            capabilities.DreameAutoEmptyDockAutoEmptyIntervalControlCapabilityV2,
            capabilities.DreameMopExtensionControlCapabilityV2,
            capabilities.DreameCameraLightControlCapability,
            capabilities.DreameMopDockMopWashTemperatureControlCapabilityV2,
            capabilities.DreameMopTwistControlCapabilityV2,
            capabilities.DreameMopExtensionFurnitureLegHandlingControlCapability,
            capabilities.DreameMopDockMopAutoDryingControlCapability,
            capabilities.DreameFloorMaterialDirectionAwareNavigationControlCapability,
            capabilities.DreameCleanRouteControlCapabilityV2,
            capabilities.DreameMopDockMopDryingTimeControlCapability,
        ].forEach(capability => {
            this.registerCapability(new capability({robot: this}));
        });

        this.registerCapability(new QuirksCapability({
            robot: this,
            quirks: [
                quirkFactory.getQuirk(DreameQuirkFactory.KNOWN_QUIRKS.CARPET_MODE_SENSITIVITY),
                quirkFactory.getQuirk(DreameQuirkFactory.KNOWN_QUIRKS.MOP_DOCK_MOP_CLEANING_FREQUENCY),
                quirkFactory.getQuirk(DreameQuirkFactory.KNOWN_QUIRKS.MOP_DOCK_DETERGENT),
                quirkFactory.getQuirk(DreameQuirkFactory.KNOWN_QUIRKS.MOP_DOCK_WET_DRY_SWITCH),
                quirkFactory.getQuirk(DreameQuirkFactory.KNOWN_QUIRKS.MOP_DOCK_AUTO_REPAIR_TRIGGER),
                quirkFactory.getQuirk(DreameQuirkFactory.KNOWN_QUIRKS.DRAIN_INTERNAL_WATER_TANK),
                quirkFactory.getQuirk(DreameQuirkFactory.KNOWN_QUIRKS.CARPET_DETECTION_AUTO_DEEP_CLEANING),
                quirkFactory.getQuirk(DreameQuirkFactory.KNOWN_QUIRKS.MOP_DOCK_WATER_USAGE),
                quirkFactory.getQuirk(DreameQuirkFactory.KNOWN_QUIRKS.SIDE_BRUSH_EXTEND),
                quirkFactory.getQuirk(DreameQuirkFactory.KNOWN_QUIRKS.EDGE_EXTENSION_FREQUENCY),
                quirkFactory.getQuirk(DreameQuirkFactory.KNOWN_QUIRKS.DETACH_MOPS),
                quirkFactory.getQuirk(DreameQuirkFactory.KNOWN_QUIRKS.MOP_DOCK_CLEANING_PROCESS_TRIGGER),
                quirkFactory.getQuirk(DreameQuirkFactory.KNOWN_QUIRKS.WATER_HOOKUP_TEST_TRIGGER),
                quirkFactory.getQuirk(DreameQuirkFactory.KNOWN_QUIRKS.SIDE_BRUSH_ON_CARPET),
                quirkFactory.getQuirk(DreameQuirkFactory.KNOWN_QUIRKS.CARPET_FIRST),
                quirkFactory.getQuirk(DreameQuirkFactory.KNOWN_QUIRKS.FAN_SPEED_ONE_TIME_TURBO),
            ]
        }));

        /**
         * Cleaning templates: named cleaning jobs with per-clean settings,
         * executed from the quick-access UI. Works through the existing capabilities,
         * restores the previous settings after the cleanup has ended.
         */
        this.registerCapability(new CleaningTemplatesCapability({
            robot: this
        }));

        const cleanGenius = quirkFactory.getQuirk(DreameQuirkFactory.KNOWN_QUIRKS.CLEAN_GENIUS);
        const cleaningStrategy = new CleaningStrategyCapability({
            robot: this,
            strategy: cleanGenius,
            quirks: [
                cleanGenius,
                quirkFactory.getQuirk(DreameQuirkFactory.KNOWN_QUIRKS.CLEAN_GENIUS_ORDER),
                quirkFactory.getQuirk(DreameQuirkFactory.KNOWN_QUIRKS.AUTO_RECLEANING),
                quirkFactory.getQuirk(DreameQuirkFactory.KNOWN_QUIRKS.AUTO_REWASHING),
                quirkFactory.getQuirk(DreameQuirkFactory.KNOWN_QUIRKS.STAIN_RECOGNITION),
                quirkFactory.getQuirk(DreameQuirkFactory.KNOWN_QUIRKS.LARGE_PARTICLES_BOOST),
            ]
        });
        this.registerCapability(cleaningStrategy);

        this.registerCapability(new ExperimentalSettingsCapability({
            robot: this,
            quirks: [
                cleaningStrategy.getVisibilityQuirk(),
                mapSegmentTypeCapability.getVisibilityQuirk(),
                mapFurnitureCapability.getVisibilityQuirk(),
                mapStructureEditCapability.getVisibilityQuirk(),
                mapStainMarkerCapability.getVisibilityQuirk(),
                quirkFactory.getQuirk(DreameQuirkFactory.KNOWN_QUIRKS.OBSTACLE_RETRY_CLEAN_LATER),
            ]
        }));

        this.state.upsertFirstMatchingAttribute(new entities.state.attributes.DockStatusStateAttribute({
            value: entities.state.attributes.DockStatusStateAttribute.VALUE.IDLE
        }));


    }

    get shouldDisableCleanGenius() {
        return !CleaningStrategyCapability.isEnabled(this.config);
    }

    parseAndUpdateState(data) {
        if (!Array.isArray(data)) {
            Logger.error("Received non-array state", data);
            return;
        }

        // Filter out everything that might confuse the regular state parsing
        return super.parseAndUpdateState(data.filter(e => {
            return (
                !(
                    e.siid === DreameGen2ValetudoRobot.MIOT_SERVICES.VACUUM_2.SIID &&
                    e.piid === DreameGen2ValetudoRobot.MIOT_SERVICES.VACUUM_2.PROPERTIES.WATER_USAGE.PIID
                )
            );
        }));
    }

    getStatePropertiesToPoll() {
        const superProps = super.getStatePropertiesToPoll();

        return [
            ...superProps.filter(e => {
                return !(
                    e.siid === DreameGen2ValetudoRobot.MIOT_SERVICES.VACUUM_2.SIID &&
                    e.piid === DreameGen2ValetudoRobot.MIOT_SERVICES.VACUUM_2.PROPERTIES.WATER_USAGE.PIID
                );
            }),

            {
                siid: DreameGen2ValetudoRobot.MIOT_SERVICES.AUTO_EMPTY_DOCK.SIID,
                piid: DreameGen2ValetudoRobot.MIOT_SERVICES.AUTO_EMPTY_DOCK.PROPERTIES.STATE.PIID
            },
            {
                siid: DreameGen2ValetudoRobot.MIOT_SERVICES.VACUUM_2.SIID,
                piid: DreameGen2ValetudoRobot.MIOT_SERVICES.VACUUM_2.PROPERTIES.MOP_DOCK_STATUS.PIID
            },
            {
                siid: DreameGen2ValetudoRobot.MIOT_SERVICES.VACUUM_2.SIID,
                piid: DreameGen2ValetudoRobot.MIOT_SERVICES.VACUUM_2.PROPERTIES.MOP_DOCK_SETTINGS.PIID
            },

            {
                siid: DreameGen2ValetudoRobot.MIOT_SERVICES.MISC_STATES.SIID,
                piid: DreameGen2ValetudoRobot.MIOT_SERVICES.MISC_STATES.PROPERTIES.DOCK_FRESHWATER_TANK_ATTACHMENT.PIID
            },
            {
                siid: DreameGen2ValetudoRobot.MIOT_SERVICES.MISC_STATES.SIID,
                piid: DreameGen2ValetudoRobot.MIOT_SERVICES.MISC_STATES.PROPERTIES.DOCK_WASTEWATER_TANK_ATTACHMENT.PIID
            },
            {
                siid: DreameGen2ValetudoRobot.MIOT_SERVICES.MISC_STATES.SIID,
                piid: DreameGen2ValetudoRobot.MIOT_SERVICES.MISC_STATES.PROPERTIES.DOCK_DUSTBAG_ATTACHMENT.PIID
            },
            {
                siid: DreameGen2ValetudoRobot.MIOT_SERVICES.MISC_STATES.SIID,
                piid: DreameGen2ValetudoRobot.MIOT_SERVICES.MISC_STATES.PROPERTIES.DOCK_DETERGENT_ATTACHMENT.PIID
            }
        ];
    }

    getModelName() {
        return "L40 Ultra";
    }

    getModelDetails() {
        return Object.assign(
            {},
            super.getModelDetails(),
            {
                supportedAttachments: [
                    stateAttrs.AttachmentStateAttribute.TYPE.MOP,
                ],
                supportedDockComponents: [
                    stateAttrs.DockComponentStateAttribute.TYPE.WATER_TANK_CLEAN,
                    stateAttrs.DockComponentStateAttribute.TYPE.WATER_TANK_DIRTY,
                    stateAttrs.DockComponentStateAttribute.TYPE.DETERGENT,
                    stateAttrs.DockComponentStateAttribute.TYPE.DUSTBAG,
                ]
            }
        );
    }


    static IMPLEMENTATION_AUTO_DETECTION_HANDLER() {
        const deviceConf = MiioValetudoRobot.READ_DEVICE_CONF(DreameValetudoRobot.DEVICE_CONF_PATH);

        return [
            "dreame.vacuum.r2492a",
            "dreame.vacuum.r2492b",
            "dreame.vacuum.r2492j",
        ].includes(deviceConf?.model);
    }
}


module.exports = DreameL40UltraValetudoRobot;
