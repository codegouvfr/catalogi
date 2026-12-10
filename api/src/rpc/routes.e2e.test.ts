// SPDX-FileCopyrightText: 2021-2026 DINUM <floss@numerique.gouv.fr>
// SPDX-FileCopyrightText: 2024-2026 Université Grenoble Alpes
// SPDX-License-Identifier: MIT

import { Kysely } from "kysely";
import { beforeAll, describe, expect, it } from "vitest";
import { Database } from "../core/adapters/dbApi/kysely/kysely.database";
import { stripNullOrUndefinedValues } from "../core/adapters/dbApi/kysely/kysely.utils";
import type { DbUser } from "../core/ports/DbApiV2";
import type { InstanceFormData } from "../core/usecases/readWriteSillData";
import {
    createDeclarationFormData,
    createInstanceFormData,
    createSoftwareFormData,
    expectToEqual,
    expectToMatchObject,
    resetDB,
    testSource
} from "../tools/test.helpers";
import { ApiCaller, createTestCaller, defaultUser } from "./createTestCaller";

const softwareFormData = createSoftwareFormData({ sourceSlug: testSource.slug });
const declarationFormData = createDeclarationFormData();

describe("RPC e2e tests", () => {
    let apiCaller: ApiCaller;
    let kyselyDb: Kysely<Database>;

    const adminUser: typeof defaultUser = {
        ...defaultUser,
        id: 1,
        email: "admin.user@mail.com",
        role: "admin"
    };

    const insertSoftwareRow = async (params: {
        name: string;
        userId: number;
        customAttributes?: Record<string, unknown>;
        protections?: Record<string, unknown>;
    }) => {
        const now = new Date().toISOString();
        const row = await kyselyDb
            .insertInto("softwares")
            .values({
                name: params.name,
                addedTime: now,
                updateTime: now,
                status: JSON.stringify({ name: "published", changed: { time: now, changedByUserId: params.userId } }),
                statusHistory: JSON.stringify([]),
                isStillInObservation: false,
                customAttributes: JSON.stringify(params.customAttributes ?? {}),
                ...(params.protections ? { protections: JSON.stringify(params.protections) } : {}),
                addedByUserId: params.userId
            })
            .returning("id")
            .executeTakeFirstOrThrow();
        return row.id;
    };

    describe("stripNullOrUndefined", () => {
        it("removes null and undefined values", () => {
            const stripped = stripNullOrUndefinedValues({
                "a": null,
                "b": undefined,
                "c": 0,
                "d": 1,
                "e": "",
                "f": "yolo"
            });
            expect(stripped.hasOwnProperty("a")).toBe(false);
            expect(stripped.hasOwnProperty("b")).toBe(false);
            expect(stripped).toStrictEqual({ "c": 0, "d": 1, "e": "", "f": "yolo" });
        });
    });

    describe("getAgents - wrong paths", () => {
        it("fails with UNAUTHORIZED if user is not logged in", async () => {
            ({ apiCaller, kyselyDb } = await createTestCaller({ currentUser: undefined }));
            await expect(apiCaller.getUsers()).rejects.toThrow("UNAUTHORIZED");
        });
    });

    describe("createUserOrReferent - Wrong paths", () => {
        it("fails with UNAUTHORIZED if user is not logged in", async () => {
            ({ apiCaller, kyselyDb } = await createTestCaller({ currentUser: undefined }));
            await expect(
                apiCaller.createUserOrReferent({
                    formData: declarationFormData,
                    softwareId: 123
                })
            ).rejects.toThrow("UNAUTHORIZED");
        });

        it("fails when software is not found", async () => {
            ({ kyselyDb } = await createTestCaller({ currentUser: undefined }));
            await resetDB(kyselyDb);
            ({ apiCaller, kyselyDb } = await createTestCaller({ db: kyselyDb, currentUser: defaultUser }));
            await expect(
                apiCaller.createUserOrReferent({
                    formData: declarationFormData,
                    softwareId: 404
                })
            ).rejects.toThrow("Software not found");
        });
    });

    describe("createSoftware - Wrong paths", () => {
        it("fails with UNAUTHORIZED if user is not logged in", async () => {
            ({ apiCaller, kyselyDb } = await createTestCaller({ currentUser: undefined }));
            await expect(
                apiCaller.createSoftware({
                    formData: softwareFormData
                })
            ).rejects.toThrow("UNAUTHORIZED");
        });
    });

    describe("createSoftware - when adding software is disabled in ui-config", () => {
        const disableAddSoftware: NonNullable<
            Parameters<typeof createTestCaller>[0]
        >["overrideUiConfig"] = uiConfig => ({
            ...uiConfig,
            home: {
                ...uiConfig.home,
                usecases: {
                    ...uiConfig.home.usecases,
                    addSoftwareOrService: {
                        ...uiConfig.home.usecases.addSoftwareOrService,
                        enabled: false
                    }
                }
            }
        });

        it("fails with FORBIDDEN for a regular user", async () => {
            ({ kyselyDb } = await createTestCaller({ currentUser: undefined }));
            await resetDB(kyselyDb);
            ({ apiCaller, kyselyDb } = await createTestCaller({
                db: kyselyDb,
                currentUser: defaultUser,
                overrideUiConfig: disableAddSoftware
            }));
            await expect(
                apiCaller.createSoftware({
                    formData: softwareFormData
                })
            ).rejects.toThrow("Adding software is disabled");
        });

        it("still allows an admin to create a software", async () => {
            ({ kyselyDb } = await createTestCaller({ currentUser: undefined }));
            await resetDB(kyselyDb);
            ({ apiCaller, kyselyDb } = await createTestCaller({
                db: kyselyDb,
                currentUser: adminUser,
                overrideUiConfig: disableAddSoftware
            }));
            await apiCaller.createSoftware({
                formData: createSoftwareFormData({
                    sourceSlug: testSource.slug,
                    name: "Admin create while disabled test",
                    similarSoftwareExternalDataItems: []
                })
            });

            const software = await kyselyDb
                .selectFrom("softwares")
                .select("name")
                .where("name", "=", "Admin create while disabled test")
                .executeTakeFirstOrThrow();
            expect(software.name).toBe("Admin create while disabled test");
        });
    });

    describe("admin-only custom attributes", () => {
        const insertAttributeDefinition = async (params: {
            name: string;
            editableByAdminOnly: boolean;
            displayOrder: number;
        }) => {
            await kyselyDb.deleteFrom("software_attribute_definitions").where("name", "=", params.name).execute();
            await kyselyDb
                .insertInto("software_attribute_definitions")
                .values({
                    name: params.name,
                    kind: "boolean",
                    label: JSON.stringify({ en: params.name, fr: params.name }),
                    description: null,
                    displayInForm: true,
                    editableByAdminOnly: params.editableByAdminOnly,
                    displayInDetails: true,
                    displayInCardIcon: null,
                    enableFiltering: true,
                    required: false,
                    displayOrder: params.displayOrder,
                    createdAt: new Date(),
                    updatedAt: new Date()
                })
                .execute();
        };

        it("allows admins to create and update the admin-only editability flag", async () => {
            ({ kyselyDb } = await createTestCaller({ currentUser: undefined }));
            await resetDB(kyselyDb);
            ({ apiCaller, kyselyDb } = await createTestCaller({ db: kyselyDb, currentUser: adminUser }));

            await kyselyDb
                .deleteFrom("software_attribute_definitions")
                .where("name", "=", "adminOnlyRouteFlag")
                .execute();

            await apiCaller.createAttributeDefinition({
                name: "adminOnlyRouteFlag",
                kind: "boolean",
                label: { en: "Admin only route flag", fr: "Admin only route flag" },
                displayInForm: true,
                editableByAdminOnly: true,
                displayInDetails: true,
                enableFiltering: false,
                required: false
            });

            expect(await apiCaller.getAttributeDefinitions()).toContainEqual(
                expect.objectContaining({
                    name: "adminOnlyRouteFlag",
                    editableByAdminOnly: true
                })
            );

            await apiCaller.updateAttributeDefinition({
                name: "adminOnlyRouteFlag",
                editableByAdminOnly: false
            });

            expect(await apiCaller.getAttributeDefinitions()).toContainEqual(
                expect.objectContaining({
                    name: "adminOnlyRouteFlag",
                    editableByAdminOnly: false
                })
            );
        });

        it("ignores admin-only custom attributes on non-admin software creation", async () => {
            ({ kyselyDb } = await createTestCaller({ currentUser: undefined }));
            await resetDB(kyselyDb);
            ({ apiCaller, kyselyDb } = await createTestCaller({ db: kyselyDb, currentUser: defaultUser }));
            await insertAttributeDefinition({
                name: "adminOnlyCreateFlag",
                editableByAdminOnly: true,
                displayOrder: 702
            });
            await insertAttributeDefinition({
                name: "publicCreateFlag",
                editableByAdminOnly: false,
                displayOrder: 703
            });

            await apiCaller.createSoftware({
                formData: createSoftwareFormData({
                    sourceSlug: testSource.slug,
                    name: "Admin only create test",
                    similarSoftwareExternalDataItems: [],
                    customAttributes: {
                        adminOnlyCreateFlag: true,
                        publicCreateFlag: true
                    }
                })
            });

            const software = await kyselyDb
                .selectFrom("softwares")
                .selectAll()
                .where("name", "=", "Admin only create test")
                .executeTakeFirstOrThrow();

            expect(software.customAttributes).toEqual({ publicCreateFlag: true });
        });

        it("preserves admin-only custom attributes on non-admin software updates", async () => {
            ({ kyselyDb } = await createTestCaller({ currentUser: undefined }));
            await resetDB(kyselyDb);
            ({ apiCaller, kyselyDb } = await createTestCaller({ db: kyselyDb, currentUser: defaultUser }));
            await insertAttributeDefinition({
                name: "adminOnlyUpdateFlag",
                editableByAdminOnly: true,
                displayOrder: 704
            });
            await insertAttributeDefinition({
                name: "publicUpdateFlag",
                editableByAdminOnly: false,
                displayOrder: 705
            });
            const softwareId = await insertSoftwareRow({
                name: "Admin only update test",
                customAttributes: {
                    adminOnlyUpdateFlag: null,
                    publicUpdateFlag: true
                },
                userId: defaultUser.id
            });

            await apiCaller.updateSoftware({
                softwareSillId: softwareId,
                formData: createSoftwareFormData({
                    sourceSlug: testSource.slug,
                    name: "Admin only update test",
                    similarSoftwareExternalDataItems: [],
                    customAttributes: {
                        adminOnlyUpdateFlag: false,
                        publicUpdateFlag: false
                    }
                })
            });

            const software = await kyselyDb
                .selectFrom("softwares")
                .selectAll()
                .where("id", "=", softwareId)
                .executeTakeFirstOrThrow();

            expect(software.customAttributes).toEqual({
                adminOnlyUpdateFlag: null,
                publicUpdateFlag: false
            });
        });

        it("preserves omitted admin-only custom attributes on non-admin software updates", async () => {
            ({ kyselyDb } = await createTestCaller({ currentUser: undefined }));
            await resetDB(kyselyDb);
            ({ apiCaller, kyselyDb } = await createTestCaller({ db: kyselyDb, currentUser: defaultUser }));
            await insertAttributeDefinition({
                name: "adminOnlyOmittedFlag",
                editableByAdminOnly: true,
                displayOrder: 706
            });
            await insertAttributeDefinition({
                name: "publicOmittedFlag",
                editableByAdminOnly: false,
                displayOrder: 707
            });
            const softwareId = await insertSoftwareRow({
                name: "Admin only omitted update test",
                customAttributes: {
                    adminOnlyOmittedFlag: true,
                    publicOmittedFlag: true
                },
                userId: defaultUser.id
            });

            await apiCaller.updateSoftware({
                softwareSillId: softwareId,
                formData: createSoftwareFormData({
                    sourceSlug: testSource.slug,
                    name: "Admin only omitted update test",
                    similarSoftwareExternalDataItems: [],
                    customAttributes: { publicOmittedFlag: false }
                })
            });

            const software = await kyselyDb
                .selectFrom("softwares")
                .selectAll()
                .where("id", "=", softwareId)
                .executeTakeFirstOrThrow();

            expect(software.customAttributes).toEqual({
                adminOnlyOmittedFlag: true,
                publicOmittedFlag: false
            });
        });

        it("allows admins to update admin-only custom attributes", async () => {
            ({ kyselyDb } = await createTestCaller({ currentUser: undefined }));
            await resetDB(kyselyDb);
            ({ apiCaller, kyselyDb } = await createTestCaller({ db: kyselyDb, currentUser: adminUser }));
            await insertAttributeDefinition({
                name: "adminOnlyAdminFlag",
                editableByAdminOnly: true,
                displayOrder: 706
            });
            const softwareId = await insertSoftwareRow({
                name: "Admin can update admin-only test",
                customAttributes: { adminOnlyAdminFlag: false },
                userId: adminUser.id
            });

            await apiCaller.updateSoftware({
                softwareSillId: softwareId,
                formData: createSoftwareFormData({
                    sourceSlug: testSource.slug,
                    name: "Admin can update admin-only test",
                    similarSoftwareExternalDataItems: [],
                    customAttributes: { adminOnlyAdminFlag: true }
                })
            });

            const software = await kyselyDb
                .selectFrom("softwares")
                .selectAll()
                .where("id", "=", softwareId)
                .executeTakeFirstOrThrow();

            expect(software.customAttributes).toEqual({ adminOnlyAdminFlag: true });
        });
    });

    describe("enum and text custom attributes", () => {
        const statusOptions = [
            {
                value: "recommended",
                label: { en: "Recommended", fr: "Recommandé" },
                severity: "success" as const,
                icon: "check" as const
            },
            { value: "notRecommended", label: { en: "Not recommended", fr: "Non recommandé" } }
        ];

        const createStatusAttributes = async () => {
            ({ kyselyDb } = await createTestCaller({ currentUser: undefined }));
            await resetDB(kyselyDb);
            await kyselyDb
                .deleteFrom("software_attribute_definitions")
                .where("name", "in", ["statusEnum", "statusText"])
                .execute();
            ({ apiCaller, kyselyDb } = await createTestCaller({ db: kyselyDb, currentUser: adminUser }));

            const shared = {
                displayInForm: true,
                displayInDetails: true,
                enableFiltering: false,
                required: false
            };
            await apiCaller.createAttributeDefinition({
                ...shared,
                name: "statusEnum",
                kind: "enum",
                label: { en: "Status", fr: "Statut" },
                options: statusOptions
            });
            await apiCaller.createAttributeDefinition({
                ...shared,
                name: "statusText",
                kind: "text",
                label: { en: "Description", fr: "Description" }
            });
        };

        const createSoftwareWith = (name: string, customAttributes: Record<string, unknown>) =>
            apiCaller.createSoftware({
                formData: createSoftwareFormData({
                    sourceSlug: testSource.slug,
                    name,
                    similarSoftwareExternalDataItems: [],
                    customAttributes: customAttributes as never
                })
            });

        it("requires options for enum attributes only", async () => {
            await createStatusAttributes();

            await expect(
                apiCaller.createAttributeDefinition({
                    name: "enumWithoutOptions",
                    kind: "enum",
                    label: { en: "x", fr: "x" },
                    displayInForm: true,
                    displayInDetails: true,
                    enableFiltering: false,
                    required: false
                })
            ).rejects.toThrow("options are required for enum attributes");
            await expect(
                apiCaller.createAttributeDefinition({
                    name: "textWithOptions",
                    kind: "text",
                    label: { en: "x", fr: "x" },
                    options: statusOptions,
                    displayInForm: true,
                    displayInDetails: true,
                    enableFiltering: false,
                    required: false
                })
            ).rejects.toThrow("options are required for enum attributes");
            await expect(
                apiCaller.updateAttributeDefinition({ name: "statusText", options: statusOptions })
            ).rejects.toThrow('Only enum attributes have options, "statusText" is text.');

            expect(await apiCaller.getAttributeDefinitions()).toContainEqual(
                expect.objectContaining({ name: "statusEnum", kind: "enum", options: statusOptions })
            );
        });

        it("saves valid enum and text values, rejects unknown enum values", async () => {
            await createStatusAttributes();

            await createSoftwareWith("Enum valid test", {
                statusEnum: "recommended",
                statusText: "Line one\nLine two"
            });
            const software = await kyselyDb
                .selectFrom("softwares")
                .selectAll()
                .where("name", "=", "Enum valid test")
                .executeTakeFirstOrThrow();
            expect(software.customAttributes).toEqual({
                statusEnum: "recommended",
                statusText: "Line one\nLine two"
            });

            await expect(createSoftwareWith("Enum invalid test", { statusEnum: "underStudy" })).rejects.toThrow(
                "Invalid value for custom attributes: statusEnum"
            );
            await expect(createSoftwareWith("Text invalid test", { statusText: 42 })).rejects.toThrow(
                "Invalid value for custom attributes: statusText"
            );
            await expect(
                apiCaller.updateSoftware({
                    softwareSillId: software.id,
                    formData: createSoftwareFormData({
                        sourceSlug: testSource.slug,
                        name: "Enum valid test",
                        similarSoftwareExternalDataItems: [],
                        customAttributes: { statusEnum: "underStudy" } as never
                    })
                })
            ).rejects.toThrow("Invalid value for custom attributes: statusEnum");
        });

        it("refuses to remove an option still used by a software", async () => {
            await createStatusAttributes();
            await insertSoftwareRow({
                name: "Enum used option test",
                customAttributes: { statusEnum: "recommended" },
                userId: adminUser.id
            });

            await expect(
                apiCaller.updateAttributeDefinition({ name: "statusEnum", options: [statusOptions[1]] })
            ).rejects.toThrow("Options still used by softwares cannot be removed: recommended");

            await apiCaller.updateAttributeDefinition({
                name: "statusEnum",
                options: [
                    statusOptions[0],
                    { value: "underStudy", label: { en: "Under study", fr: "En cours d'étude" } }
                ]
            });
            expect(await apiCaller.getAttributeDefinitions()).toContainEqual(
                expect.objectContaining({
                    name: "statusEnum",
                    options: [statusOptions[0], expect.objectContaining({ value: "underStudy" })]
                })
            );
        });

        it("clears an attribute description and card icon", async () => {
            await createStatusAttributes();
            await apiCaller.updateAttributeDefinition({
                name: "statusEnum",
                description: { en: "x", fr: "x" },
                displayInCardIcon: "star"
            });
            await apiCaller.updateAttributeDefinition({
                name: "statusEnum",
                description: null,
                displayInCardIcon: null
            });

            const statusEnum = (await apiCaller.getAttributeDefinitions()).find(def => def.name === "statusEnum");
            expect(statusEnum?.description).toBeUndefined();
            expect(statusEnum?.displayInCardIcon).toBeUndefined();
        });

        it("places attributes in a dedicated subsection outside of the summary", async () => {
            await createStatusAttributes();
            const opinion = { en: "Interministerial opinion", fr: "Avis interministériel" };

            expect(await apiCaller.getAttributeDefinitions()).toContainEqual(
                expect.objectContaining({ name: "statusEnum", detailsSection: "summary" })
            );
            await expect(
                apiCaller.updateAttributeDefinition({ name: "statusEnum", detailsSection: "usages" })
            ).rejects.toThrow("a subsection title is required outside of the summary section");
            await expect(
                apiCaller.updateAttributeDefinition({ name: "statusEnum", detailsSubsection: { en: " ", fr: "Avis" } })
            ).rejects.toThrow("subsection title must not be empty");

            await apiCaller.updateAttributeDefinition({
                name: "statusEnum",
                detailsSection: "usages",
                detailsSubsection: opinion
            });
            expect(await apiCaller.getAttributeDefinitions()).toContainEqual(
                expect.objectContaining({ name: "statusEnum", detailsSection: "usages", detailsSubsection: opinion })
            );
            await expect(
                apiCaller.updateAttributeDefinition({ name: "statusEnum", detailsSubsection: null })
            ).rejects.toThrow("a subsection title is required outside of the summary section");

            await apiCaller.updateAttributeDefinition({
                name: "statusEnum",
                detailsSection: "summary",
                detailsSubsection: null
            });
            const statusEnum = (await apiCaller.getAttributeDefinitions()).find(def => def.name === "statusEnum");
            expect(statusEnum).toMatchObject({ detailsSection: "summary" });
            expect(statusEnum?.detailsSubsection).toBeUndefined();
        });

        it("only lets admins reorder attributes", async () => {
            ({ kyselyDb } = await createTestCaller({ currentUser: undefined }));
            await resetDB(kyselyDb);
            ({ apiCaller, kyselyDb } = await createTestCaller({ db: kyselyDb, currentUser: defaultUser }));

            await expect(apiCaller.reorderAttributeDefinitions({ names: [] })).rejects.toThrow("FORBIDDEN");
        });

        it("appends new attributes and reorders them all at once", async () => {
            await createStatusAttributes();
            const names = (await apiCaller.getAttributeDefinitions()).map(def => def.name);
            expect(names.slice(-2)).toEqual(["statusEnum", "statusText"]);

            await expect(apiCaller.reorderAttributeDefinitions({ names: ["statusText"] })).rejects.toThrow(
                "names must list every attribute exactly once"
            );
            await expect(
                apiCaller.reorderAttributeDefinitions({ names: [...names.slice(0, -1), names[0]] })
            ).rejects.toThrow("names must list every attribute exactly once");

            const reversed = [...names].reverse();
            await apiCaller.reorderAttributeDefinitions({ names: reversed });
            expect((await apiCaller.getAttributeDefinitions()).map(def => [def.name, def.displayOrder])).toEqual(
                reversed.map((name, index) => [name, index])
            );
        });
    });

    describe("cards custom attributes", () => {
        const audits = { en: "Audits", fr: "Audits" };
        const auditCard = {
            pictogram: "search" as const,
            title: "Audit partagé par le BSI (Allemagne)",
            subtitle: "Office fédéral de la sécurité des technologies de l'information",
            content: "Audit des fonctions de sécurité.",
            links: [
                { label: "Consulter l'audit", url: "https://example.org/audit.pdf" },
                { label: "Contacter l'organisation", url: "mailto:contact@example.org" }
            ]
        };
        const cardsDefinition = {
            name: "securityAudits",
            kind: "cards" as const,
            label: audits,
            displayInForm: true,
            displayInDetails: true,
            detailsSection: "security" as const,
            detailsSubsection: audits,
            enableFiltering: false,
            required: false
        };

        const createCardsAttribute = async () => {
            ({ kyselyDb } = await createTestCaller({ currentUser: undefined }));
            await resetDB(kyselyDb);
            await kyselyDb
                .deleteFrom("software_attribute_definitions")
                .where("name", "=", cardsDefinition.name)
                .execute();
            ({ apiCaller, kyselyDb } = await createTestCaller({ db: kyselyDb, currentUser: adminUser }));
            await apiCaller.createAttributeDefinition(cardsDefinition);
        };

        const createSoftwareWith = (name: string, customAttributes: Record<string, unknown>) =>
            apiCaller.createSoftware({
                formData: createSoftwareFormData({
                    sourceSlug: testSource.slug,
                    name,
                    similarSoftwareExternalDataItems: [],
                    customAttributes: customAttributes as never
                })
            });

        it("keeps cards in a subsection, off the filters and the catalog card", async () => {
            await createCardsAttribute();

            await expect(
                apiCaller.createAttributeDefinition({
                    ...cardsDefinition,
                    name: "cardsInSummary",
                    detailsSection: "summary",
                    detailsSubsection: undefined
                })
            ).rejects.toThrow("cards attributes need a subsection title");
            await expect(
                apiCaller.createAttributeDefinition({
                    ...cardsDefinition,
                    name: "cardsFiltered",
                    enableFiltering: true
                })
            ).rejects.toThrow("cards attributes cannot be filtered on");
            await expect(
                apiCaller.updateAttributeDefinition({ name: cardsDefinition.name, displayInCardIcon: "star" })
            ).rejects.toThrow("cards attributes cannot be filtered on");
            await expect(
                apiCaller.updateAttributeDefinition({
                    name: cardsDefinition.name,
                    detailsSection: "summary",
                    detailsSubsection: null
                })
            ).rejects.toThrow("cards attributes need a subsection title");
        });

        it("saves valid cards, rejects malformed ones and script links", async () => {
            await createCardsAttribute();

            await createSoftwareWith("Cards valid test", { securityAudits: [auditCard] });
            const software = await kyselyDb
                .selectFrom("softwares")
                .selectAll()
                .where("name", "=", "Cards valid test")
                .executeTakeFirstOrThrow();
            expect(software.customAttributes).toEqual({ securityAudits: [auditCard] });

            const invalidValues = [
                "not a list",
                [],
                [{ ...auditCard, title: " " }],
                [{ ...auditCard, subtitle: " " }],
                [{ ...auditCard, content: " " }],
                [{ ...auditCard, pictogram: "unknown" }],
                [{ ...auditCard, extra: true }],
                [{ ...auditCard, links: [{ label: "Run", url: "javascript:alert(1)" }] }],
                [{ ...auditCard, links: [{ label: " ", url: "https://example.org" }] }],
                [{ ...auditCard, links: [{ label: "Write", url: "mailto:not-an-email" }] }]
            ];
            for (const [index, securityAudits] of invalidValues.entries()) {
                await expect(createSoftwareWith(`Cards invalid test ${index}`, { securityAudits })).rejects.toThrow(
                    "Invalid value for custom attributes: securityAudits"
                );
            }
        });

        it("requires cards only when the caller can fill them in", async () => {
            await createCardsAttribute();
            const name = cardsDefinition.name;
            await apiCaller.updateAttributeDefinition({ name, required: true });
            for (const attributes of [{}, { securityAudits: null }]) {
                await expect(createSoftwareWith("Missing audits", attributes)).rejects.toThrow(
                    "Invalid value for custom attributes: securityAudits"
                );
            }
            await apiCaller.updateAttributeDefinition({ name, editableByAdminOnly: true });
            await resetDB(kyselyDb);
            ({ apiCaller } = await createTestCaller({ db: kyselyDb, currentUser: defaultUser }));
            await createSoftwareWith("Admin-only audits", {});
        });

        it("replaces then clears cards on update", async () => {
            await createCardsAttribute();
            const name = "Cards update test";
            await createSoftwareWith(name, { securityAudits: [auditCard] });
            const { id: softwareSillId } = await kyselyDb
                .selectFrom("softwares")
                .select("id")
                .where("name", "=", name)
                .executeTakeFirstOrThrow();
            const updateWith = (customAttributes: Record<string, unknown>) =>
                apiCaller.updateSoftware({
                    softwareSillId,
                    formData: createSoftwareFormData({
                        sourceSlug: testSource.slug,
                        name,
                        similarSoftwareExternalDataItems: [],
                        customAttributes: customAttributes as never
                    })
                });
            const getCustomAttributes = async () =>
                (
                    await kyselyDb
                        .selectFrom("softwares")
                        .select("customAttributes")
                        .where("id", "=", softwareSillId)
                        .executeTakeFirstOrThrow()
                ).customAttributes;

            // Without a subtitle, as the form sends a card whose subtitle was left blank
            const { subtitle: _subtitle, ...cardWithoutSubtitle } = auditCard;
            await updateWith({ securityAudits: [cardWithoutSubtitle, auditCard] });
            expect(await getCustomAttributes()).toEqual({ securityAudits: [cardWithoutSubtitle, auditCard] });

            await apiCaller.updateAttributeDefinition({ name: cardsDefinition.name, required: true });
            await expect(updateWith({})).rejects.toThrow("Invalid value for custom attributes: securityAudits");
            await apiCaller.updateAttributeDefinition({ name: cardsDefinition.name, required: false });

            // The form leaves the attribute out once its last card is removed
            await updateWith({});
            expect(await getCustomAttributes()).toEqual({});
        });
    });

    describe("software protections", () => {
        const insertSoftwareWithProtections = async (params: {
            name: string;
            protections: {
                statusChanging?: { isProtected: boolean };
                edition?: { isProtected: boolean };
            };
        }) => {
            const now = new Date().toISOString();
            const toProtection = (isProtected: boolean) => ({
                isProtected,
                reason: "Sensitive catalogue entry",
                updatedAt: now,
                updatedByUserId: adminUser.id
            });
            return insertSoftwareRow({
                name: params.name,
                userId: adminUser.id,
                protections: {
                    ...(params.protections.statusChanging
                        ? { statusChanging: toProtection(params.protections.statusChanging.isProtected) }
                        : {}),
                    ...(params.protections.edition
                        ? { edition: toProtection(params.protections.edition.isProtected) }
                        : {})
                }
            });
        };

        it("ignores statusChanging protection on non-admin software creation", async () => {
            ({ kyselyDb } = await createTestCaller({ currentUser: undefined }));
            await resetDB(kyselyDb);
            ({ apiCaller, kyselyDb } = await createTestCaller({ db: kyselyDb, currentUser: defaultUser }));

            await apiCaller.createSoftware({
                formData: createSoftwareFormData({
                    sourceSlug: testSource.slug,
                    name: "Non-admin protected create test",
                    // no external id → no live wikidata fetch after creation
                    externalIdForSource: undefined,
                    similarSoftwareExternalDataItems: [],
                    protections: {
                        statusChanging: {
                            isProtected: true,
                            reason: "Should be ignored"
                        }
                    }
                })
            });

            const software = await kyselyDb
                .selectFrom("softwares")
                .selectAll()
                .where("name", "=", "Non-admin protected create test")
                .executeTakeFirstOrThrow();

            expect(software.protections?.statusChanging).toBeUndefined();
        });

        it("allows admins to create protected software with audit metadata", async () => {
            ({ kyselyDb } = await createTestCaller({ currentUser: undefined }));
            await resetDB(kyselyDb);
            ({ apiCaller, kyselyDb } = await createTestCaller({ db: kyselyDb, currentUser: adminUser }));

            await apiCaller.createSoftware({
                formData: createSoftwareFormData({
                    sourceSlug: testSource.slug,
                    name: "Admin protected create test",
                    externalIdForSource: undefined,
                    similarSoftwareExternalDataItems: [],
                    protections: {
                        statusChanging: {
                            isProtected: true,
                            reason: "Sensitive catalogue entry"
                        }
                    }
                })
            });

            const software = await kyselyDb
                .selectFrom("softwares")
                .selectAll()
                .where("name", "=", "Admin protected create test")
                .executeTakeFirstOrThrow();

            expect(software.protections?.statusChanging).toMatchObject({
                isProtected: true,
                reason: "Sensitive catalogue entry",
                updatedByUserId: adminUser.id
            });
            expect(software.protections?.statusChanging?.updatedAt).toEqual(expect.any(String));
        });

        it("prevents non-admins from unreferencing protected software", async () => {
            ({ kyselyDb } = await createTestCaller({ currentUser: undefined }));
            await resetDB(kyselyDb);
            ({ apiCaller, kyselyDb } = await createTestCaller({ db: kyselyDb, currentUser: defaultUser }));
            const softwareId = await insertSoftwareWithProtections({
                name: "Unreference protection test",
                protections: { statusChanging: { isProtected: true } }
            });

            await expect(apiCaller.unreferenceSoftware({ softwareId, reason: "Remove it" })).rejects.toThrow(
                "Software is protected from changing status"
            );
        });

        it("allows admins to unreference protected software", async () => {
            ({ kyselyDb } = await createTestCaller({ currentUser: undefined }));
            await resetDB(kyselyDb);
            ({ apiCaller, kyselyDb } = await createTestCaller({ db: kyselyDb, currentUser: adminUser }));
            const softwareId = await insertSoftwareWithProtections({
                name: "Admin unreference test",
                protections: { statusChanging: { isProtected: true } }
            });

            await apiCaller.unreferenceSoftware({ softwareId, reason: "Admin removal" });

            const software = await kyselyDb
                .selectFrom("softwares")
                .selectAll()
                .where("id", "=", softwareId)
                .executeTakeFirstOrThrow();

            expect(software.status.changed).toMatchObject({
                reason: "Admin removal",
                changedByUserId: adminUser.id
            });
        });

        it("rejects admin-protected creation without a reason", async () => {
            ({ kyselyDb } = await createTestCaller({ currentUser: undefined }));
            await resetDB(kyselyDb);
            ({ apiCaller, kyselyDb } = await createTestCaller({ db: kyselyDb, currentUser: adminUser }));

            await expect(
                apiCaller.createSoftware({
                    formData: createSoftwareFormData({
                        sourceSlug: testSource.slug,
                        name: "Protection without reason test",
                        externalIdForSource: undefined,
                        similarSoftwareExternalDataItems: [],
                        protections: {
                            statusChanging: {
                                isProtected: true,
                                reason: "   "
                            }
                        }
                    })
                })
            ).rejects.toThrow("Protected software requires a statusChanging protection reason");
        });

        it("prevents non-admins from lifting protections through software updates", async () => {
            ({ kyselyDb } = await createTestCaller({ currentUser: undefined }));
            await resetDB(kyselyDb);
            ({ apiCaller, kyselyDb } = await createTestCaller({ db: kyselyDb, currentUser: defaultUser }));
            const softwareId = await insertSoftwareWithProtections({
                name: "Protection strip test",
                protections: { statusChanging: { isProtected: true } }
            });

            await apiCaller.updateSoftware({
                softwareSillId: softwareId,
                formData: createSoftwareFormData({
                    sourceSlug: testSource.slug,
                    name: "Protection strip test",
                    similarSoftwareExternalDataItems: [],
                    protections: {
                        statusChanging: {
                            isProtected: false,
                            reason: null
                        }
                    }
                })
            });

            const software = await kyselyDb
                .selectFrom("softwares")
                .selectAll()
                .where("id", "=", softwareId)
                .executeTakeFirstOrThrow();

            expect(software.protections?.statusChanging).toMatchObject({
                isProtected: true,
                reason: "Sensitive catalogue entry"
            });
        });

        it("allows admins to lift a protection with fresh audit metadata", async () => {
            ({ kyselyDb } = await createTestCaller({ currentUser: undefined }));
            await resetDB(kyselyDb);
            ({ apiCaller, kyselyDb } = await createTestCaller({ db: kyselyDb, currentUser: adminUser }));
            const softwareId = await insertSoftwareWithProtections({
                name: "Protection lift test",
                protections: { edition: { isProtected: true } }
            });

            await apiCaller.updateSoftware({
                softwareSillId: softwareId,
                formData: createSoftwareFormData({
                    sourceSlug: testSource.slug,
                    name: "Protection lift test",
                    similarSoftwareExternalDataItems: [],
                    protections: {
                        edition: {
                            isProtected: false,
                            reason: null
                        }
                    }
                })
            });

            const software = await kyselyDb
                .selectFrom("softwares")
                .selectAll()
                .where("id", "=", softwareId)
                .executeTakeFirstOrThrow();

            expect(software.protections?.edition).toMatchObject({
                isProtected: false,
                updatedByUserId: adminUser.id
            });
        });

        it("ignores edition protection on non-admin software creation", async () => {
            ({ kyselyDb } = await createTestCaller({ currentUser: undefined }));
            await resetDB(kyselyDb);
            ({ apiCaller, kyselyDb } = await createTestCaller({ db: kyselyDb, currentUser: defaultUser }));

            await apiCaller.createSoftware({
                formData: createSoftwareFormData({
                    sourceSlug: testSource.slug,
                    name: "Non-admin edition protected create test",
                    externalIdForSource: undefined,
                    similarSoftwareExternalDataItems: [],
                    protections: {
                        edition: {
                            isProtected: true,
                            reason: "Should be ignored"
                        }
                    }
                })
            });

            const software = await kyselyDb
                .selectFrom("softwares")
                .selectAll()
                .where("name", "=", "Non-admin edition protected create test")
                .executeTakeFirstOrThrow();

            expect(software.protections?.edition).toBeUndefined();
        });

        it("allows admins to create edition-protected software with audit metadata", async () => {
            ({ kyselyDb } = await createTestCaller({ currentUser: undefined }));
            await resetDB(kyselyDb);
            ({ apiCaller, kyselyDb } = await createTestCaller({ db: kyselyDb, currentUser: adminUser }));

            await apiCaller.createSoftware({
                formData: createSoftwareFormData({
                    sourceSlug: testSource.slug,
                    name: "Admin edition protected create test",
                    externalIdForSource: undefined,
                    similarSoftwareExternalDataItems: [],
                    protections: {
                        edition: {
                            isProtected: true,
                            reason: "Sensitive edition entry"
                        }
                    }
                })
            });

            const software = await kyselyDb
                .selectFrom("softwares")
                .selectAll()
                .where("name", "=", "Admin edition protected create test")
                .executeTakeFirstOrThrow();

            expect(software.protections?.edition).toMatchObject({
                isProtected: true,
                reason: "Sensitive edition entry",
                updatedByUserId: adminUser.id
            });
            expect(software.protections?.edition?.updatedAt).toEqual(expect.any(String));
        });

        it("prevents non-admins from updating edition-protected software", async () => {
            ({ kyselyDb } = await createTestCaller({ currentUser: undefined }));
            await resetDB(kyselyDb);
            ({ apiCaller, kyselyDb } = await createTestCaller({ db: kyselyDb, currentUser: defaultUser }));
            const softwareId = await insertSoftwareWithProtections({
                name: "Blocked edition update",
                protections: { edition: { isProtected: true } }
            });

            await expect(
                apiCaller.updateSoftware({
                    softwareSillId: softwareId,
                    formData: createSoftwareFormData({
                        sourceSlug: testSource.slug,
                        name: "Blocked edition update",
                        similarSoftwareExternalDataItems: []
                    })
                })
            ).rejects.toThrow("Software is protected from editing");
        });

        it("allows admins to update edition-protected software", async () => {
            ({ kyselyDb } = await createTestCaller({ currentUser: undefined }));
            await resetDB(kyselyDb);
            ({ apiCaller, kyselyDb } = await createTestCaller({ db: kyselyDb, currentUser: adminUser }));
            const softwareId = await insertSoftwareWithProtections({
                name: "Admin edition update",
                protections: { edition: { isProtected: true } }
            });

            await apiCaller.updateSoftware({
                softwareSillId: softwareId,
                formData: createSoftwareFormData({
                    sourceSlug: testSource.slug,
                    name: "Admin edition update",
                    similarSoftwareExternalDataItems: []
                })
            });

            const software = await kyselyDb
                .selectFrom("softwares")
                .selectAll()
                .where("id", "=", softwareId)
                .executeTakeFirstOrThrow();

            expect(software.name).toBe("Admin edition update");
            expect(software.protections?.edition).toMatchObject({
                isProtected: true,
                reason: "Sensitive catalogue entry"
            });
        });
    });

    // ⚠️ reminder : you need to run the whole scenarios
    // because those tests are not isolated
    // (the order is important)⚠️
    describe("Scenario - Add a new software then mark an agent as user of this software", () => {
        let actualSoftwareId: number;
        let instanceFormData: InstanceFormData;
        let user: DbUser;

        beforeAll(async () => {
            await resetDB(kyselyDb);
            ({ apiCaller, kyselyDb } = await createTestCaller({ db: kyselyDb, currentUser: defaultUser }));
        });

        it("gets the list of users, which is initially empty", async () => {
            const { users } = await apiCaller.getUsers();
            expect(users).toHaveLength(1);
        });

        it(
            "adds a new software",
            async () => {
                expect(await getSoftwareRows()).toHaveLength(0);
                const initialSoftwares = await apiCaller.getSoftwareList();
                expectToEqual(initialSoftwares, []);

                await apiCaller.createSoftware({
                    formData: softwareFormData
                });

                const { users } = await apiCaller.getUsers();
                expect(users).toHaveLength(1);
                user = users[0];
                expectToMatchObject(user, {
                    id: expect.any(Number),
                    email: defaultUser.email,
                    organization: defaultUser.organization
                });

                const softwareRows = await getSoftwareRows();
                expect(softwareRows).toHaveLength(1);

                actualSoftwareId = softwareRows[0].id;

                expectToMatchObject(softwareRows[0], {
                    "customAttributes": {
                        "doRespectRgaa": softwareFormData.customAttributes?.doRespectRgaa ?? undefined,
                        "isFromFrenchPublicService": softwareFormData.customAttributes?.isFromFrenchPublicService,
                        "isPresentInSupportContract": softwareFormData.customAttributes?.isPresentInSupportContract
                    },
                    "name": softwareFormData.name,
                    "isStillInObservation": false,
                    "id": expect.any(Number),
                    "addedByUserId": user.id
                });

                // Expect to have the created externalData
                const result = await kyselyDb
                    .selectFrom("software_external_datas")
                    .select("externalId")
                    .where("softwareId", "=", actualSoftwareId)
                    .where("sourceSlug", "=", softwareFormData.sourceSlug)
                    .executeTakeFirst();
                expect(result!.externalId).toEqual(softwareFormData.externalIdForSource);

                const similarSoftsInDb = await kyselyDb
                    .selectFrom("softwares__similar_software_external_datas")
                    .selectAll()
                    .execute();

                expect(similarSoftsInDb).toHaveLength(softwareFormData.similarSoftwareExternalDataItems.length);
                softwareFormData.similarSoftwareExternalDataItems.forEach(similarExternalData => {
                    expectToMatchObject(similarSoftsInDb[0], {
                        softwareId: actualSoftwareId,
                        similarExternalId: similarExternalData.externalId
                    });
                });
            },
            { timeout: 10_000 }
        );

        it("gets the list of users, which now has the user which added the software", async () => {
            const { users } = await apiCaller.getUsers();
            expect(users).toHaveLength(1);
            expectToMatchObject(users[0], {
                "email": defaultUser.email,
                "organization": defaultUser.organization
            });
        });

        it("gets the new software in the list", async () => {
            const softwares = await apiCaller.getSoftwareList();
            expect(softwares).toHaveLength(1);
            expectToMatchObject(softwares[0], { name: softwareFormData.name });
        });

        it("adds a user as user of the software", async () => {
            expect(await getUserRows()).toHaveLength(1);
            expect(await getSoftwareRows()).toHaveLength(1);
            expect(await getSoftwareUserRows()).toHaveLength(0);

            await apiCaller.createUserOrReferent({
                formData: declarationFormData,
                softwareId: actualSoftwareId
            });

            if (declarationFormData.declarationType !== "user")
                throw new Error("This test is only for user declaration");

            const softwareUserRows = await getSoftwareUserRows();
            expect(softwareUserRows).toHaveLength(1);

            expectToEqual(softwareUserRows[0], {
                "userId": expect.any(Number),
                "softwareId": expect.any(Number),
                "os": declarationFormData.os ?? null,
                "serviceUrl": declarationFormData.serviceUrl ?? null,
                "useCaseDescription": declarationFormData.usecaseDescription,
                "version": declarationFormData.version
            });
        });

        it("adds an instance of the software", async () => {
            instanceFormData = createInstanceFormData({ mainSoftwareSillId: actualSoftwareId });
            expect(await getSoftwareRows()).toHaveLength(1);
            expect(await getInstanceRows()).toHaveLength(0);
            await apiCaller.createInstance({
                formData: instanceFormData
            });
            const instanceRows = await getInstanceRows();
            expect(instanceRows).toHaveLength(1);
            expectToMatchObject(instanceRows[0], {
                "id": expect.any(Number),
                "addedByUserId": user.id,
                "mainSoftwareSillId": actualSoftwareId,
                "organization": instanceFormData.organization,
                "instanceUrl": instanceFormData.instanceUrl,
                "isPublic": instanceFormData.isPublic,
                "targetAudience": instanceFormData.targetAudience
            });
        });

        it("gets the new instances in the list", async () => {
            const instances = await apiCaller.getInstances();
            expect(instances).toHaveLength(1);
            expectToMatchObject(instances[0], {
                "id": expect.any(Number),
                "mainSoftwareSillId": actualSoftwareId,
                "organization": instanceFormData.organization,
                "instanceUrl": instanceFormData.instanceUrl,
                "isPublic": instanceFormData.isPublic,
                "targetAudience": instanceFormData.targetAudience
            });
        });
    });

    const getSoftwareRows = async () => kyselyDb.selectFrom("softwares").selectAll().execute();
    const getUserRows = () => kyselyDb.selectFrom("users").selectAll().execute();
    const getSoftwareUserRows = () => kyselyDb.selectFrom("software_users").selectAll().execute();
    const getInstanceRows = () => kyselyDb.selectFrom("instances").selectAll().execute();
});
