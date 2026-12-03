// SPDX-FileCopyrightText: 2021-2026 DINUM <floss@numerique.gouv.fr>
// SPDX-FileCopyrightText: 2024-2026 Université Grenoble Alpes
// SPDX-License-Identifier: MIT

import { Kysely } from "kysely";
import { beforeEach, describe, expect, it, afterEach } from "vitest";
import { expectPromiseToFailWith, expectToEqual, resetDB, testPgUrl, testSource } from "../../../../tools/test.helpers";
import { DbUser, DbApiV2 } from "../../../ports/DbApiV2";
import { DeclarationFormData, SoftwareFormData } from "../../../usecases/readWriteSillData";
import { createKyselyPgDbApi } from "./createPgDbApi";
import { Database } from "./kysely.database";
import { createPgDialect } from "./kysely.dialect";
import { makeCreateSofware } from "../../../usecases/createSoftware";
import { identifersUtils } from "../../../../tools/identifiersTools";
import { SoftwareExternalDataOption } from "../../../ports/GetSoftwareExternalDataOptions";

const externalIdForSource = "external-id-111";

const similarExternalId = "external-id-222";

const similarSoftExternalDataOption: SoftwareExternalDataOption = {
    externalId: similarExternalId,
    sourceSlug: testSource.slug,
    name: "Some similar software",
    description: "Some similar software description",
    isLibreSoftware: true
};

const softwareFormData: SoftwareFormData = {
    externalIdForSource,
    sourceSlug: testSource.slug,
    similarSoftwareExternalDataItems: [similarSoftExternalDataOption],
    description: "Super software",
    keywords: ["bob", "l'éponge"],
    categoryIds: [],
    license: "MIT",
    image: "https://external-software-logo-url.com/logo.png",
    name: "Some software",
    nameOverride: "Some software",
    operatingSystems: {
        ios: true,
        android: true,
        mac: true,
        linux: false,
        windows: true
    },
    runtimePlatforms: ["desktop"],
    customAttributes: {
        isFromFrenchPublicService: false,
        isPresentInSupportContract: true,
        doRespectRgaa: true
    },
    isLibreSoftware: null,
    url: null,
    codeRepositoryUrl: null,
    softwareHelp: null,
    latestVersion: null
};

const softwareExternalData = {
    externalId: externalIdForSource,
    sourceSlug: testSource.slug,
    authors: [
        {
            "@type": "Person" as const,
            name: "Bob",
            identifiers: [identifersUtils.makeWikidataIdentifier({ wikidataId: "QXXXXXX", additionalType: "Person" })],
            url: `https://www.wikidata.org/wiki/bob`
        }
    ],
    name: { en: "Some software" },
    description: { en: "Some software description" },
    isLibreSoftware: true,
    image: "https://external-software-logo-url.com/logo.png",
    url: "https://example.com",
    codeRepositoryUrl: "https://example.com/source",
    softwareHelp: "https://example.com/documentation",
    license: "MIT",
    latestVersion: { version: "1.0.0", releaseDate: null },
    keywords: ["Usefull", "Daily"],
    programmingLanguages: ["C++"],
    applicationCategories: ["Software Cat I", "Software Cat II"],
    referencePublications: undefined,
    identifiers: undefined,
    dateCreated: new Date(1561566581000),
    repoMetadata: undefined,
    providers: []
};

const similarSoftwareExternalData = {
    externalId: similarExternalId,
    sourceSlug: testSource.slug,
    authors: [
        {
            "@type": "Person" as const,
            name: "Bobby",
            identifiers: [identifersUtils.makeWikidataIdentifier({ wikidataId: "QXXXXXX", additionalType: "Person" })],
            url: `https://www.wikidata.org/wiki/similar-bob`
        }
    ],
    name: "Some similar software",
    description: { en: "Some similar software description" },
    isLibreSoftware: true,
    image: "https://similar-software-logo-url.com/similar-logo.png",
    url: "https://example.similar.com",
    codeRepositoryUrl: "https://example.similar.com/source",
    softwareHelp: "https://example.similar.com/documentation",
    license: "MIT",
    latestVersion: { version: "3.0.2", releaseDate: null },
    keywords: ["Infra", "Adminsys"],
    programmingLanguages: ["Python3"],
    applicationCategories: ["Software Cat I", "Software Cat II"],
    referencePublications: undefined,
    identifiers: undefined,
    dateCreated: new Date(1561566581000),
    repoMetadata: undefined,
    providers: []
};

const insertedUser = {
    email: "test@test.com",
    organization: "test-organization",
    isPublic: true,
    about: "test about",
    sub: null,
    role: "user" as const
};

const db = new Kysely<Database>({ dialect: createPgDialect(testPgUrl) });

// describe("getCompiledDataPrivate", () => {
//     it("gets private compiled data", async () => {
//         const fs = await import("node:fs");
//         const { compiledDataPrivateToPublic } = await import("../../../ports/CompileData");

//         const dbApi = createKyselyPgDbApi(db);

//         const compiledDataPrivate = await dbApi.getCompiledDataPrivate();
//         console.log("compiledDataPrivate.length : ", compiledDataPrivate.length);
//         // write softwares to file
//         const publicCompiledData = compiledDataPrivateToPublic(compiledDataPrivate);
//         publicCompiledData.sort((a, b) => (a.id >= b.id ? 1 : -1));
//         const data = JSON.stringify(publicCompiledData, null, 2);
//         fs.writeFileSync("./my-ordered-from-db.json", data);

//         console.log("publicCompiledData", JSON.stringify(publicCompiledData, null, 2));

//         expect(compiledDataPrivate.length > 0).toBe(true);
//         const { users, referents, instances, ...firstSoftware } = compiledDataPrivate.find(s => s.id === 618)!;
//         console.log(firstSoftware);
//         //
//         console.log(`Users n = ${users?.length} : `, users);
//         console.log(`Referents n = ${referents?.length} : `, referents);
//         console.log(`Instances n = ${instances?.length} : `, instances);

//         console.log("Compiled data private length : ", compiledDataPrivate.length);
//         expect(compiledDataPrivate.length).toBeGreaterThan(1000);
//     }, { timeout: 10_000 });
// });

describe("pgDbApi", () => {
    let dbApi: DbApiV2;

    beforeEach(async () => {
        dbApi = createKyselyPgDbApi(db);
        await resetDB(db);
    });

    afterEach(() => {
        console.log("------  END OF TEST ------");
    });

    describe("software", () => {
        it("gets softwares with getAll, and with getAllSillSoftwareExternalIds", async () => {
            console.log("------ software scenario ------");
            const { softwareId, userId } = await insertSoftwareExternalDataAndSoftwareAndUser();

            await dbApi.softwareUser.add({
                userId,
                softwareId,
                useCaseDescription: "des trucs de user",
                os: "windows",
                version: "1.0.0",
                serviceUrl: "https://example.com"
            });

            const softwares = await dbApi.software.getFullList();

            const actualSoftware = await dbApi.software.getDetails(softwares[0].id);

            expectToEqual(actualSoftware, {
                addedTime: expect.any(String),
                updateTime: expect.any(String),
                // Source categories stay in dataBySource: the software belongs to no catalog category.
                categoryIds: [],
                applicationCategories: [],
                authors: softwareExternalData.authors.map(dev => ({
                    "@type": "Person" as const,
                    name: dev.name,
                    "identifiers": [
                        {
                            "@type": "PropertyValue" as const,
                            "value": "QXXXXXX",
                            additionalType: "Person",
                            name: "ID on Wikidata",
                            subjectOf: {
                                "@type": "WebSite" as const,
                                "additionalType": "wikidata",
                                "name": "Wikidata",
                                "url": expect.any(String)
                            },
                            url: "https://www.wikidata.org/wiki/QXXXXXX"
                        }
                    ],
                    url: dev.url
                })),
                codeRepositoryUrl: softwareExternalData.codeRepositoryUrl,
                softwareHelp: softwareExternalData.softwareHelp,
                sourceSlug: testSource.slug,
                externalId: externalIdForSource,
                keywords: [...softwareFormData.keywords, ...softwareExternalData.keywords],
                latestVersion: {
                    "releaseDate": "2019-06-26",
                    "version": "1.0.0"
                },
                license: "MIT",
                image: softwareFormData.image ?? undefined,
                url: softwareExternalData.url,
                customAttributes: {
                    doRespectRgaa: true,
                    isFromFrenchPublicService: false,
                    isPresentInSupportContract: true
                },
                programmingLanguages: ["C++"],
                repoMetadata: undefined,
                referencePublications: [],
                identifiers: undefined,
                isLibreSoftware: softwareExternalData.isLibreSoftware,
                status: { name: "published", changed: { time: expect.any(String), changedByUserId: userId } },
                statusHistory: [],
                providers: [],
                similarSoftwares: [
                    {
                        sourceSlug: testSource.slug,
                        externalId: similarSoftwareExternalData.externalId,
                        name: similarSoftwareExternalData.name,
                        description: similarSoftwareExternalData.description,
                        isLibreSoftware: similarSoftwareExternalData.isLibreSoftware,
                        isInCatalogi: false,
                        softwareId: undefined
                    }
                ],
                description: { fr: softwareFormData.description ?? "" },
                id: expect.any(Number),
                name: softwareFormData.name,
                operatingSystems: {
                    android: true,
                    ios: true,
                    linux: false,
                    mac: true,
                    windows: true
                },
                runtimePlatforms: ["desktop"],
                userAndReferentCountByOrganization: {
                    [insertedUser.organization]: {
                        userCount: 1,
                        referentCount: 0
                    }
                },
                dataBySource: expect.any(Array)
            });

            console.log("getting all sill software external ids");
            const softwareExternalIds = await dbApi.software.getAllSillSoftwareExternalIds("wikidata");
            expect(softwareExternalIds).toHaveLength(2);
            expect(softwareExternalIds).include(externalIdForSource);
            expect(softwareExternalIds).include(similarExternalId);
        });

        it("UserInput is sparse: scalar fields without an explicit override are NULL and yield to external sources via merge", async () => {
            // Pre-seed an external source row so the create() flow finds it and binds it.
            await db
                .insertInto("software_external_datas")
                .values({
                    externalId: externalIdForSource,
                    sourceSlug: testSource.slug,
                    softwareId: null,
                    authors: JSON.stringify([]),
                    name: JSON.stringify({ en: "External Name" }),
                    description: JSON.stringify({ en: "External description" }),
                    license: "GPL-3.0",
                    image: "https://external.example.com/logo.png",
                    url: "https://external.example.com",
                    codeRepositoryUrl: "https://external.example.com/src",
                    softwareHelp: null,
                    isLibreSoftware: true,
                    keywords: JSON.stringify(["external-kw"]),
                    programmingLanguages: null,
                    applicationCategories: null,
                    operatingSystems: null,
                    runtimePlatforms: null,
                    latestVersion: null,
                    referencePublications: null,
                    identifiers: null,
                    repoMetadata: null,
                    providers: null,
                    dateCreated: null,
                    lastDataFetchAt: new Date()
                })
                .execute();

            const userId = await dbApi.user.add({ ...insertedUser, email: "sparse@example.com" });

            // Submit a form where the user explicitly overrides ONLY description.
            await makeCreateSofware({ dbApi, withUserInput: true })({
                formData: {
                    ...softwareFormData,
                    name: "Sparse Software",
                    nameOverride: null,
                    description: "User-provided description",
                    license: null,
                    image: null
                },
                userId
            });

            const softwares = await dbApi.software.getFullList();
            const sparseSoftware = softwares.find(s => s.name === "Sparse Software");
            expect(sparseSoftware).toBeDefined();

            const userInputRow = await db
                .selectFrom("software_external_datas")
                .selectAll()
                .where("softwareId", "=", sparseSoftware!.id)
                .where("sourceSlug", "=", "UserInput")
                .executeTakeFirstOrThrow();

            // description was explicitly overridden — it sits in UserInput row.
            expect(userInputRow.description).toEqual({ fr: "User-provided description" });
            // license, image, url were not overridden — UserInput stores NULL so external source drives display.
            expect(userInputRow.license).toBeNull();
            expect(userInputRow.image).toBeNull();
            expect(userInputRow.url).toBeNull();
            // nameOverride was not explicitly provided — UserInput stores NULL so external source can drive provenance.
            expect(userInputRow.name).toBeNull();

            const details = await dbApi.software.getDetails(sparseSoftware!.id);
            expect(details).toBeDefined();
            // User override wins for description.
            expect(details!.description).toEqual({ fr: "User-provided description" });
            // External source drives the rest.
            expect(details!.license).toBe("GPL-3.0");
            expect(details!.image).toBe("https://external.example.com/logo.png");
            expect(details!.url).toBe("https://external.example.com");
            expect(details!.codeRepositoryUrl).toBe("https://external.example.com/src");
            // softwares.name (denormalized) stays as the form's name regardless of override.
            expect(details!.name).toBe("Sparse Software");
        });
    });

    describe("instance", () => {
        it("creates an instance, than gets it with getAll", async () => {
            console.log("------ instance scenario ------");
            const { userId } = await insertSoftwareExternalDataAndSoftwareAndUser();
            const softwares = await dbApi.software.getFullList();
            const softwareId = softwares[0].id;
            console.log("saving instance");
            await dbApi.instance.create({
                userId,
                formData: {
                    mainSoftwareSillId: softwareId,
                    organization: "test-orga",
                    targetAudience: "test-audience",
                    instanceUrl: "https://example.com",
                    isPublic: true
                }
            });

            console.log("getting instance");
            const instances = await dbApi.instance.getAll();

            expectToEqual(instances[0], {
                id: expect.any(Number),
                mainSoftwareSillId: softwareId,
                organization: "test-orga",
                targetAudience: "test-audience",
                instanceUrl: "https://example.com",
                isPublic: true
            });
        });
    });

    describe("users", () => {
        it("adds a user, get it by email, updates it, getAll", async () => {
            console.log("------ user scenario------");
            console.log("inserting user");
            const userId = await dbApi.user.add(insertedUser);

            const makeSoftware = makeCreateSofware({ dbApi, withUserInput: true });
            const softwareId = await makeSoftware({
                formData: softwareFormData,
                userId
            });

            await db
                .insertInto("software_users")
                .values({
                    userId,
                    softwareId,
                    os: "mac",
                    useCaseDescription: "des trucs de user",
                    version: "1",
                    serviceUrl: "https://example.com"
                })
                .execute();

            await db
                .insertInto("software_referents")
                .values({ userId, softwareId, useCaseDescription: "des trucs de référent", isExpert: true })
                .execute();

            console.log("getting user by email");
            const user = await dbApi.user.getByEmail(insertedUser.email);
            const expectedDeclarations: (DeclarationFormData & { softwareName: string })[] = [
                {
                    declarationType: "user",
                    softwareName: softwareFormData.name,
                    os: "mac",
                    version: "1",
                    serviceUrl: "https://example.com",
                    usecaseDescription: "des trucs de user"
                },
                {
                    declarationType: "referent",
                    softwareName: softwareFormData.name,
                    isTechnicalExpert: true,
                    usecaseDescription: "des trucs de référent",
                    serviceUrl: undefined
                }
            ];

            expectToEqual(user, {
                id: expect.any(Number),
                email: insertedUser.email,
                organization: insertedUser.organization,
                about: insertedUser.about,
                isPublic: insertedUser.isPublic,
                declarations: expectedDeclarations,
                sub: null,
                role: "user"
            });

            const updatedUser: DbUser = {
                id: user!.id,
                organization: "updated-test-organization",
                about: "updated about",
                email: "updated@test.com",
                isPublic: !insertedUser.isPublic,
                sub: null,
                role: "user"
            };

            console.log("updating user");
            await dbApi.user.update(updatedUser);

            console.log("getting all users");
            const allUsers = await dbApi.user.getAll();
            expectToEqual(allUsers, [{ ...updatedUser, declarations: expectedDeclarations }]);

            await db.deleteFrom("softwares").where("addedByUserId", "=", updatedUser.id).execute();

            console.log("removing user");
            await dbApi.user.remove(updatedUser.id);

            console.log("getting all users after delete");
            const allUsersAfterDelete = await dbApi.user.getAll();
            expectToEqual(allUsersAfterDelete, []);
        });
    });

    describe("users and referents", () => {
        let softwareId: number;
        let userId: number;
        beforeEach(async () => {
            console.log("before -- setting up test with software and user");
            await insertSoftwareExternalDataAndSoftwareAndUser();

            const softwares = await dbApi.software.getFullList();

            softwareId = softwares[0].id;
            userId = (await dbApi.user.getAll())[0].id;
        });

        it("cannot add a user or referent if the software or user is missing in db", async () => {
            console.log("------ wrong path for user or referent ------");
            await expectPromiseToFailWith(
                dbApi.softwareReferent.add({
                    userId,
                    softwareId: 404,
                    isExpert: true,
                    serviceUrl: "https://example.com",
                    useCaseDescription: "my use case description"
                }),
                'insert or update on table "software_referents" violates foreign key constraint "software_referents_softwareId_fkey"'
            );

            await expectPromiseToFailWith(
                dbApi.softwareUser.add({
                    userId: 404,
                    softwareId,
                    serviceUrl: "https://example.com",
                    useCaseDescription: "my use case description",
                    os: "windows",
                    version: "1.0.0"
                }),
                'insert or update on table "software_users" violates foreign key constraint'
            );
        });

        it("adds the user or referent correctly, than removes them", async () => {
            console.log("------ user or referent scenario ------");
            const user = {
                userId,
                softwareId,
                serviceUrl: "https://example.com",
                useCaseDescription: "my use case description",
                os: "windows" as const,
                version: "1.0.0"
            };
            await dbApi.softwareUser.add(user);

            const referent = {
                userId,
                softwareId,
                serviceUrl: "https://example.com",
                useCaseDescription: "my use case description",
                isExpert: true
            };
            await dbApi.softwareReferent.add(referent);

            const users = await db.selectFrom("software_users").selectAll().execute();
            const referents = await db.selectFrom("software_referents").selectAll().execute();

            expectToEqual(referents, [referent]);
            expectToEqual(users, [user]);

            await dbApi.softwareUser.remove({ softwareId, userId });
            const usersAfterDelete = await db.selectFrom("software_users").selectAll().execute();
            expectToEqual(usersAfterDelete, []);

            await dbApi.softwareReferent.remove({ softwareId, userId });
            const referentsAfterDelete = await db.selectFrom("software_referents").selectAll().execute();
            expectToEqual(referentsAfterDelete, []);
        });
    });

    const insertSoftwareExternalDataAndSoftwareAndUser = async () => {
        await db
            .insertInto("software_external_datas")
            .values(
                [softwareExternalData, similarSoftwareExternalData].map(softExtData => ({
                    externalId: softExtData.externalId,
                    sourceSlug: testSource.slug,
                    softwareId: null,
                    authors: JSON.stringify(softExtData.authors),
                    name: JSON.stringify(softExtData.name),
                    description: JSON.stringify(softExtData.description),
                    isLibreSoftware: softExtData.isLibreSoftware ?? null,
                    image: softExtData.image ?? null,
                    url: softExtData.url ?? null,
                    codeRepositoryUrl: softExtData.codeRepositoryUrl ?? null,
                    softwareHelp: softExtData.softwareHelp ?? null,
                    license: softExtData.license ?? null,
                    latestVersion: softExtData.latestVersion ? JSON.stringify(softExtData.latestVersion) : null,
                    keywords: JSON.stringify(softExtData.keywords),
                    applicationCategories: JSON.stringify(softExtData.applicationCategories),
                    programmingLanguages: JSON.stringify(softExtData.programmingLanguages),
                    identifiers: JSON.stringify(softExtData.identifiers),
                    repoMetadata: JSON.stringify(softExtData.repoMetadata),
                    referencePublications: JSON.stringify(softExtData.referencePublications),
                    dateCreated: softExtData.dateCreated ?? null,
                    providers: JSON.stringify(softExtData.providers)
                }))
            )
            .execute();

        const userId = await dbApi.user.add(insertedUser);

        const createSoftware = makeCreateSofware({ dbApi, withUserInput: true });
        const softwareId = await createSoftware({
            formData: softwareFormData,
            userId
        });

        return {
            softwareId,
            userId
        };
    };
});
