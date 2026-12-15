// SPDX-FileCopyrightText: 2021-2026 DINUM <floss@numerique.gouv.fr>
// SPDX-FileCopyrightText: 2024-2026 Université Grenoble Alpes
// SPDX-License-Identifier: MIT

import { Source } from "../../usecases/readWriteSillData";
import { buildGitHubSearchQuery, GitHubSearchFilters, searchRepositories } from "./api/search";

/**
 * Resolve GitHub repositories matching the given filters to "owner/name" external ids,
 * using the source credential (Bearer token) when configured.
 */
export const resolveGitHubRepoIds = async (params: {
    source: Source;
    filters: GitHubSearchFilters;
    maxResults?: number;
}): Promise<string[]> => {
    const { source, filters, maxResults } = params;
    if (source.kind !== "GitHub")
        throw new Error(`resolveGitHubRepoIds only supports GitHub sources, got ${source.kind}`);

    const query = buildGitHubSearchQuery(filters);
    return searchRepositories({
        auth: source.configuration?.auth,
        query,
        maxResults
    });
};
