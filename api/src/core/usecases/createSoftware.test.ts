// SPDX-FileCopyrightText: 2021-2026 DINUM <floss@numerique.gouv.fr>
// SPDX-FileCopyrightText: 2024-2026 Université Grenoble Alpes
// SPDX-License-Identifier: MIT

import { beforeEach, describe, expect, it } from "vitest";
import { SoftwareFormData } from "./readWriteCatalogiData";
import { DbApiV2 } from "../ports/DbApiV2";
import { Kysely } from "kysely";
import { Database } from "../adapters/dbApi/kysely/kysely.database";
import { createPgDialect } from "../adapters/dbApi/kysely/kysely.dialect";
import { expectToEqual, expectToMatchObject, resetDB, testPgUrl, testSource } from "../../tools/test.helpers";
import { createKyselyPgDbApi } from "../adapters/dbApi/kysely/createPgDbApi";
import { CreateSoftware, makeCreateSofware } from "./createSoftware";
import { SoftwareExternalDataOption } from "../ports/GetSoftwareExternalDataOptions";
import type { ResolveRepository, ResolvedRepository } from "../ports/ResolveRepository";
import type { DiscoverSourcesByRepository } from "./discoverSourcesByRepository";
import { makeRepositoryCheckCache } from "./repositoryCheckCache";

const viteOption: SoftwareExternalDataOption = {
    externalId: "Q111590996" /* viteJS */,
    sourceSlug: testSource.slug,
    name: "Vite JS",
    description: "Vite JS is a build tool for modern web development.",
    isLibreSoftware: true
};

const craSoftwareFormData = {
    operatingSystems: {},
    runtimePlatforms: [],
    externalIdForSource: "Q118629387",
    sourceSlug: testSource.slug,
    name: "Create react app",
    nameOverride: "Create react app",
    description: "To create React apps.",
    license: "MIT",
    similarSoftwareExternalDataItems: [viteOption],
    image: "https://example.com/logo.png",
    keywords: ["Productivity", "Task", "Management"],
    customAttributes: {
        doRespectRgaa: true,
        isPresentInSupportContract: true,
        isFromFrenchPublicService: true
    },
    isLibreSoftware: null,
    url: null,
    codeRepositoryUrl: null,
    softwareHelp: null,
    latestVersion: null
} satisfies SoftwareFormData;

describe("Create software - Trying all the cases", () => {
    let dbApi: DbApiV2;
    let db: Kysely<Database>;
    let craSoftwareId: number;
    let userId: number;
    let createSoftware: CreateSoftware;
    let importSoftware: CreateSoftware;

    beforeEach(async () => {
        db = new Kysely<Database>({ dialect: createPgDialect(testPgUrl) });
        await resetDB(db);

        dbApi = createKyselyPgDbApi(db);

        userId = await dbApi.user.add({
            email: "myuser@example.com",
            organization: "myorg",
            about: "my about",
            isPublic: false,
            sub: null,
            role: "user"
        });

        createSoftware = makeCreateSofware({ dbApi, withUserInput: true });
        importSoftware = makeCreateSofware({ dbApi, withUserInput: false });
    });

    it("should insert into three tables", async () => {
        craSoftwareId = await createSoftware({
            formData: craSoftwareFormData,
            userId
        });

        const softwareListFromApi = await dbApi.software.getFullList();

        expectToEqual(softwareListFromApi.length, 1);

        const softwareListFromApiItem = await dbApi.software.getDetails(softwareListFromApi[0].id);
        expectToMatchObject(softwareListFromApiItem, {
            name: "Create react app",
            similarSoftwares: [
                {
                    externalId: viteOption.externalId,
                    sourceSlug: viteOption.sourceSlug,
                    name: viteOption.name,
                    description: viteOption.description,
                    isLibreSoftware: viteOption.isLibreSoftware,
                    isInCatalogi: false,
                    softwareId: undefined
                }
            ]
        });

        const softwareListFromDb = await db.selectFrom("softwares").selectAll().execute();

        expectToEqual(softwareListFromDb.length, 1);
        expectToMatchObject(softwareListFromDb[0], {
            "addedByUserId": userId,
            "status": { name: "published", changed: { time: expect.any(String), changedByUserId: userId } },
            "statusHistory": [],
            "isStillInObservation": false,
            "name": "Create react app",
            "addedTime": expect.any(String),
            "customAttributes": {
                "isFromFrenchPublicService": true,
                "isPresentInSupportContract": true,
                "doRespectRgaa": true
            }
        });

        const softwareExternalDatas = await db
            .selectFrom("software_external_datas")
            .selectAll()
            .orderBy("softwareId", "asc")
            .orderBy("sourceSlug", "asc")
            .execute();

        // Expect: UserInput row (for form content) + wikidata placeholder + vite similar
        expect(softwareExternalDatas.length).toBe(3);
        expect(softwareExternalDatas.map(r => r.sourceSlug).sort()).toEqual(
            ["UserInput", "wikidata", "wikidata"].sort()
        );

        const similarId = await dbApi.software.getSimilarSoftwareExternalDataPks({ softwareId: craSoftwareId });
        expectToMatchObject(similarId, [
            { sourceSlug: testSource.slug, externalId: "Q111590996", softwareId: undefined }
        ]);

        console.log(craSoftwareId);
    });

    it("Rejects a user-input creation when the software already exists (name match)", async () => {
        craSoftwareId = await createSoftware({
            formData: craSoftwareFormData,
            userId
        });

        await expect(
            createSoftware({
                formData: craSoftwareFormData,
                userId
            })
        ).rejects.toThrow("Software already exists with name : Create react app");

        const softwareList = await db.selectFrom("softwares").selectAll().execute();
        expectToEqual(softwareList.length, 1);
    });

    it("Rejects a user-input creation when the external id is already linked to a software (different name)", async () => {
        craSoftwareId = await createSoftware({
            formData: craSoftwareFormData,
            userId
        });

        await expect(
            createSoftware({
                formData: {
                    ...craSoftwareFormData,
                    name: "Create react app 2"
                },
                userId
            })
        ).rejects.toThrow(`Software already exists with external id Q118629387 from source ${testSource.slug}`);

        const softwareList = await db.selectFrom("softwares").selectAll().execute();
        expectToEqual(softwareList.length, 1);
    });

    it("Import two software with the same name, should not duplicate the software", async () => {
        craSoftwareId = await createSoftware({
            formData: craSoftwareFormData,
            userId
        });

        craSoftwareId = await importSoftware({
            formData: craSoftwareFormData,
            userId
        });

        const softwareList = await db.selectFrom("softwares").selectAll().execute();
        expectToEqual(softwareList.length, 1);
    });

    it("Import a software with the same name but different external Id from the same source category, should keep the existing externalData only", async () => {
        craSoftwareId = await createSoftware({
            formData: craSoftwareFormData,
            userId
        });

        craSoftwareId = await importSoftware({
            formData: {
                ...craSoftwareFormData,
                externalIdForSource: "Q118629388"
            },
            userId
        });

        const softwareList = await db.selectFrom("softwares").selectAll().execute();
        expectToEqual(softwareList.length, 1);

        const externdalDataList = await db.selectFrom("software_external_datas").selectAll().execute();
        expectToEqual(externdalDataList.length, 3);

        const externalIdForSoft = await dbApi.softwareExternalData.getBySoftwareId({ softwareId: craSoftwareId });
        expectToEqual(externalIdForSoft?.length, 2);
        expectToEqual(
            externalIdForSoft?.some(externalData => externalData.externalId === "Q118629388"),
            false
        );
    });

    it("Insert a software when externalData is already saved with no related software, should not create another externalData and linked the existing one to the new software", async () => {
        await dbApi.softwareExternalData.saveMany([
            {
                sourceSlug: testSource.slug,
                externalId: "Q118629387"
            }
        ]);

        const externdalDataListBefore = await db.selectFrom("software_external_datas").selectAll().execute();
        expectToEqual(externdalDataListBefore.length, 1);

        craSoftwareId = await createSoftware({
            formData: craSoftwareFormData,
            userId
        });

        const softwareList = await db.selectFrom("softwares").selectAll().execute();
        expectToEqual(softwareList.length, 1);

        const externdalDataList = await db.selectFrom("software_external_datas").selectAll().execute();
        expectToEqual(externdalDataList.length, 3);

        const externalDataUpdated = await dbApi.softwareExternalData.getBySoftwareId({ softwareId: craSoftwareId });
        expectToEqual(externalDataUpdated?.length, 2);
        expect(externalDataUpdated?.map(r => r.externalId)).toContain("Q118629387");
    });

    it("Import a software when externalData is already saved with related software, should not create another software neither new externalData", async () => {
        craSoftwareId = await createSoftware({
            formData: craSoftwareFormData,
            userId
        });

        const externdalDataListBefore = await db.selectFrom("software_external_datas").selectAll().execute();
        expectToEqual(externdalDataListBefore.length, 3);

        const alteredNameForm = {
            ...craSoftwareFormData,
            name: "Create react app 2"
        };

        craSoftwareId = await importSoftware({
            formData: alteredNameForm,
            userId
        });

        const softwareList = await db.selectFrom("softwares").selectAll().execute();
        expectToEqual(softwareList.length, 1);

        const externdalDataList = await db.selectFrom("software_external_datas").selectAll().execute();
        expectToEqual(externdalDataList.length, 3);

        const externalDataUpdated = await dbApi.softwareExternalData.getBySoftwareId({ softwareId: craSoftwareId });
        expectToEqual(externalDataUpdated?.length, 2);
        expect(externalDataUpdated?.map(r => r.externalId)).toContain("Q118629387");
    });

    it("Insert a software when similarExternalData is already saved, should linked the existing externalData to the new software row", async () => {
        await dbApi.softwareExternalData.saveMany([
            {
                sourceSlug: testSource.slug,
                externalId: "Q111590996"
            }
        ]);

        const externdalDataListBefore = await db.selectFrom("software_external_datas").selectAll().execute();
        expectToEqual(externdalDataListBefore.length, 1);

        craSoftwareId = await createSoftware({
            formData: craSoftwareFormData,
            userId
        });

        const softwareList = await db.selectFrom("softwares").selectAll().execute();
        expectToEqual(softwareList.length, 1);

        const externdalDataList = await db.selectFrom("software_external_datas").selectAll().execute();
        expectToEqual(externdalDataList.length, 3);

        const externalDataUpdated = await dbApi.softwareExternalData.getBySoftwareId({ softwareId: craSoftwareId });
        expectToEqual(externalDataUpdated?.length, 2);
        expect(externalDataUpdated?.map(r => r.externalId)).toContain("Q118629387");
    });

    it("Insert a software with multiples similarExternalData with one already existing, should create one and update the other one", async () => {
        await dbApi.softwareExternalData.saveMany([
            {
                sourceSlug: testSource.slug,
                externalId: "Q111590996"
            }
        ]);

        const externdalDataListBefore = await db.selectFrom("software_external_datas").selectAll().execute();
        expectToEqual(externdalDataListBefore.length, 1);

        craSoftwareId = await createSoftware({
            formData: {
                ...craSoftwareFormData,
                similarSoftwareExternalDataItems: [
                    {
                        externalId: "Q111590996",
                        sourceSlug: testSource.slug,
                        name: "Vite JS",
                        description: "Vite JS is a build tool for modern web development.",
                        isLibreSoftware: true
                    },
                    {
                        externalId: "Q111590997",
                        sourceSlug: testSource.slug,
                        name: "Vite JS 2",
                        description: "Vite JS 2 is a build tool for modern web development.",
                        isLibreSoftware: true
                    }
                ]
            },
            userId
        });

        const softwareList = await db.selectFrom("softwares").selectAll().execute();
        expectToEqual(softwareList.length, 1);

        const externalDataList = await db.selectFrom("software_external_datas").selectAll().execute();
        expectToEqual(externalDataList.length, 4);

        const similarExternalData = await dbApi.software.getSimilarSoftwareExternalDataPks({
            softwareId: craSoftwareId
        });
        expectToEqual(similarExternalData?.length, 2);

        craSoftwareId = await importSoftware({
            formData: {
                ...craSoftwareFormData,
                similarSoftwareExternalDataItems: [
                    {
                        externalId: "Q111590996",
                        sourceSlug: testSource.slug,
                        name: "Vite JS",
                        description: "Vite JS is a build tool for modern web development.",
                        isLibreSoftware: true
                    },
                    {
                        externalId: "Q111590998",
                        sourceSlug: testSource.slug,
                        name: "Vite JS 3",
                        description: "Vite JS 3 is a build tool for modern web development.",
                        isLibreSoftware: true
                    }
                ]
            },
            userId
        });

        const externalDataListUpdated = await db.selectFrom("software_external_datas").selectAll().execute();
        expectToEqual(externalDataListUpdated.length, 5);

        const similarExternalDataUpdated = await dbApi.software.getSimilarSoftwareExternalDataPks({
            softwareId: craSoftwareId
        });
        expectToEqual(similarExternalDataUpdated?.length, 2);
    });

    // TODO Another case : register

    describe("with a code repository url", () => {
        const repoFormData: SoftwareFormData = {
            ...craSoftwareFormData,
            externalIdForSource: undefined,
            similarSoftwareExternalDataItems: [],
            codeRepositoryUrl: "https://github.com/facebook/create-react-app"
        };

        const craRepository: ResolvedRepository = {
            forgeKind: "GitHub",
            url: "https://github.com/facebook/create-react-app",
            externalId: "facebook/create-react-app",
            name: "create-react-app",
            description: undefined,
            license: "MIT",
            image: undefined,
            keywords: []
        };

        const resolveRepository: ResolveRepository = async () => ({ status: "found", repository: craRepository });

        it("binds the repository to the software through its forge source", async () => {
            const createWithRepo = makeCreateSofware({ dbApi, withUserInput: true, resolveRepository });

            const softwareId = await createWithRepo({ formData: repoFormData, userId });

            const forgeData = await db
                .selectFrom("software_external_datas")
                .select(["sourceSlug", "externalId", "softwareId", "sourceCategory"])
                .where("sourceSlug", "=", "github-com")
                .execute();

            expectToEqual(forgeData, [
                {
                    sourceSlug: "github-com",
                    externalId: "facebook/create-react-app",
                    softwareId,
                    sourceCategory: "repository"
                }
            ]);
        });

        it("rejects a software whose repository is already referenced", async () => {
            const createWithRepo = makeCreateSofware({ dbApi, withUserInput: true, resolveRepository });

            await createWithRepo({ formData: repoFormData, userId });

            await expect(createWithRepo({ formData: { ...repoFormData, name: "CRA" }, userId })).rejects.toThrow(
                "Software already exists with repository https://github.com/facebook/create-react-app"
            );

            const softwareList = await db.selectFrom("softwares").selectAll().execute();
            expectToEqual(softwareList.length, 1);
        });

        it("still creates the software when the forge can't be reached", async () => {
            const createWithRepo = makeCreateSofware({
                dbApi,
                withUserInput: true,
                resolveRepository: async () => {
                    throw new Error("network down");
                }
            });

            const softwareId = await createWithRepo({ formData: repoFormData, userId });

            const externalData = await db
                .selectFrom("software_external_datas")
                .select(["sourceSlug", "codeRepositoryUrl"])
                .where("softwareId", "=", softwareId)
                .execute();

            expectToEqual(externalData, [
                { sourceSlug: "UserInput", codeRepositoryUrl: "https://github.com/facebook/create-react-app" }
            ]);
        });

        it("binds the entries of other sources citing the repository", async () => {
            const discoverSourcesByRepository: DiscoverSourcesByRepository = async ({ repoUrls }) => {
                expectToEqual(repoUrls, ["https://github.com/facebook/create-react-app"]);
                return [
                    {
                        sourceSlug: testSource.slug,
                        sourceKind: testSource.kind,
                        externalId: "Q118629387",
                        name: "Create React App",
                        url: "https://www.wikidata.org/wiki/Q118629387",
                        existingSoftwareId: undefined
                    }
                ];
            };
            const createWithRepo = makeCreateSofware({
                dbApi,
                withUserInput: true,
                resolveRepository,
                discoverSourcesByRepository
            });

            const softwareId = await createWithRepo({ formData: repoFormData, userId });

            const externalData = await db
                .selectFrom("software_external_datas")
                .select(["sourceSlug", "externalId"])
                .where("softwareId", "=", softwareId)
                .where("sourceSlug", "=", testSource.slug)
                .execute();

            expectToEqual(externalData, [{ sourceSlug: testSource.slug, externalId: "Q118629387" }]);
        });

        it("rejects a software whose repository is cited by an entry already bound", async () => {
            const createWithRepo = makeCreateSofware({
                dbApi,
                withUserInput: true,
                resolveRepository: async () => ({ status: "unsupported", url: undefined }),
                discoverSourcesByRepository: async () => [
                    {
                        sourceSlug: testSource.slug,
                        sourceKind: testSource.kind,
                        externalId: "Q118629387",
                        name: "Create React App",
                        url: "https://www.wikidata.org/wiki/Q118629387",
                        existingSoftwareId: 4242
                    }
                ]
            });

            await expect(createWithRepo({ formData: repoFormData, userId })).rejects.toThrow(
                "Software already exists with repository https://github.com/facebook/create-react-app"
            );
        });

        it("binds what the form showed, even when the forge and the sources stop answering", async () => {
            const repositoryCheckCache = makeRepositoryCheckCache();
            repositoryCheckCache.set([craRepository.url], {
                repository: craRepository,
                discoveredSources: [
                    {
                        sourceSlug: testSource.slug,
                        sourceKind: testSource.kind,
                        externalId: "Q118629387",
                        name: "Create React App",
                        url: "https://www.wikidata.org/wiki/Q118629387",
                        existingSoftwareId: undefined
                    }
                ]
            });
            const createWithRepo = makeCreateSofware({
                dbApi,
                withUserInput: true,
                resolveRepository: async () => {
                    throw new Error("network down");
                },
                discoverSourcesByRepository: async () => [],
                repositoryCheckCache
            });

            const softwareId = await createWithRepo({
                formData: { ...repoFormData, codeRepositoryUrl: "https://github.com/Facebook/Create-React-App/" },
                userId
            });

            const externalData = await db
                .selectFrom("software_external_datas")
                .select(["sourceSlug", "externalId"])
                .where("softwareId", "=", softwareId)
                .where("sourceSlug", "!=", "UserInput")
                .orderBy("sourceSlug")
                .execute();

            expectToEqual(externalData, [
                { sourceSlug: "github-com", externalId: "facebook/create-react-app" },
                { sourceSlug: testSource.slug, externalId: "Q118629387" }
            ]);
        });

        it("binds inactive sources too, to fetch them once activated", async () => {
            await db
                .insertInto("sources")
                .values([
                    { slug: "github-com", kind: "GitHub", category: "repository", url: "https://github.com/" },
                    { slug: "hal", kind: "HAL", category: "HAL", url: "https://hal.science" }
                ])
                .execute();
            const repositoryCheckCache = makeRepositoryCheckCache();
            repositoryCheckCache.set([craRepository.url], {
                repository: craRepository,
                discoveredSources: [
                    {
                        sourceSlug: "hal",
                        sourceKind: "HAL",
                        externalId: "hal-1",
                        name: "Create React App",
                        url: "https://hal.science/hal-1",
                        existingSoftwareId: undefined
                    }
                ]
            });
            await db
                .updateTable("sources")
                .set({ isActive: false })
                .where("slug", "in", ["github-com", "hal"])
                .execute();
            const createWithRepo = makeCreateSofware({
                dbApi,
                withUserInput: true,
                resolveRepository,
                repositoryCheckCache
            });

            const softwareId = await createWithRepo({ formData: repoFormData, userId });

            const externalData = await db
                .selectFrom("software_external_datas")
                .select(["sourceSlug", "lastDataFetchAt"])
                .where("softwareId", "=", softwareId)
                .where("sourceSlug", "!=", "UserInput")
                .orderBy("sourceSlug")
                .execute();
            expectToEqual(externalData, [
                { sourceSlug: "github-com", lastDataFetchAt: null },
                { sourceSlug: "hal", lastDataFetchAt: null }
            ]);
        });

        it("rejects a software whose repository url is already given by a software, whatever the spelling", async () => {
            const createWithRepo = makeCreateSofware({
                dbApi,
                withUserInput: true,
                resolveRepository: async () => ({ status: "unsupported", url: undefined })
            });

            await createWithRepo({
                formData: { ...repoFormData, codeRepositoryUrl: "https://codeberg.org/Org/Tool" },
                userId
            });

            await expect(
                createWithRepo({
                    formData: { ...repoFormData, name: "Tool", codeRepositoryUrl: "http://codeberg.org/org/tool.git" },
                    userId
                })
            ).rejects.toThrow("Software already exists with repository http://codeberg.org/org/tool.git");
        });
    });
});
