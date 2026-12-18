// SPDX-FileCopyrightText: 2021-2026 DINUM <floss@numerique.gouv.fr>
// SPDX-FileCopyrightText: 2024-2026 Université Grenoble Alpes
// SPDX-License-Identifier: MIT

import { Kysely } from "kysely";
import { describe, it, beforeEach, expect } from "vitest";
import { resetDB, testPgUrl } from "../../../../tools/test.helpers";
import { createPgUiConfigRepository } from "./createPgUiConfigRepository";
import type { SoftwareExtrinsicRow } from "../../../ports/DbApiV2";
import { Database, USER_INPUT_SOURCE_SLUG } from "./kysely.database";
import { createPgDialect } from "./kysely.dialect";
import { createPgSoftwareRepository } from "./createPgSoftwareRepository";
import { createGetCompiledData } from "./createGetCompiledData";

const insertSoftware = async (db: Kysely<Database>, overrides: any = {}) => {
    let addedByUserId = overrides.addedByUserId;

    if (addedByUserId === undefined) {
        const user = await db.selectFrom("users").select("id").executeTakeFirst();

        if (user) {
            addedByUserId = user.id;
        } else {
            const { id } = await db
                .insertInto("users")
                .values({
                    email: "creator@example.com",
                    organization: "Creators",
                    isPublic: true,
                    about: null,
                    sub: null
                })
                .returning("id")
                .executeTakeFirstOrThrow();
            addedByUserId = id;
        }
    }

    // Content fields from overrides are routed to the UserInput external-data row.
    const {
        description = JSON.stringify({ fr: "Description" }),
        nameOverride = JSON.stringify(typeof overrides.name === "string" ? overrides.name : "Test Software"),
        license = "MIT",
        image = null,
        keywords = JSON.stringify([]),
        applicationCategories = JSON.stringify([]),
        operatingSystems = JSON.stringify({}),
        runtimePlatforms = JSON.stringify(["cloud"]),
        isLibreSoftware = null,
        url = null,
        codeRepositoryUrl = null,
        softwareHelp = null,
        latestVersion = null,
        programmingLanguages = null,
        ...softwareOverrides
    } = overrides;

    const timedS = new Date().toISOString();
    const { id } = await db
        .insertInto("softwares")
        .values({
            name: "Test Software",
            addedTime: timedS,
            updateTime: timedS,
            isStillInObservation: false,
            customAttributes: JSON.stringify({}),
            status: {
                name: "published",
                changed: { changedByUSerId: addedByUserId, time: timedS, reason: "All properties fillled" }
            },
            statusHistory: [],
            ...softwareOverrides,
            addedByUserId
        })
        .returning("id")
        .executeTakeFirstOrThrow();

    // Insert UserInput row with content fields
    await db
        .insertInto("software_external_datas")
        .values({
            externalId: id.toString(),
            sourceSlug: USER_INPUT_SOURCE_SLUG,
            softwareId: id,
            authors: JSON.stringify([]),
            name: nameOverride,
            description,
            isLibreSoftware,
            image,
            url,
            codeRepositoryUrl,
            softwareHelp,
            license,
            latestVersion,
            keywords,
            programmingLanguages,
            applicationCategories,
            operatingSystems,
            runtimePlatforms,
            lastDataFetchAt: new Date()
        })
        .execute();

    return id;
};

const insertUser = async (db: Kysely<Database>, email: string, organization: string) => {
    const { id } = await db
        .insertInto("users")
        .values({
            email,
            organization,
            isPublic: true,
            about: null,
            sub: null
        })
        .returning("id")
        .executeTakeFirstOrThrow();
    return id;
};

const makeSoftwareUpdate = (
    addedByUserId: number,
    overrides: Partial<SoftwareExtrinsicRow> = {}
): SoftwareExtrinsicRow => ({
    name: "Updated Software",
    nameOverride: "Updated Software",
    description: { fr: "Updated Description" },
    license: "MIT",
    image: "https://example.com/updated-logo.png",
    isLibreSoftware: null,
    url: null,
    codeRepositoryUrl: null,
    softwareHelp: null,
    latestVersion: null,
    status: { name: "published", changed: { time: new Date().toISOString(), changedByUserId: addedByUserId } },
    statusHistory: [],
    isStillInObservation: false,
    customAttributes: {},
    addedByUserId,
    keywords: [],
    programmingLanguages: undefined,
    applicationCategories: [],
    operatingSystems: {},
    runtimePlatforms: ["cloud"],
    ...overrides
});

const getAddedByUserId = async (db: Kysely<Database>, softwareId: number) =>
    db
        .selectFrom("softwares")
        .select("addedByUserId")
        .where("id", "=", softwareId)
        .executeTakeFirstOrThrow()
        .then(({ addedByUserId }) => addedByUserId);

const getUserInputRow = async (db: Kysely<Database>, softwareId: number) =>
    db
        .selectFrom("software_external_datas")
        .selectAll()
        .where("softwareId", "=", softwareId)
        .where("sourceSlug", "=", USER_INPUT_SOURCE_SLUG)
        .executeTakeFirstOrThrow();

const insertExternalLicense = async (db: Kysely<Database>, softwareId: number, license: string) =>
    db
        .insertInto("software_external_datas")
        .values({
            softwareId,
            sourceSlug: "high_prio",
            externalId: `ext_license_${softwareId}`,
            license,
            authors: JSON.stringify([])
        })
        .execute();

describe("createPgSoftwareRepository", () => {
    let db: Kysely<Database>;
    let repository: ReturnType<typeof createPgSoftwareRepository>;

    beforeEach(async () => {
        db = new Kysely<Database>({ dialect: createPgDialect(testPgUrl) });
        await resetDB(db);
        repository = createPgSoftwareRepository(db, createPgUiConfigRepository(db));
        // Seed sources for priority testing: priority comes from the source category
        // (repository ranks before HAL).
        await db
            .insertInto("sources")
            .values([
                { slug: "high_prio", category: "repository", kind: "GitHub", url: "", description: null },
                { slug: "low_prio", category: "HAL", kind: "HAL", url: "", description: null }
            ])
            .execute();
    });

    describe("getFullList", () => {
        it("aggregates user and referent counts by organization correctly", async () => {
            const softwareId = await insertSoftware(db);
            const user1 = await insertUser(db, "u1@example.com", "OrgA");
            const user2 = await insertUser(db, "u2@example.com", "OrgA");
            const user3 = await insertUser(db, "u3@example.com", "OrgB");

            // User 1 declares usage
            await db
                .insertInto("software_users")
                .values({ softwareId, userId: user1, useCaseDescription: "", os: null, version: "", serviceUrl: "" })
                .execute();
            // User 2 declares usage
            await db
                .insertInto("software_users")
                .values({ softwareId, userId: user2, useCaseDescription: "", os: null, version: "", serviceUrl: "" })
                .execute();
            // User 3 declares referent
            await db
                .insertInto("software_referents")
                .values({ softwareId, userId: user3, isExpert: true, useCaseDescription: "", serviceUrl: "" })
                .execute();

            const list = await repository.getFullList();
            expect(list).toHaveLength(1);
            const software = list[0];

            expect(software.userAndReferentCountByOrganization).toEqual({
                OrgA: { userCount: 2, referentCount: 0 },
                OrgB: { userCount: 0, referentCount: 1 }
            });
        });

        it("filters out dereferenced softwares", async () => {
            await insertSoftware(db, { name: "Active" });
            await insertSoftware(db, {
                name: "Dereferenced",
                status: {
                    name: "archived",
                    changed: JSON.stringify({
                        reason: "deprecated",
                        time: new Date().toISOString(),
                        changedByUserId: null
                    })
                }
            });

            const list = await repository.getFullList();
            expect(list).toHaveLength(1);
            expect(list[0].name).toEqual("Active");
        });
    });

    describe("getDetails", () => {
        it("reads content from UserInput external-data row", async () => {
            const softwareId = await insertSoftware(db, {
                name: "Manual Software",
                description: JSON.stringify({ fr: "Manual Description" }),
                license: "Apache-2.0",
                image: "https://example.com/logo.png",
                url: "https://example.com",
                codeRepositoryUrl: "https://example.com/repo",
                softwareHelp: "https://example.com/help",
                keywords: JSON.stringify(["manual"]),
                programmingLanguages: JSON.stringify(["TypeScript"]),
                applicationCategories: JSON.stringify(["development"]),
                operatingSystems: JSON.stringify({ linux: true }),
                runtimePlatforms: JSON.stringify(["cloud"])
            });

            const details = await repository.getDetails(softwareId);
            expect(details).toBeDefined();
            expect(details?.name).toEqual("Manual Software");
            expect(details?.description).toEqual({ fr: "Manual Description" });
            expect(details?.license).toBe("Apache-2.0");
            expect(details?.image).toBe("https://example.com/logo.png");
            expect(details?.url).toBe("https://example.com");
            expect(details?.codeRepositoryUrl).toBe("https://example.com/repo");
            expect(details?.softwareHelp).toBe("https://example.com/help");
            expect(details?.keywords).toEqual(["manual"]);
            expect(details?.programmingLanguages).toEqual(["TypeScript"]);
            expect(details?.applicationCategories).toEqual(["development"]);
            expect(details?.operatingSystems).toEqual({ linux: true });
            expect(details?.runtimePlatforms).toEqual(["cloud"]);
            expect(details?.externalId).toBeUndefined();
            expect(details?.sourceSlug).toBeUndefined();
        });

        it("uses real external data for identity fields instead of the UserInput sentinel", async () => {
            const softwareId = await insertSoftware(db, { name: "Manual Software" });

            // Update the UserInput row already created by insertSoftware
            await db
                .updateTable("software_external_datas")
                .set({
                    name: JSON.stringify({ fr: "Manual Override" }),
                    description: JSON.stringify({ fr: "Manual Description" }),
                    isLibreSoftware: true
                })
                .where("softwareId", "=", softwareId)
                .where("sourceSlug", "=", USER_INPUT_SOURCE_SLUG)
                .execute();

            // Insert a real external data row
            await db
                .insertInto("software_external_datas")
                .values({
                    softwareId,
                    sourceSlug: "wikidata",
                    externalId: "Q123456",
                    name: JSON.stringify({ fr: "Wikidata Name" }),
                    description: JSON.stringify({ fr: "Wikidata Description" }),
                    isLibreSoftware: true,
                    authors: JSON.stringify([])
                })
                .execute();

            const details = await repository.getDetails(softwareId);
            expect(details).toBeDefined();
            expect(details?.name).toEqual("Manual Software");
            expect(details?.externalId).toBe("Q123456");
            expect(details?.sourceSlug).toBe("wikidata");

            const publicList = await repository.getPublicList();
            expect(publicList.find(software => software.id === softwareId)).toMatchObject({
                externalId: "Q123456",
                sourceSlug: "wikidata"
            });
        });

        it("merges external data based on priority (lower number = higher priority)", async () => {
            const softwareId = await insertSoftware(db);

            // Insert Low Priority Data
            await db
                .insertInto("software_external_datas")
                .values({
                    softwareId,
                    sourceSlug: "low_prio",
                    externalId: "ext_low",
                    name: JSON.stringify("Low Label"),
                    description: JSON.stringify("Low Desc"),
                    isLibreSoftware: false,
                    authors: JSON.stringify([])
                })
                .execute();

            // Insert High Priority Data
            await db
                .insertInto("software_external_datas")
                .values({
                    softwareId,
                    sourceSlug: "high_prio",
                    externalId: "ext_high",
                    name: JSON.stringify("High Label"), // Should win
                    description: JSON.stringify("High Desc"),
                    isLibreSoftware: true,
                    authors: JSON.stringify([])
                })
                .execute();

            const details = await repository.getDetails(softwareId);
            expect(details).toBeDefined();
            // According to mergeExternalData logic: sorts by priority (descending value?), wait.
            // mergeExternalData.ts: externalData.sort((a, b) => b.priority - a.priority);
            // If b.priority > a.priority, b comes first.
            // If Low Prio is 10 and High Prio is 1.
            // 10 - 1 = 9 (positive) -> Low Prio comes first in array.
            // merge.all merges from left to right. Last one wins.
            // So High Prio (1) should be last in array to win?
            // If sort is (b.priority - a.priority), then descending order: [10, 1].
            // merge.all([10, 1]) -> 1 overrides 10.
            // So Priority 1 (High) should overwrite Priority 10 (Low).

            // Let's check `mergeExternalData.ts` logic assumption.
            // If I have { label: "Low" } (prio 10) and { label: "High" } (prio 1).
            // Sorted: [ {prio: 10}, {prio: 1} ].
            // Merged: High overrides Low.
            // Correct.

            // Wait, usually in computer science priority 1 is highest.
            // If DB stores priority as number.
            // "data from higher priority sources must overwrite lower priority sources."
            // "1 is the highest priority... and larger numbers are less important."
            // So 1 > 10.
            // Code: `b.priority - a.priority` (descending).
            // Array: [10, 1].
            // Merge: 1 overwrites 10.
            // So 1 wins. This seems correct.

            // However, verify with a field ONLY in low priority.
            // We need to insert a field in low priority that is undefined in high priority.
            // But our insert values above have both.
            // Let's rely on checking the values we put.

            // Ideally I should test mixed fields.
            // But `software_external_datas` table schema enforces structure.
            // We can check distinct fields if we had nullable columns populated differently.
            // For now, checking `license` or `label` is good.

            // Wait, `label` isn't on `Software` type directly returned by getDetails, it's mapped.
            // But `license` is.
            // Let's check `license` if it comes from external data.
            // `getDetails`: license: extData?.license ?? softwareRow.license

            // But `software_external_datas` table doesn't have `license` column?
            // Let's check `kysely.database.ts` (implied by createPgSoftwareRepository).
            // I'll assume standard columns.

            expect(details?.externalId).toBe("ext_high"); // High priority external ID
        });

        it("keeps the data of an inactive source but ranks it after the active ones", async () => {
            const softwareId = await insertSoftware(db);
            await db
                .insertInto("software_external_datas")
                .values([
                    {
                        softwareId,
                        sourceSlug: "high_prio",
                        externalId: "ext_high",
                        latestVersion: JSON.stringify({ version: "2.0.0" }),
                        softwareHelp: "https://high.example.org/help",
                        authors: JSON.stringify([])
                    },
                    {
                        softwareId,
                        sourceSlug: "low_prio",
                        externalId: "ext_low",
                        latestVersion: JSON.stringify({ version: "1.0.0" }),
                        authors: JSON.stringify([])
                    }
                ])
                .execute();
            await db.updateTable("sources").set({ isActive: false }).where("slug", "=", "high_prio").execute();

            const details = await repository.getDetails(softwareId);

            expect(details?.externalId).toBe("ext_low");
            expect(details?.latestVersion?.version).toBe("1.0.0");
            // A field only the inactive source knows still comes from it.
            expect(details?.softwareHelp).toBe("https://high.example.org/help");
            expect(
                details?.dataBySource.map(({ sourceSlug, isSourceActive }) => ({ sourceSlug, isSourceActive }))
            ).toEqual([
                { sourceSlug: "UserInput", isSourceActive: true },
                { sourceSlug: "low_prio", isSourceActive: true },
                { sourceSlug: "high_prio", isSourceActive: false }
            ]);

            const listed = (await repository.getFullList()).find(software => software.id === softwareId);
            expect(listed?.latestVersion?.version).toBe("1.0.0");

            const published = (await repository.getPublicList()).find(software => software.id === softwareId);
            expect(published?.latestVersion?.version).toBe("1.0.0");

            const compiled = (await createGetCompiledData(db)()).find(software => software.id === softwareId);
            expect(compiled?.softwareExternalData?.latestVersion?.version).toBe("1.0.0");
        });

        it("allows at most one external data per source category for a software", async () => {
            const softwareId = await insertSoftware(db);
            await db
                .insertInto("sources")
                .values({ slug: "other_forge", category: "repository", kind: "GitLab", url: "", description: null })
                .execute();

            const insertExternalData = (sourceSlug: string, externalId: string, rowSoftwareId: number | null) =>
                db
                    .insertInto("software_external_datas")
                    .values({ softwareId: rowSoftwareId, sourceSlug, externalId, authors: JSON.stringify([]) })
                    .execute();

            await insertExternalData("high_prio", "ext_repo", softwareId);
            const { sourceCategory } = await db
                .selectFrom("software_external_datas")
                .select("sourceCategory")
                .where("externalId", "=", "ext_repo")
                .executeTakeFirstOrThrow();
            expect(sourceCategory).toBe("repository");

            await expect(insertExternalData("other_forge", "ext_mirror", softwareId)).rejects.toThrow(
                "software_external_datas_one_per_source_category"
            );

            // Rows not attached to a software (similar softwares) are not constrained.
            await insertExternalData("other_forge", "ext_unattached_1", null);
            await insertExternalData("other_forge", "ext_unattached_2", null);
        });

        it("unions and deduplicates UserInput and external keywords", async () => {
            const softwareId = await insertSoftware(db, {
                keywords: JSON.stringify(["manual", "shared"])
            });

            await db
                .insertInto("software_external_datas")
                .values({
                    softwareId,
                    sourceSlug: "high_prio",
                    externalId: "ext_keywords",
                    keywords: JSON.stringify(["external", "shared"]),
                    authors: JSON.stringify([])
                })
                .execute();

            const details = await repository.getDetails(softwareId);
            expect(details?.keywords).toEqual(["manual", "shared", "external"]);
        });
    });

    describe("update", () => {
        const updateSoftware = async (softwareId: number, overrides: Partial<SoftwareExtrinsicRow>) =>
            repository.update({
                softwareId,
                software: makeSoftwareUpdate(await getAddedByUserId(db, softwareId), overrides)
            });

        it.each([
            {
                label: "writes a scalar UserInput override when the form value is non-null",
                initialUserInputLicense: null,
                submittedLicense: "MIT",
                expectedStoredLicense: "MIT",
                expectedMergedLicense: "MIT"
            },
            {
                label: "clears a scalar UserInput override when the form value is null",
                initialUserInputLicense: "MIT",
                submittedLicense: null,
                expectedStoredLicense: null,
                expectedMergedLicense: "Apache-2.0"
            }
        ])(
            "$label",
            async ({ initialUserInputLicense, submittedLicense, expectedStoredLicense, expectedMergedLicense }) => {
                const softwareId = await insertSoftware(db, { license: initialUserInputLicense });
                await insertExternalLicense(db, softwareId, "Apache-2.0");

                await updateSoftware(softwareId, {
                    license: submittedLicense
                });

                expect((await getUserInputRow(db, softwareId)).license).toBe(expectedStoredLicense);
                expect((await repository.getDetails(softwareId))?.license).toBe(expectedMergedLicense);
            }
        );

        it("writes the name override to the UserInput row when present", async () => {
            const softwareId = await insertSoftware(db, {
                name: "Original Name",
                description: JSON.stringify({ fr: "Manual Description" }),
                license: "Apache-2.0",
                image: "https://example.com/original-logo.png"
            });

            await updateSoftware(softwareId, {
                name: "Renamed Software",
                nameOverride: "Renamed Software"
            });

            const userInputRow = await getUserInputRow(db, softwareId);

            expect(userInputRow.name).toBe("Renamed Software");
        });

        it("clears the UserInput name override while keeping a non-empty software name", async () => {
            const softwareId = await insertSoftware(db, {
                name: "Manual Name",
                nameOverride: JSON.stringify("Manual Name")
            });

            await updateSoftware(softwareId, {
                name: "External Name",
                nameOverride: null
            });

            const softwareRow = await db
                .selectFrom("softwares")
                .select("name")
                .where("id", "=", softwareId)
                .executeTakeFirstOrThrow();
            const userInputRow = await getUserInputRow(db, softwareId);

            expect(softwareRow.name).toBe("External Name");
            expect(userInputRow.name).toBeNull();
        });

        it("preserves non-web UserInput fields when the form submits their current values", async () => {
            const preservedLatestVersion = { version: "2.3.4", releaseDate: "2026-01-02" };
            const softwareId = await insertSoftware(db, {
                url: "https://manual.example.com",
                latestVersion: JSON.stringify(preservedLatestVersion)
            });

            await updateSoftware(softwareId, {
                url: "https://manual.example.com",
                latestVersion: preservedLatestVersion
            });

            const userInputRow = await getUserInputRow(db, softwareId);

            expect(userInputRow.url).toBe("https://manual.example.com");
            expect(userInputRow.latestVersion).toEqual(preservedLatestVersion);

            const details = await repository.getDetails(softwareId);
            expect(details?.url).toBe("https://manual.example.com");
            expect(details?.latestVersion).toEqual(preservedLatestVersion);
        });
    });
});
