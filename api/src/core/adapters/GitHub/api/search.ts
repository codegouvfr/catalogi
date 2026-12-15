// SPDX-FileCopyrightText: 2021-2026 DINUM <floss@numerique.gouv.fr>
// SPDX-FileCopyrightText: 2024-2026 Université Grenoble Alpes
// SPDX-License-Identifier: MIT

import { Octokit } from "@octokit/rest";
import { GitHubAPI } from "./repo";

export type GitHubSearchFilters = {
    /** "owner/name" — restrict to a single repository */
    repo?: string;
    topic?: string;
    org?: string;
    author?: string;
    /** No filter: import everything the search API can return */
    all?: boolean;
};

// The GitHub search API hard-caps results at 1000.
export const GITHUB_SEARCH_MAX_RESULTS = 1000;
const PER_PAGE = 100;

export const buildGitHubSearchQuery = (filters: GitHubSearchFilters): string => {
    const parts: string[] = [];
    if (filters.repo) parts.push(`repo:${filters.repo}`);
    if (filters.topic) parts.push(`topic:${filters.topic}`);
    if (filters.org) parts.push(`org:${filters.org}`);
    if (filters.author) parts.push(`user:${filters.author}`);
    // `--all`: no filter, take the most starred public repos (search API requires a query).
    if (parts.length === 0) parts.push("stars:>0");
    return parts.join(" ");
};

type SearchRequest = (params: {
    q: string;
    per_page: number;
    page: number;
}) => Promise<{ data: GitHubAPI.SearchRepositories }>;

/**
 * Paginate GET /search/repositories and return the matched repos as "owner/name" ids.
 * Stops at maxResults, at the end of the result set, or at the 1000-results API cap.
 */
export const searchRepositories = async (params: {
    auth?: string;
    query: string;
    maxResults?: number;
    request?: SearchRequest;
}): Promise<string[]> => {
    const { query } = params;
    const maxResults = Math.min(params.maxResults ?? GITHUB_SEARCH_MAX_RESULTS, GITHUB_SEARCH_MAX_RESULTS);

    const request: SearchRequest =
        params.request ??
        (() => {
            const octokit = new Octokit(params.auth ? { auth: params.auth } : {});
            return async ({ q, per_page, page }) =>
                octokit.request("GET /search/repositories", {
                    q,
                    per_page,
                    page,
                    headers: { "X-GitHub-Api-Version": "2022-11-28" }
                });
        })();

    const ids: string[] = [];
    for (let page = 1; page <= Math.ceil(maxResults / PER_PAGE); page++) {
        const res = await request({ q: query, per_page: PER_PAGE, page });
        for (const item of res.data.items) {
            ids.push(item.full_name);
            if (ids.length >= maxResults) return ids;
        }
        if (res.data.items.length < PER_PAGE || ids.length >= res.data.total_count) break;
    }
    return ids;
};
