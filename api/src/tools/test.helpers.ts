// SPDX-FileCopyrightText: 2021-2025 DINUM <floss@numerique.gouv.fr>
// SPDX-FileCopyrightText: 2024-2025 Université Grenoble Alpes
// SPDX-License-Identifier: MIT

import { expect, vi } from "vitest";
import { DeclarationFormData, InstanceFormData, SoftwareFormData, Source } from "../core/usecases/readWriteSillData";
import { Kysely } from "kysely";
import { Database } from "../core/adapters/dbApi/kysely/kysely.database";
import { ExternalDataOriginKind, SoftwareExternalDataOption } from "../lib/ApiTypes";
import { testUiConfig } from "./fixtures/testUiConfig";

// Tests run against a dedicated database by default, so they never flush the dev one.
export const testPgUrl =
    process.env.TEST_DATABASE_URL ?? "postgresql://catalogi:pg_password@localhost:5432/catalogi_test";

// Octokit sends its requests through the global fetch: GitHub API paths are answered with the
// given recorded responses (404 when missing), other hosts still reach the network.
// Returns the GitHub requests received, with their JSON body.
export const stubGitHubApi = (responseByPath: Record<string, unknown>) => {
    const networkFetch = globalThis.fetch;
    const receivedRequests: Array<{ path: string; body: unknown }> = [];

    vi.stubGlobal("fetch", async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = new URL(input instanceof Request ? input.url : input);
        if (url.origin !== "https://api.github.com") return networkFetch(input, init);

        receivedRequests.push({
            path: url.pathname,
            body: typeof init?.body === "string" ? JSON.parse(init.body) : undefined
        });

        return url.pathname in responseByPath
            ? Response.json(responseByPath[url.pathname])
            : Response.json({ message: "Not Found" }, { status: 404 });
    });

    return receivedRequests;
};

export const expectPromiseToFailWith = (promise: Promise<any>, errorMessage: string) => {
    return expect(promise).rejects.toThrow(errorMessage);
};

export const expectToEqual = <T>(actual: T, expected: T) => {
    expect(actual).toEqual(expected);
};

export const expectToMatchObject = <T>(actual: T, expected: Partial<T>) => {
    expect(actual).toMatchObject(expected);
};

const makeObjectFactory =
    <T>(defaultValue: T) =>
    (overloads: Partial<T> = {}): T => ({
        ...defaultValue,
        ...overloads
    });

export const createDeclarationFormData = makeObjectFactory<DeclarationFormData>({
    declarationType: "user",
    os: "mac",
    serviceUrl: "https://example.com",
    usecaseDescription: "My description",
    version: "1"
});

export const createSoftwareFormData = makeObjectFactory<SoftwareFormData>({
    operatingSystems: {
        windows: true,
        linux: true,
        mac: true,
        android: false,
        ios: false
    },
    runtimePlatforms: ["desktop"],
    externalIdForSource: "Q171985",
    sourceSlug: "some-source-slug",
    name: "Some software",
    nameOverride: "Some software",
    description: "Some software description",
    license: "Some software license",
    similarSoftwareExternalDataItems: [
        {
            externalId: "some-external-id",
            sourceSlug: "some-source-slug",
            name: "Some label",
            description: "Some description",
            isLibreSoftware: true
        }
    ],
    image: "https://example.com/logo.png",
    keywords: ["some", "keywords"],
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
});
export const createInstanceFormData = makeObjectFactory<InstanceFormData>({
    organization: "Default organization",
    targetAudience: "Default audience",
    mainSoftwareSillId: 1,
    instanceUrl: "https://example.com",
    isPublic: true
});

export const emptyExternalData = (
    params: { softwareId?: number; externalId: string; sourceSlug: string } & Partial<SoftwareExternalDataOption>
) => {
    const { softwareId = null, externalId, sourceSlug, name = "", description = "", isLibreSoftware = null } = params;
    return {
        externalId,
        authors: [],
        name,
        description,
        isLibreSoftware,
        image: null,
        url: null,
        codeRepositoryUrl: null,
        softwareHelp: null,
        license: null,
        latestVersion: null,
        dateCreated: null,
        keywords: null,
        programmingLanguages: null,
        applicationCategories: null,
        referencePublications: null,
        identifiers: null,
        sourceSlug,
        softwareId,
        lastDataFetchAt: null,
        repoMetadata: null,
        providers: null,
        operatingSystems: null,
        runtimePlatforms: null
    };
};

export const emptyExternalDataCleaned = (
    params: { softwareId?: number; externalId: string; sourceSlug: string } & Partial<SoftwareExternalDataOption>
) => {
    const {
        softwareId = undefined,
        externalId,
        sourceSlug,
        name = "",
        description = "",
        isLibreSoftware = undefined
    } = params;
    return {
        externalId,
        authors: [],
        name,
        description,
        isLibreSoftware,
        image: undefined,
        url: undefined,
        codeRepositoryUrl: undefined,
        softwareHelp: undefined,
        license: undefined,
        latestVersion: undefined,
        dateCreated: undefined,
        keywords: undefined,
        programmingLanguages: undefined,
        applicationCategories: undefined,
        referencePublications: undefined,
        identifiers: undefined,
        sourceSlug,
        softwareId,
        lastDataFetchAt: undefined,
        repoMetadata: undefined,
        providers: undefined,
        operatingSystems: undefined,
        runtimePlatforms: undefined
    };
};

export const testSource = {
    slug: "wikidata",
    category: "wikidata",
    url: "https://www.wikidata.org",
    description: undefined,
    kind: "wikidata",
    configuration: undefined,
    lastImport: undefined,
    isLookupSource: true,
    isActive: true
} satisfies Source;

export const resetDB = async (db: Kysely<Database>) => {
    await db.deleteFrom("user_sessions").execute();
    await db.deleteFrom("software_external_datas").execute();
    await db.deleteFrom("software_users").execute();
    await db.deleteFrom("software_referents").execute();
    await db.deleteFrom("softwares").execute();
    await db.deleteFrom("users").execute();
    await db.deleteFrom("sources").execute();
    // Test infrastructure restores a valid singleton explicitly. Application bootstrap
    // intentionally never recreates a missing row.
    await db
        .insertInto("config_ui")
        .values({ id: true, config: JSON.stringify(testUiConfig) })
        .onConflict(oc => oc.column("id").doUpdateSet({ config: JSON.stringify(testUiConfig), updatedAt: new Date() }))
        .execute();

    return db
        .insertInto("sources")
        .values([
            {
                ...testSource,
                kind: testSource.kind as ExternalDataOriginKind
            },
            // The repository writes a UserInput row on every create/update. Seed the
            // synthetic source so the FK is satisfied.
            {
                slug: "UserInput",
                category: "UserInput",
                url: "",
                description: null,
                kind: "UserInput" satisfies ExternalDataOriginKind
            }
        ])
        .execute();
};
