const crypto = require("node:crypto");
const fs = require("fs");
const Logger = require("../../../Logger");
const MapSnapshotCapability = require("../../../core/capabilities/MapSnapshotCapability");
const path = require("path");
const ValetudoMapSnapshot = require("../../../entities/core/ValetudoMapSnapshot");

/**
 * Dreame implementation of the map snapshot capability.
 *
 * Unlike Roborock (which exposes firmware-generated recovery maps via miio
 * commands "get_recover_maps"/"recover_map"), the Dreame firmware does not
 * expose map backup/restore via a documented MIoT action. Internal firmware
 * messages exist (ava_msg_map_backup, ava_indoor_map_reload_msg, pub/sub topics
 * MAP_BACKUP_INFO / MAP_RECOVER_INFO in node_msg_cvt.so, build 4.3.9_1782),
 * but their MIoT exposure is unconfirmed. Tasshack/dreame-vacuum uses
 * cloud-based recovery (vacuum_restore_map with recovery_map_index).
 *
 * This implementation therefore uses a filesystem-based approach, leveraging
 * that Valetudo runs directly on the robot:
 *
 * - Map persistence: /data/ri/ directory containing <mapid>.dat2 (live verified
 *   on L40 Ultra, firmware 4.3.9_1782: /data/ri/336.dat2 for map_id 336), plus
 *   config.json2/setting.json2. The r2416.conf key reuseinfo_fullfilename
 *   points to /data/ri.dat, but the actual persistence is the .dat2 file.
 * - Map geometry and multi-floor state: /data/map/ and /data/DivideMap/
 * - Snapshots are stored under /data/valetudo_map_snapshots/<timestamp>/
 *
 * IMPORTANT: After restoreSnapshot(), the robot must be rebooted for the
 * firmware to reload the map from the restored persistence file. A MIoT-based
 * reload trigger has not been identified yet (firmware 4.3.9_1782).
 *
 * @extends MapSnapshotCapability<import("../DreameValetudoRobot")>
 */
class DreameMapSnapshotCapability extends MapSnapshotCapability {
    /**
     * @param {object} options
     * @param {import("../DreameValetudoRobot")} options.robot
     */
    constructor(options) {
        super(options);

        this.snapshotBaseDir = "/data/valetudo_map_snapshots";
        this.mapPersistenceDir = "/data/ri";
        this.multiFloorMapDir = "/data/DivideMap";
        this.mapGeometryDir = "/data/map";
    }

    /**
     * Lists all available map snapshots stored on the filesystem.
     *
     * @returns {Promise<Array<ValetudoMapSnapshot>>}
     */
    async getSnapshots() {
        try {
            if (!fs.existsSync(this.snapshotBaseDir)) {
                return [];
            }

            const entries = fs.readdirSync(this.snapshotBaseDir, {withFileTypes: true});

            return entries
                .filter(e => e.isDirectory() && e.name.startsWith("snapshot_"))
                .map(e => {
                    const snapshotPath = path.join(this.snapshotBaseDir, e.name);
                    const stat = fs.statSync(snapshotPath);

                    return new ValetudoMapSnapshot({
                        id: e.name,
                        timestamp: stat.mtime
                    });
                })
                .sort((a, b) => (b.timestamp?.getTime() ?? 0) - (a.timestamp?.getTime() ?? 0));
        } catch (e) {
            Logger.warn("Failed to list map snapshots", e);
            return [];
        }
    }

    /**
     * Creates a new map snapshot by copying the current map persistence files.
     *
     * Note: This method is not part of the core MapSnapshotCapability
     * abstraction (which assumes firmware-generated snapshots). It is exposed
     * via a custom router endpoint.
     *
     * @returns {Promise<ValetudoMapSnapshot>}
     */
    async createSnapshot() {
        return this.saveSnapshot();
    }

    /**
     * @private
     * @returns {Array<{name: string, active: string}>}
     */
    getMapDirectories() {
        return [
            {name: "ri", active: this.mapPersistenceDir},
            {name: "map", active: this.mapGeometryDir},
            {name: "DivideMap", active: this.multiFloorMapDir}
        ];
    }

    /**
     * @private
     * @param {string} directory
     */
    assertMapPersistence(directory) {
        const hasMapFile = fs.readdirSync(directory, {withFileTypes: true}).some(entry => {
            return entry.isFile() && entry.name.endsWith(".dat2") && fs.statSync(path.join(directory, entry.name)).size > 0;
        });

        if (!hasMapFile) {
            throw new Error("No saved map file in the ri directory");
        }
    }

    /**
     * Publish a snapshot only once every directory has been copied.
     *
     * @private
     * @returns {ValetudoMapSnapshot}
     */
    saveSnapshot() {
        const timestamp = new Date();
        fs.mkdirSync(this.snapshotBaseDir, {recursive: true});
        const staging = fs.mkdtempSync(path.join(this.snapshotBaseDir, ".snapshot-"));
        const suffix = path.basename(staging).slice(".snapshot-".length);
        const snapshotId = "snapshot_" + timestamp.toISOString().replace(/[:.]/g, "-") + "_" + suffix;

        try {
            for (const {name, active} of this.getMapDirectories()) {
                if (fs.existsSync(active)) {
                    this.copyDirSync(active, path.join(staging, name));
                }
            }

            this.assertMapPersistence(path.join(staging, "ri"));
            const files = this.getFileManifest(staging, "");
            fs.writeFileSync(path.join(staging, "manifest.json"), JSON.stringify(files));
            fs.renameSync(staging, path.join(this.snapshotBaseDir, snapshotId));
            return new ValetudoMapSnapshot({id: snapshotId, timestamp: timestamp});
        } finally {
            fs.rmSync(staging, {recursive: true, force: true});
        }
    }

    /**
     * Prepare the complete restore before switching any live directory.
     * Keep the previous directories in staging until all replacements are active.
     *
     * @param {ValetudoMapSnapshot} snapshot
     * @returns {Promise<import("../../../core/capabilities/MapSnapshotCapability").MapSnapshotRestoreResult>}
     */
    async restoreSnapshot(snapshot) {
        if (!/^snapshot_[A-Za-z0-9_-]+$/.test(snapshot.id)) {
            throw new Error("Invalid snapshot ID");
        }

        const snapshotDir = path.join(this.snapshotBaseDir, snapshot.id);
        const directories = this.getMapDirectories();
        for (const {name, active} of directories) {
            const source = path.join(snapshotDir, name);
            if ((name === "ri" || fs.existsSync(active)) && !fs.statSync(source, {throwIfNoEntry: false})?.isDirectory()) {
                throw new Error("Snapshot is missing the " + name + " directory");
            }
        }

        const staging = fs.mkdtempSync(path.join(path.dirname(this.mapPersistenceDir), ".valetudo-restore-"));
        const staged = [];
        const activated = [];
        let preserveStaging = false;

        try {
            for (const {name, active} of directories) {
                const source = path.join(snapshotDir, name);
                if (fs.existsSync(source)) {
                    const replacement = path.join(staging, name);
                    this.copyDirSync(source, replacement);
                    staged.push({active: active, replacement: replacement, previous: replacement + ".previous"});
                }
            }

            this.assertMapPersistence(path.join(staging, "ri"));
            const files = this.getFileManifest(staging, "");
            const manifestPath = path.join(snapshotDir, "manifest.json");
            // Older snapshots were saved without a file manifest.
            if (fs.existsSync(manifestPath) && fs.readFileSync(manifestPath, "utf8") !== JSON.stringify(files)) {
                throw new Error("Snapshot files do not match the saved manifest");
            }
            const mapIds = new Set();
            for (const file of files) {
                const match = /^(?:ri\/(\d+)\.dat2$|(?:map|DivideMap)\/(\d+)\/)/.exec(file.path);
                if (match) {
                    mapIds.add(match[1] ?? match[2]);
                }
            }
            for (const entry of staged) {
                if (fs.existsSync(entry.active)) {
                    fs.renameSync(entry.active, entry.previous);
                }
                activated.push(entry);
                fs.renameSync(entry.replacement, entry.active);
            }

            Logger.warn("Map files restored from " + snapshot.id + ". Firmware reload required to verify the restore.");

            return {
                snapshotId: snapshot.id,
                mapIds: Array.from(mapIds).sort(),
                files: files,
                status: "files_restored",
                firmwareReadback: "pending"
            };
        } catch (error) {
            const rollbackErrors = [];
            for (const entry of activated.reverse()) {
                try {
                    if (fs.existsSync(entry.active)) {
                        fs.renameSync(entry.active, entry.replacement);
                    }
                    if (fs.existsSync(entry.previous)) {
                        fs.renameSync(entry.previous, entry.active);
                    }
                } catch (rollbackError) {
                    rollbackErrors.push(rollbackError);
                }
            }

            if (rollbackErrors.length > 0) {
                preserveStaging = true;
                Logger.error("Map restore rollback failed. Recovery files retained at " + staging, rollbackErrors);
                throw new Error("Map restore and rollback failed. Recovery files were retained.");
            }

            throw error;
        } finally {
            if (!preserveStaging) {
                fs.rmSync(staging, {recursive: true, force: true});
            }
        }
    }

    /**
     * @private
     * @param {string} directory
     * @param {string} relativeDirectory
     * @returns {Array<import("../../../core/capabilities/MapSnapshotCapability").MapSnapshotRestoreFile>}
     */
    getFileManifest(directory, relativeDirectory) {
        return fs.readdirSync(directory, {withFileTypes: true})
            .sort((a, b) => a.name.localeCompare(b.name))
            .flatMap(entry => {
                const absolutePath = path.join(directory, entry.name);
                const relativePath = path.posix.join(relativeDirectory, entry.name);
                if (entry.isDirectory()) {
                    return this.getFileManifest(absolutePath, relativePath);
                }
                return [{
                    path: relativePath,
                    sha256: crypto.createHash("sha256").update(fs.readFileSync(absolutePath)).digest("hex")
                }];
            });
    }

    /**
     * Recursively copies a directory.
     *
     * @param {string} src
     * @param {string} dest
     * @private
     */
    copyDirSync(src, dest) {
        fs.mkdirSync(dest, {recursive: true});

        const entries = fs.readdirSync(src, {withFileTypes: true});

        for (const entry of entries) {
            const srcPath = path.join(src, entry.name);
            const destPath = path.join(dest, entry.name);

            if (entry.isDirectory()) {
                this.copyDirSync(srcPath, destPath);
            } else {
                fs.copyFileSync(srcPath, destPath);
            }
        }
    }
}

module.exports = DreameMapSnapshotCapability;
