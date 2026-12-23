const assert = require("node:assert");
const fs = require("fs");
const os = require("os");
const path = require("path");
const { describe, it } = require("node:test");

const Configuration = require("../../lib/Configuration");
const Tools = require("../../lib/utils/Tools");

/*
 * Regression test: the configuration load validates the file against
 * doc/Configuration.openapi.json with ajv removeAdditional:true. Any top-level key
 * missing from the schema is silently stripped and the stripped config is persisted
 * back to disk. cleaningTemplates must be part of the schema, otherwise every
 * valetudo restart deletes all saved cleaning templates.
 */
describe("Configuration", () => {
    describe("loadConfig", () => {
        it("keeps the cleaningTemplates key when loading and persisting the config", () => {
            const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "valetudo-config-test-"));
            const configPath = path.join(tmpDir, "valetudo_config.json");
            const previousConfigPath = process.env.VALETUDO_CONFIG_PATH;

            const cleaningTemplates = {
                templates: [
                    {
                        id: "00000000-1111-4222-8333-444444444444",
                        label: "test",
                        vendorMapId: "1",
                        action: {
                            type: "segment_cleanup",
                            params: {segment_ids: ["1"], iterations: 1, custom_order: true}
                        },
                        pre_actions: [],
                        settings: {quirks: []},
                        created: "2026-12-23T19:48:36.780Z",
                        modified: "2026-12-23T19:48:36.780Z"
                    }
                ]
            };

            const fileContent = {
                embedded: true,
                robot: {
                    implementation: "auto",
                    implementationSpecificConfig: {}
                },
                webserver: {
                    port: 80,
                    basicAuth: {enabled: false, username: "valetudo", password: "valetudo"},
                    blockExternalAccess: true
                },
                mqtt: {
                    enabled: false,
                    connection: {
                        host: "192.168.1.1",
                        port: 1883,
                        tls: {enabled: false, ca: "", ignoreCertificateErrors: false},
                        authentication: {
                            credentials: {enabled: false, username: "", password: ""},
                            clientCertificate: {enabled: false, certificate: "", privateKey: ""}
                        }
                    },
                    identity: {identifier: ""},
                    customizations: {topicPrefix: ""},
                    optionalExposedCapabilities: []
                },
                ntpClient: {enabled: true, server: "valetudo.pool.ntp.org", port: 123, interval: 28800000, timeout: 10000},
                timers: {},
                cleaningTemplates: cleaningTemplates,
                logLevel: "info",
                debug: {debugHassAnchors: false, storeRawFDSUploads: true},
                oobe: {welcomeDialogDismissed: true},
                valetudo: {customizations: {friendlyName: "Testrobot"}},
                _version: Tools.GET_VALETUDO_VERSION()
            };

            try {
                fs.writeFileSync(configPath, JSON.stringify(fileContent, null, 2));
                process.env.VALETUDO_CONFIG_PATH = configPath;

                const config = new Configuration();

                assert.deepStrictEqual(
                    config.get("cleaningTemplates"),
                    cleaningTemplates,
                    "cleaningTemplates must survive config load validation"
                );

                const persisted = JSON.parse(fs.readFileSync(configPath, "utf-8"));
                assert.deepStrictEqual(
                    persisted.cleaningTemplates,
                    cleaningTemplates,
                    "cleaningTemplates must not be stripped when the config is persisted back to disk"
                );
            } finally {
                if (previousConfigPath === undefined) {
                    delete process.env.VALETUDO_CONFIG_PATH;
                } else {
                    process.env.VALETUDO_CONFIG_PATH = previousConfigPath;
                }
                fs.rmSync(tmpDir, {recursive: true, force: true});
            }
        });
    });
});
