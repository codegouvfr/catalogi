// SPDX-FileCopyrightText: 2021-2026 DINUM <floss@numerique.gouv.fr>
// SPDX-FileCopyrightText: 2024-2026 Université Grenoble Alpes
// SPDX-License-Identifier: MIT

import { Kysely, sql } from "kysely";
import { describe, it, beforeAll, beforeEach, expect } from "vitest";
import {
    emptyExternalData,
    emptyExternalDataCleaned,
    expectToEqual,
    expectToMatchObject,
    resetDB,
    stubGitHubApi,
    testPgUrl
} from "../../tools/test.helpers";
import type { DbApiV2 } from "../ports/DbApiV2";
import type { SoftwareFormData } from "./readWriteSillData";
import { createKyselyPgDbApi } from "../adapters/dbApi/kysely/createPgDbApi";
import type { Database } from "../adapters/dbApi/kysely/kysely.database";
import { createPgDialect } from "../adapters/dbApi/kysely/kysely.dialect";
import { makeCreateSofware } from "./createSoftware";
import { makeRefreshExternalDataForSoftware, makeRefreshExternalData } from "./refreshExternalData";
import { SoftwareExternalDataOption } from "../ports/GetSoftwareExternalDataOptions";

const viteOption: SoftwareExternalDataOption = {
    externalId: "Q111590996" /* viteJS */,
    sourceSlug: "wikidata",
    name: "Vite JS",
    description: "Vite JS is a build tool for modern web development.",
    isLibreSoftware: true
};

const craSoftwareFormData = {
    operatingSystems: {},
    runtimePlatforms: [],
    externalIdForSource: "Q118629387",
    sourceSlug: "wikidata",
    name: "Create react app",
    nameOverride: "Create react app",
    description: "To create React apps.",
    license: "MIT",
    similarSoftwareExternalDataItems: [viteOption],
    image: "https://example.com/logo.png",
    keywords: ["Productivity", "Task", "Management"],
    customAttributes: {
        isPresentInSupportContract: true,
        isFromFrenchPublicService: true,
        doRespectRgaa: true
    },
    isLibreSoftware: null,
    url: null,
    codeRepositoryUrl: null,
    softwareHelp: null,
    latestVersion: null
} satisfies SoftwareFormData;

const apacheSoftwareId = 6;

const sortSoftwareExternalDataForAssertion = <
    T extends { softwareId?: number | null; sourceSlug: string; externalId: string }
>(
    softwareExternalData: T[] | undefined
): T[] =>
    [...(softwareExternalData ?? [])].sort((left, right) => {
        const softwareIdComparison =
            (left.softwareId ?? Number.MAX_SAFE_INTEGER) - (right.softwareId ?? Number.MAX_SAFE_INTEGER);
        if (softwareIdComparison !== 0) return softwareIdComparison;

        const sourceComparison = left.sourceSlug.localeCompare(right.sourceSlug);
        if (sourceComparison !== 0) return sourceComparison;

        return left.externalId.localeCompare(right.externalId);
    });

const insertApacheWithCorrectId = async (db: Kysely<Database>, userId: number) => {
    await db
        .insertInto("softwares")
        .values({
            id: apacheSoftwareId,
            name: "Apache HTTP Server",
            isStillInObservation: false,
            addedByUserId: userId,
            status: JSON.stringify({
                name: "published",
                changed: { time: new Date(1728462232094).toISOString(), changedByUserId: userId }
            }),
            statusHistory: JSON.stringify([]),
            addedTime: new Date(1728462232094).toISOString(),
            updateTime: new Date(1728462232094).toISOString(),
            customAttributes: JSON.stringify({
                isPresentInSupportContract: true,
                isFromFrenchPublicService: false,
                doRespectRgaa: false
            })
        })
        .execute();

    await db
        .insertInto("software_external_datas")
        .values({
            externalId: "Q11354",
            sourceSlug: "wikidata",
            softwareId: apacheSoftwareId,
            authors: JSON.stringify([]),
            name: JSON.stringify(""),
            description: JSON.stringify("")
        })
        .execute();
};

const acceleroId = 2;
const insertAcceleroWithCorrectId = async (db: Kysely<Database>, userId: number) => {
    await db
        .insertInto("softwares")
        .values({
            id: acceleroId,
            name: "Acceleo",
            isStillInObservation: false,
            addedByUserId: userId,
            status: JSON.stringify({
                name: "published",
                changed: { time: new Date(1514764800000).toISOString(), changedByUserId: userId }
            }),
            statusHistory: JSON.stringify([]),
            addedTime: new Date(1514764800000).toISOString(),
            updateTime: new Date(1514764800000).toISOString(),
            customAttributes: JSON.stringify({
                isPresentInSupportContract: false,
                isFromFrenchPublicService: false,
                doRespectRgaa: false
            })
        })
        .execute();

    await db
        .insertInto("software_external_datas")
        .values({
            externalId: "Q2822666",
            sourceSlug: "wikidata",
            softwareId: acceleroId,
            authors: JSON.stringify([]),
            name: JSON.stringify(""),
            description: JSON.stringify("")
        })
        .execute();

    return acceleroId;
};

const archivedSoftwareId = 7;
const insertArchivedSoftwareWithCorrectId = async (db: Kysely<Database>, userId: number) => {
    await db
        .insertInto("softwares")
        .values({
            id: archivedSoftwareId,
            name: "Archived Software",
            isStillInObservation: false,
            addedByUserId: userId,
            status: JSON.stringify({
                name: "archived",
                changed: { time: new Date(1514764800000).toISOString(), changedByUserId: userId }
            }),
            statusHistory: JSON.stringify([]),
            addedTime: new Date(1514764800000).toISOString(),
            updateTime: new Date(1514764800000).toISOString(),
            customAttributes: JSON.stringify({
                isPresentInSupportContract: false,
                isFromFrenchPublicService: false,
                doRespectRgaa: false
            })
        })
        .execute();

    await db
        .insertInto("software_external_datas")
        .values({
            externalId: "Q1234567",
            sourceSlug: "wikidata",
            softwareId: archivedSoftwareId,
            authors: JSON.stringify([]),
            name: JSON.stringify(""),
            description: JSON.stringify("")
        })
        .execute();

    return archivedSoftwareId;
};

describe("fetches software extra data (from different providers)", () => {
    let fetchAndSaveSoftwareExtraDataBySoftwareId: Awaited<ReturnType<typeof makeRefreshExternalDataForSoftware>>;
    let dbApi: DbApiV2;
    let db: Kysely<Database>;
    let craSoftwareId: number;

    beforeAll(() => {
        stubGitHubApi({
            "/repos/facebook/create-react-app": { id: 63537249 },
            "/repos/vitejs/vite": { id: 257485422 },
            "/repos/apache/httpd": { id: 205423 }
        });
    });

    beforeEach(async () => {
        db = new Kysely<Database>({ dialect: createPgDialect(testPgUrl) });
        await resetDB(db);

        await sql`SELECT setval('softwares_id_seq', 11, false)`.execute(db);

        dbApi = createKyselyPgDbApi(db);

        const userId = await dbApi.user.add({
            email: "myuser@example.com",
            organization: "myorg",
            about: "my about",
            isPublic: false,
            sub: null,
            role: "user"
        });

        const makeSoftware = makeCreateSofware({ dbApi, withUserInput: true });
        craSoftwareId = await makeSoftware({
            formData: craSoftwareFormData,
            userId
        });

        await insertApacheWithCorrectId(db, userId);
        await insertAcceleroWithCorrectId(db, userId);
        await insertArchivedSoftwareWithCorrectId(db, userId);

        fetchAndSaveSoftwareExtraDataBySoftwareId = makeRefreshExternalDataForSoftware({
            dbApi
        });
    });

    it("does nothing if the software is not found", async () => {
        const initialExternalSoftwarePackagesBeforeFetching = [
            emptyExternalData({
                "externalId": "Q2822666",
                "softwareId": 2,
                "sourceSlug": "wikidata"
            }),
            emptyExternalData({
                "externalId": "Q11354",
                "softwareId": 6,
                "sourceSlug": "wikidata"
            }),
            emptyExternalData({
                "externalId": "Q1234567",
                "softwareId": 7,
                "sourceSlug": "wikidata"
            }),
            expect.objectContaining({
                externalId: "11",
                sourceSlug: "UserInput",
                softwareId: 11
            }),
            emptyExternalData({
                externalId: "Q118629387",
                sourceSlug: "wikidata",
                softwareId: 11
            }),
            emptyExternalData({
                externalId: "Q111590996",
                sourceSlug: "wikidata",
                name: viteOption.name,
                description: viteOption.description,
                isLibreSoftware: viteOption.isLibreSoftware
            })
        ];

        const softwareExternalDatas = await db
            .selectFrom("software_external_datas")
            .selectAll()
            .orderBy("softwareId", "asc")
            .orderBy("sourceSlug", "asc")
            .execute();

        expectToMatchObject(softwareExternalDatas, initialExternalSoftwarePackagesBeforeFetching);

        await fetchAndSaveSoftwareExtraDataBySoftwareId({ softwareId: 404 });

        const updatedSoftwareExternalDatas = await db
            .selectFrom("software_external_datas")
            .selectAll()
            .orderBy("softwareId", "asc")
            .orderBy("sourceSlug", "asc")
            .execute();

        expectToEqual(updatedSoftwareExternalDatas, softwareExternalDatas);
    });

    it("keeps the data of an inactive source without fetching it, until it is reactivated", async () => {
        // The lookup source can't be inactive: wikidata stops being it for this test.
        await db
            .updateTable("sources")
            .set({ isLookupSource: false, isActive: false })
            .where("slug", "=", "wikidata")
            .execute();
        const before = await db
            .selectFrom("software_external_datas")
            .selectAll()
            .where("softwareId", "=", craSoftwareId)
            .where("sourceSlug", "=", "wikidata")
            .executeTakeFirstOrThrow();

        await fetchAndSaveSoftwareExtraDataBySoftwareId({ softwareId: craSoftwareId });

        const after = await db
            .selectFrom("software_external_datas")
            .selectAll()
            .where("softwareId", "=", craSoftwareId)
            .where("sourceSlug", "=", "wikidata")
            .executeTakeFirstOrThrow();
        expectToEqual(after, before);
        expect(after.lastDataFetchAt).toBeNull();

        // Control: the same refresh fetches the source once active again.
        await db.updateTable("sources").set({ isActive: true }).where("slug", "=", "wikidata").execute();
        await fetchAndSaveSoftwareExtraDataBySoftwareId({ softwareId: craSoftwareId });
        const refetched = await db
            .selectFrom("software_external_datas")
            .select("lastDataFetchAt")
            .where("softwareId", "=", craSoftwareId)
            .where("sourceSlug", "=", "wikidata")
            .executeTakeFirstOrThrow();
        expect(refetched.lastDataFetchAt).not.toBeNull();
    }, 20_000);

    it(
        "gets software external data and saves it, and does not save other extra data if there is nothing relevant",
        async () => {
            const softwareExternalDatas = await db.selectFrom("software_external_datas").selectAll().execute();
            expect(softwareExternalDatas).toHaveLength(6);

            const source = await db
                .selectFrom("sources")
                .selectAll()
                .where("kind", "=", "wikidata")
                .executeTakeFirstOrThrow();
            if (!source) throw new Error("Source not found");

            await fetchAndSaveSoftwareExtraDataBySoftwareId({ softwareId: craSoftwareId });

            const updatedSoftwareExternalDatas = sortSoftwareExternalDataForAssertion(
                await dbApi.softwareExternalData.getAll()
            );

            expectToMatchObject(updatedSoftwareExternalDatas, [
                emptyExternalDataCleaned({
                    "externalId": "Q2822666",
                    "softwareId": 2,
                    "sourceSlug": "wikidata"
                }),
                emptyExternalDataCleaned({
                    "externalId": "Q11354",
                    "softwareId": 6,
                    "sourceSlug": "wikidata"
                }),
                emptyExternalDataCleaned({
                    "externalId": "Q1234567",
                    "softwareId": 7,
                    "sourceSlug": "wikidata"
                }),
                expect.objectContaining({
                    externalId: "11",
                    sourceSlug: "UserInput",
                    softwareId: craSoftwareId
                }),
                {
                    applicationCategories: [],
                    description: "deprecated tool for creating React SPA using webpack as bundler",
                    authors: [],
                    softwareHelp: undefined,
                    softwareId: craSoftwareId,
                    sourceSlug: source.slug,
                    externalId: craSoftwareFormData.externalIdForSource,
                    isLibreSoftware: true,
                    keywords: [],
                    name: "create-react-app",
                    license: expect.stringMatching(/MIT/i),
                    image: undefined,
                    codeRepositoryUrl: "https://github.com/facebook/create-react-app",
                    url: "https://create-react-app.dev/",
                    programmingLanguages: [],
                    referencePublications: [],
                    identifiers: [
                        {
                            "@type": "PropertyValue",
                            "additionalType": "Software",
                            "name": "ID on Wikidata",
                            "subjectOf": {
                                "@type": "WebSite",
                                "additionalType": "wikidata",
                                "name": "Wikidata",
                                "url": new URL("https://www.wikidata.org/")
                            },
                            "url": "https://www.wikidata.org/wiki/Q118629387",
                            "value": "Q118629387"
                        },
                        {
                            "@type": "PropertyValue",
                            "additionalType": "Repo",
                            "subjectOf": {
                                "@type": "WebSite",
                                "additionalType": "GitHub",
                                "name": "GitHub is a proprietary developer platform that allows developers to create, store, manage, and share their code.",
                                "url": new URL("https://github.com/")
                            },
                            "url": "https://github.com/facebook/create-react-app",
                            "value": "facebook/create-react-app",
                            "valueReference": "63537249"
                        }
                    ],
                    latestVersion: { version: "5.0.1", releaseDate: expect.any(String) },
                    dateCreated: new Date("2022-04-12T00:00:00.000Z"),
                    lastDataFetchAt: expect.any(Date),
                    repoMetadata: undefined,
                    providers: [],
                    operatingSystems: {
                        "android": false,
                        "ios": false,
                        "linux": false,
                        "mac": false,
                        "windows": false
                    },
                    runtimePlatforms: []
                },
                {
                    applicationCategories: [],
                    description: {
                        "en": "open-source JavaScript module bundler",
                        "fr": "Outil frontend"
                    },
                    authors: [
                        {
                            "@type": "Person",
                            identifiers: [
                                {
                                    value: "Q58482636",
                                    "@type": "PropertyValue"
                                }
                            ],
                            name: "Evan You",
                            url: `https://www.wikidata.org/wiki/Q58482636`
                        }
                    ],
                    softwareHelp: "https://ja.vitejs.dev/guide/",
                    sourceSlug: source.slug,
                    softwareId: undefined,
                    externalId: "Q111590996",
                    isLibreSoftware: true,
                    keywords: [],
                    name: "Vite",
                    license: expect.stringMatching(/MIT/i),
                    image: expect.stringContaining("Vite"),
                    codeRepositoryUrl: "https://github.com/vitejs/vite",
                    url: "https://vite.dev/",
                    programmingLanguages: ["JavaScript"],
                    referencePublications: [],
                    identifiers: [
                        {
                            "@type": "PropertyValue",
                            "additionalType": "Software",
                            "name": "ID on Wikidata",
                            "subjectOf": {
                                "@type": "WebSite",
                                "additionalType": "wikidata",
                                "name": "Wikidata",
                                "url": new URL("https://www.wikidata.org/")
                            },
                            "url": "https://www.wikidata.org/wiki/Q111590996",
                            "value": "Q111590996"
                        },
                        {
                            "@type": "PropertyValue",
                            "additionalType": "Repo",
                            "subjectOf": {
                                "@type": "WebSite",
                                "additionalType": "GitHub",
                                "name": "GitHub is a proprietary developer platform that allows developers to create, store, manage, and share their code.",
                                "url": new URL("https://github.com/")
                            },
                            "url": "https://github.com/vitejs/vite",
                            "value": "vitejs/vite",
                            "valueReference": "257485422"
                        }
                    ],
                    latestVersion: { version: expect.any(String), releaseDate: expect.any(String) },
                    dateCreated: expect.any(Date),
                    lastDataFetchAt: expect.any(Date),
                    repoMetadata: undefined,
                    providers: [],
                    operatingSystems: {
                        "android": false,
                        "ios": false,
                        "linux": false,
                        "mac": false,
                        "windows": false
                    },
                    runtimePlatforms: []
                }
            ]);

            const { lastDataFetchAt } = await db
                .selectFrom("software_external_datas")
                .select("lastDataFetchAt")
                .where("softwareId", "=", craSoftwareId)
                .executeTakeFirstOrThrow();
            expect(lastDataFetchAt).toBeTruthy();
        },
        { timeout: 20_000 }
    );

    it(
        "gets software external data and saves it, and save other extra data",
        async () => {
            const source = await db
                .selectFrom("sources")
                .selectAll()
                .where("kind", "=", "wikidata")
                .executeTakeFirstOrThrow();

            if (!source) throw new Error("Source not found");

            const softwareExternalDatas = await dbApi.softwareExternalData.getAll();
            expect(softwareExternalDatas).toHaveLength(6);

            await fetchAndSaveSoftwareExtraDataBySoftwareId({ softwareId: apacheSoftwareId });

            const updatedSoftwareExternalDatas = sortSoftwareExternalDataForAssertion(
                await dbApi.softwareExternalData.getAll()
            );
            expectToMatchObject(updatedSoftwareExternalDatas, [
                emptyExternalDataCleaned({
                    "externalId": "Q2822666",
                    "softwareId": 2,
                    "sourceSlug": "wikidata"
                }),
                {
                    applicationCategories: [],
                    description: {
                        en: "open-source web server software",
                        fr: "serveur web sous licence libre"
                    },
                    authors: [
                        {
                            "@type": "Organization",
                            identifiers: [
                                {
                                    value: "Q489709",
                                    "additionalType": "Organization",
                                    "name": "ID on Wikidata",
                                    "subjectOf": {
                                        "@type": "WebSite",
                                        "additionalType": "wikidata",
                                        "name": "Wikidata",
                                        "url": new URL("https://www.wikidata.org/")
                                    },
                                    "url": "https://www.wikidata.org/wiki/Q489709",
                                    "@type": "PropertyValue"
                                }
                            ],
                            name: "Apache Software Foundation",
                            url: "https://www.wikidata.org/wiki/Q489709"
                        }
                    ],
                    softwareHelp: undefined,
                    sourceSlug: source.slug,
                    softwareId: apacheSoftwareId,
                    externalId: "Q11354",
                    isLibreSoftware: true,
                    keywords: [],
                    name: "Apache HTTP Server",
                    license: "Apache License v2.0",
                    image: "https://commons.wikimedia.org/wiki/Special:FilePath/Apache_HTTP_server_logo_(2019-present).svg?width=250",
                    codeRepositoryUrl: "https://github.com/apache/httpd",
                    url: "https://httpd.apache.org/",
                    referencePublications: [],
                    programmingLanguages: ["C"],
                    latestVersion: { version: expect.any(String), releaseDate: expect.any(String) },
                    dateCreated: expect.any(Date),
                    lastDataFetchAt: expect.any(Date),
                    repoMetadata: undefined,
                    providers: [],
                    operatingSystems: {
                        "android": false,
                        "ios": false,
                        "linux": false,
                        "mac": false,
                        "windows": false
                    },
                    runtimePlatforms: []
                },
                emptyExternalDataCleaned({
                    "externalId": "Q1234567",
                    "softwareId": 7,
                    "sourceSlug": "wikidata"
                }),
                expect.objectContaining({
                    externalId: "11",
                    sourceSlug: "UserInput",
                    softwareId: craSoftwareId
                }),
                emptyExternalDataCleaned({
                    externalId: "Q118629387",
                    sourceSlug: "wikidata",
                    softwareId: 11
                }),
                emptyExternalDataCleaned({
                    externalId: "Q111590996",
                    sourceSlug: "wikidata",
                    name: viteOption.name,
                    description: viteOption.description,
                    isLibreSoftware: viteOption.isLibreSoftware
                })
            ]);
        },
        { timeout: 20_000 }
    );

    it("does not update external data for archived software", async () => {
        const initialExternalData = await db
            .selectFrom("software_external_datas")
            .select("lastDataFetchAt")
            .where("softwareId", "=", archivedSoftwareId)
            .executeTakeFirstOrThrow();

        const initialLastDataFetchAt = initialExternalData.lastDataFetchAt;

        await fetchAndSaveSoftwareExtraDataBySoftwareId({ softwareId: archivedSoftwareId });

        const updatedExternalData = await db
            .selectFrom("software_external_datas")
            .select("lastDataFetchAt")
            .where("softwareId", "=", archivedSoftwareId)
            .executeTakeFirstOrThrow();

        expect(updatedExternalData.lastDataFetchAt).toEqual(initialLastDataFetchAt);
    });

    it("does not update external data for rejected software", async () => {
        const userId = (await dbApi.user.getAll())[0].id;

        const rejectedSoftwareId = 8;
        await db
            .insertInto("softwares")
            .values({
                id: rejectedSoftwareId,
                name: "Rejected Software",
                isStillInObservation: false,
                addedByUserId: userId,
                status: JSON.stringify({
                    name: "rejected",
                    changed: { time: new Date(1514764800000).toISOString(), changedByUserId: userId }
                }),
                statusHistory: JSON.stringify([]),
                addedTime: new Date(1514764800000).toISOString(),
                updateTime: new Date(1514764800000).toISOString(),
                customAttributes: JSON.stringify({
                    isPresentInSupportContract: false,
                    isFromFrenchPublicService: false,
                    doRespectRgaa: false
                })
            })
            .execute();

        await db
            .insertInto("software_external_datas")
            .values({
                externalId: "Q00000000",
                sourceSlug: "wikidata",
                softwareId: rejectedSoftwareId,
                authors: JSON.stringify([]),
                name: JSON.stringify(""),
                description: JSON.stringify("")
            })
            .execute();

        const initialExternalData = await db
            .selectFrom("software_external_datas")
            .select("lastDataFetchAt")
            .where("softwareId", "=", rejectedSoftwareId)
            .executeTakeFirstOrThrow();

        const initialLastDataFetchAt = initialExternalData.lastDataFetchAt;

        await fetchAndSaveSoftwareExtraDataBySoftwareId({ softwareId: rejectedSoftwareId });

        const updatedExternalData = await db
            .selectFrom("software_external_datas")
            .select("lastDataFetchAt")
            .where("softwareId", "=", rejectedSoftwareId)
            .executeTakeFirstOrThrow();

        expect(updatedExternalData.lastDataFetchAt).toEqual(initialLastDataFetchAt);
    });

    it(
        "updates external data for published software with catalogStatus filter",
        async () => {
            const fetchAndSaveExternalData = makeRefreshExternalData({ dbApi });

            const source = await db
                .selectFrom("sources")
                .selectAll()
                .where("kind", "=", "wikidata")
                .executeTakeFirstOrThrow();

            if (!source) throw new Error("Source not found");

            const initialExternalData = await db
                .selectFrom("software_external_datas")
                .select("lastDataFetchAt")
                .where("softwareId", "=", apacheSoftwareId)
                .executeTakeFirstOrThrow();

            const initialLastDataFetchAt = initialExternalData.lastDataFetchAt;

            await fetchAndSaveExternalData({
                sourceSlugs: [source.slug],
                catalogStatus: ["published"]
            });

            const updatedExternalData = await db
                .selectFrom("software_external_datas")
                .select("lastDataFetchAt")
                .where("softwareId", "=", apacheSoftwareId)
                .executeTakeFirstOrThrow();

            expect(updatedExternalData.lastDataFetchAt).not.toEqual(initialLastDataFetchAt);
            expect(updatedExternalData.lastDataFetchAt).toBeTruthy();
        },
        { timeout: 30_000 }
    );

    it(
        "does not update external data for archived software with catalogStatus filter",
        async () => {
            const fetchAndSaveExternalData = makeRefreshExternalData({ dbApi });

            const source = await db
                .selectFrom("sources")
                .selectAll()
                .where("kind", "=", "wikidata")
                .executeTakeFirstOrThrow();

            if (!source) throw new Error("Source not found");

            const initialExternalData = await db
                .selectFrom("software_external_datas")
                .select("lastDataFetchAt")
                .where("softwareId", "=", archivedSoftwareId)
                .executeTakeFirstOrThrow();

            const initialLastDataFetchAt = initialExternalData.lastDataFetchAt;

            await fetchAndSaveExternalData({
                sourceSlugs: [source.slug],
                catalogStatus: ["published"]
            });

            const updatedExternalData = await db
                .selectFrom("software_external_datas")
                .select("lastDataFetchAt")
                .where("softwareId", "=", archivedSoftwareId)
                .executeTakeFirstOrThrow();

            expect(updatedExternalData.lastDataFetchAt).toEqual(initialLastDataFetchAt);
        },
        { timeout: 30_000 }
    );

    it(
        "updates external data for submitted software with catalogStatus filter",
        async () => {
            const userId = (await dbApi.user.getAll())[0].id;

            const submittedSoftwareId = 9;
            await db
                .insertInto("softwares")
                .values({
                    id: submittedSoftwareId,
                    name: "Submitted Software",
                    isStillInObservation: false,
                    addedByUserId: userId,
                    status: JSON.stringify({
                        name: "submitted",
                        changed: { time: new Date(1514764800000).toISOString(), changedByUserId: userId }
                    }),
                    statusHistory: JSON.stringify([]),
                    addedTime: new Date(1514764800000).toISOString(),
                    updateTime: new Date(1514764800000).toISOString(),
                    customAttributes: JSON.stringify({
                        isPresentInSupportContract: false,
                        isFromFrenchPublicService: false,
                        doRespectRgaa: false
                    })
                })
                .execute();

            await db
                .insertInto("software_external_datas")
                .values({
                    externalId: "Q8888888",
                    sourceSlug: "wikidata",
                    softwareId: submittedSoftwareId,
                    authors: JSON.stringify([]),
                    name: JSON.stringify(""),
                    description: JSON.stringify("")
                })
                .execute();

            const fetchAndSaveExternalData = makeRefreshExternalData({ dbApi });

            const source = await db
                .selectFrom("sources")
                .selectAll()
                .where("kind", "=", "wikidata")
                .executeTakeFirstOrThrow();

            if (!source) throw new Error("Source not found");

            const initialExternalData = await db
                .selectFrom("software_external_datas")
                .select("lastDataFetchAt")
                .where("softwareId", "=", submittedSoftwareId)
                .executeTakeFirstOrThrow();

            const initialLastDataFetchAt = initialExternalData.lastDataFetchAt;

            await fetchAndSaveExternalData({
                sourceSlugs: [source.slug],
                catalogStatus: ["submitted", "published"]
            });

            const updatedExternalData = await db
                .selectFrom("software_external_datas")
                .select("lastDataFetchAt")
                .where("softwareId", "=", submittedSoftwareId)
                .executeTakeFirstOrThrow();

            expect(updatedExternalData.lastDataFetchAt).not.toEqual(initialLastDataFetchAt);
            expect(updatedExternalData.lastDataFetchAt).toBeTruthy();
        },
        { timeout: 30_000 }
    );
});
