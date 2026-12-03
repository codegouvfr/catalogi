// SPDX-FileCopyrightText: 2021-2026 DINUM <floss@numerique.gouv.fr>
// SPDX-FileCopyrightText: 2024-2026 Université Grenoble Alpes
// SPDX-License-Identifier: MIT

import { describe, expect, it } from "vitest";

import { getGitHubSoftwareExternalData } from "./getExternalData";
import { Source } from "../../usecases/readWriteSillData";
import { stubGitHubApi } from "../../../tools/test.helpers";
import catalogiGitHubResponses from "./fixtures/codegouvfr-catalogi.json";

const mockGitHubSource: Source = {
    slug: "GitHub",
    kind: "GitHub",
    url: "https://github.com/",
    category: "repository",
    description: { "en": "" },
    configuration: {
        auth: "some-token"
    },
    lastImport: undefined,
    isLookupSource: false,
    isActive: true
};

const loginOnlyAuthors = ["alice-example", "bob-example", "carol-example"].map(login => ({
    name: login,
    url: `https://github.com/${login}`,
    affiliations: []
}));

describe("GitHub Adapter - Get external data", () => {
    it("Get Catalogi", async () => {
        const gitHubRequests = stubGitHubApi(catalogiGitHubResponses);

        const catalogiData = await getGitHubSoftwareExternalData({
            source: mockGitHubSource,
            externalId: "codegouvfr/catalogi"
        });

        expect(catalogiData?.externalId).toBe("codegouvfr/catalogi");

        const identifiers = [
            {
                "@type": "PropertyValue",
                value: "codegouvfr/catalogi",
                url: "https://github.com/codegouvfr/catalogi",
                valueReference: "612979682",
                subjectOf: {
                    "@type": "WebSite",
                    "additionalType": "GitHub",
                    "name": "GitHub is a proprietary developer platform that allows developers to create, store, manage, and share their code.",
                    "url": new URL("https://github.com/")
                },
                additionalType: "Repo"
            }
        ];
        expect(catalogiData?.identifiers).toEqual(identifiers);
        expect(catalogiData?.identifiers[0].valueReference).toBe(identifiers[0].valueReference);

        expect(catalogiData).toMatchObject({
            name: { en: "codegouvfr/catalogi" },
            description: { en: "A Software Catalog application" },
            url: "https://codegouvfr.github.io/catalogi/",
            codeRepositoryUrl: "https://github.com/codegouvfr/catalogi",
            license: undefined,
            keywords: ["freesoftware", "opensource"],
            programmingLanguages: ["TypeScript", "JavaScript", "Shell", "Go Template", "HTML"],
            latestVersion: { version: "v1.55.21" }
        });

        // The bot is left out, a contributor without name is named after their login.
        expect(catalogiData?.authors).toMatchObject([
            {
                name: "Alice Example",
                url: "https://github.com/alice-example",
                affiliations: [{ "@type": "Organization", name: "@ExampleOrg" }]
            },
            { name: "Bob", url: "https://bob.example.org", affiliations: [{ name: "@OtherOrg" }] },
            { name: "carol-example", url: "https://github.com/carol-example", affiliations: [] }
        ]);
        expect(gitHubRequests.filter(request => request.path === "/graphql")).toMatchObject([
            { body: { variables: { ids: ["U_alice-example", "U_bob-example", "U_carol-example"] } } }
        ]);

        // Repo Metadata
        expect(catalogiData?.repoMetadata).not.toBe(undefined);
        expect(catalogiData?.repoMetadata?.healthCheck).not.toBe(undefined);

        expect(catalogiData?.repoMetadata?.healthCheck?.lastCommit?.dateCreated).toBe("2026-11-12T09:25:58.000Z");
        expect(catalogiData?.repoMetadata?.healthCheck?.lastClosedIssue?.dateModified).not.toBe(undefined);
        expect(catalogiData?.repoMetadata?.healthCheck?.lastClosedIssue?.dateModified.includes("2026")).toBe(true);
        expect(catalogiData?.repoMetadata?.healthCheck?.lastClosedIssuePullRequest?.dateModified).toBe(
            "2026-11-05T11:51:08.000Z"
        );
    });

    it("Names the authors after their login when the users can't be fetched", async () => {
        const { "/graphql": _users, ...responsesWithoutUsers } = catalogiGitHubResponses;
        stubGitHubApi(responsesWithoutUsers);

        const catalogiData = await getGitHubSoftwareExternalData({
            source: mockGitHubSource,
            externalId: "codegouvfr/catalogi"
        });

        expect(catalogiData?.latestVersion).toMatchObject({ version: "v1.55.21" });
        expect(catalogiData?.authors).toMatchObject(loginOnlyAuthors);
    });

    it("Names the authors after their login without calling GraphQL when there is no token", async () => {
        const gitHubRequests = stubGitHubApi(catalogiGitHubResponses);

        const catalogiData = await getGitHubSoftwareExternalData({
            source: { ...mockGitHubSource, configuration: { auth: "" } },
            externalId: "codegouvfr/catalogi"
        });

        expect(catalogiData?.authors).toMatchObject(loginOnlyAuthors);
        expect(gitHubRequests.map(request => request.path)).not.toContain("/graphql");
    });

    it("Leaves out a deleted contributor and keeps the others", async () => {
        const [alice, bob] = catalogiGitHubResponses["/graphql"].data.nodes;
        stubGitHubApi({
            ...catalogiGitHubResponses,
            "/graphql": {
                data: { nodes: [alice, bob, null] },
                errors: [{ type: "NOT_FOUND", path: ["nodes", 2], message: "Could not resolve to a node" }]
            }
        });

        const catalogiData = await getGitHubSoftwareExternalData({
            source: mockGitHubSource,
            externalId: "codegouvfr/catalogi"
        });

        expect(catalogiData?.authors.map(author => author.name)).toEqual(["Alice Example", "Bob"]);
    });
});
