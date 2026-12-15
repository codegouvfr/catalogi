// SPDX-FileCopyrightText: 2021-2025 DINUM <floss@numerique.gouv.fr>
// SPDX-FileCopyrightText: 2024-2025 Université Grenoble Alpes
// SPDX-License-Identifier: MIT

import memoize from "memoizee";

import type { GetSoftwareExternal } from "../../ports/GetSoftwareExternal";
import type { SoftwareExternal } from "../../types/SoftwareTypes";
import { Source } from "../../usecases/readWriteSillData";
import { identifersUtils } from "../../../tools/identifiersTools";
import { GitHubAPI, gitHubEndpointMaker } from "./api/repo";
import { repoURlclean } from "../../../tools/repoAnalyser";

const makeUserKnownByLoginOnly = ({ id, login, html_url }: GitHubAPI.Contributors[number]): GitHubAPI.GraphQLUser[] =>
    id !== undefined && login && html_url
        ? [
              {
                  databaseId: id,
                  login,
                  name: null,
                  url: html_url,
                  email: "",
                  websiteUrl: null,
                  company: null,
                  twitterUsername: null
              }
          ]
        : [];

export const getGitHubSoftwareExternalData: GetSoftwareExternal = memoize(
    async ({ externalId, source }: { externalId: string; source: Source }): Promise<SoftwareExternal | undefined> => {
        if (source.kind !== "GitHub") throw new Error("This source if not compatible with GitHub Adapter");
        if (new URL(source.url).origin !== "https://github.com")
            throw new Error("This source doesn't allow custom url, please set it properly.");

        const configApi = source?.configuration?.auth ? { auth: source?.configuration?.auth } : {};
        const gitHubApi = gitHubEndpointMaker(configApi);
        if (!gitHubApi) throw new Error("This GitHub url provided doesn't work.");

        const repoUrl = externalId.includes("https://github.com") ? externalId : `https://github.com/${externalId}`;

        const repoData = await gitHubApi.repo.get({ repoUrl });
        const repoDevs = await gitHubApi.repo.getContributors({ repoUrl });
        const repoTags = await gitHubApi.repo.getTags({ repoUrl });
        const repoLanguages = await gitHubApi.repo.getLanguages({ repoUrl });
        const lastCommit = await gitHubApi.repo.commits.getLastCommit({ repoUrl });
        const lastCloseIssue = await gitHubApi.repo.issues.getLastClosedIssue({ repoUrl });
        const lastClosedPull = await gitHubApi.repo.mergeRequests.getLast({ repoUrl });

        const userContributors = repoDevs?.filter(dev => dev.type === "User") ?? []; // FILTER BOT
        const userNodeIds = userContributors
            .map(dev => dev.node_id)
            .filter((nodeId): nodeId is string => nodeId !== undefined);

        // GraphQL needs a token. Without one, or when it fails, the authors are only known by their login.
        const fetchedUsers =
            source.configuration?.auth && userNodeIds.length > 0
                ? await gitHubApi.users.getByNodeIds(userNodeIds)
                : undefined;
        const userDevs = fetchedUsers ?? userContributors.flatMap(makeUserKnownByLoginOnly);

        if (!repoData || !repoTags || !repoLanguages) return undefined;

        const versionCommitSha = repoTags?.[0]?.commit?.sha;
        const lastVersionCommit = versionCommitSha
            ? await gitHubApi.repo.commits.getBySha({
                  repoUrl: externalId,
                  commit_sha: versionCommitSha
              })
            : undefined;

        const publicationIso = lastVersionCommit?.commit.author?.date
            ? new Date(lastVersionCommit.commit.author.date).toISOString()
            : undefined;
        const nowIso = new Date().toISOString();

        const cleanRepoUrl = repoURlclean(repoData.html_url);
        if (!cleanRepoUrl) throw new Error("Issue in the URL of the repo, can't dertermine an id.");

        return {
            variant: "external",
            id: undefined,
            externalId: cleanRepoUrl.replace("https://github.com/", ""),
            sourceSlug: source.slug,
            authors: userDevs.map(dev => ({
                "@type": "Person",
                name: dev.name || dev.login,
                identifiers: [
                    identifersUtils.makeUserGitHubIdentifer({
                        name: dev.name || dev.login,
                        userId: dev.databaseId,
                        url: dev.url
                    }),
                    ...(dev.twitterUsername
                        ? [identifersUtils.makeTwitterPersonIdentifer({ username: dev.twitterUsername })]
                        : [])
                    // TODO Orcid when available
                ],
                ...(dev.email ? { email: dev.email } : {}),
                url: dev.websiteUrl || dev.url,
                affiliations: dev.company
                    ? [
                          {
                              "@type": "Organization" as const,
                              "name": dev.company
                          }
                      ]
                    : []
            })),
            name: { "en": repoData.full_name },
            description: repoData?.description ? { "en": repoData.description } : "",
            isLibreSoftware: true,
            image: undefined,
            url: repoData.homepage ?? undefined,
            codeRepositoryUrl: repoData.html_url,
            softwareHelp: undefined,
            license: repoData.license?.name,
            latestVersion: repoTags?.[0]?.name ? { version: repoTags[0].name, releaseDate: publicationIso } : undefined,
            dateCreated: publicationIso,
            addedTime: nowIso,
            updateTime: nowIso,
            keywords: repoData.topics ?? [],
            programmingLanguages: Object.keys(repoLanguages),
            applicationCategories: [],
            operatingSystems: { windows: false, linux: false, mac: false, android: false, ios: false },
            runtimePlatforms: [],
            referencePublications: [],
            identifiers: [
                identifersUtils.makeRepoGitHubIdentifer({
                    repoUrl: repoData.html_url,
                    repoId: repoData.id
                })
            ],
            providers: [],
            similarSoftwares: [],
            customAttributes: undefined,
            userAndReferentCountByOrganization: undefined,
            hasExpertReferent: undefined,
            instances: undefined,
            repoMetadata: {
                healthCheck: {
                    lastCommit: lastCommit?.commit?.author?.date
                        ? { dateCreated: new Date(lastCommit.commit.author.date).toISOString() }
                        : undefined,
                    lastClosedIssue: lastCloseIssue?.closed_at
                        ? { dateModified: new Date(lastCloseIssue.closed_at).toDateString() }
                        : undefined,
                    lastClosedIssuePullRequest: lastClosedPull?.closed_at
                        ? { dateModified: new Date(lastClosedPull.closed_at).toISOString() }
                        : undefined
                }
            }
        };
    }
);
