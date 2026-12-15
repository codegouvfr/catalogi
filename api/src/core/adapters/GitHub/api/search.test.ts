// SPDX-FileCopyrightText: 2021-2026 DINUM <floss@numerique.gouv.fr>
// SPDX-FileCopyrightText: 2024-2026 Université Grenoble Alpes
// SPDX-License-Identifier: MIT

import { describe, it, expect } from "vitest";
import { buildGitHubSearchQuery, searchRepositories, GITHUB_SEARCH_MAX_RESULTS } from "./search";
import { GitHubAPI } from "./repo";

describe("buildGitHubSearchQuery", () => {
    it("builds a repo filter", () => {
        expect(buildGitHubSearchQuery({ repo: "codegouvfr/sill" })).toBe("repo:codegouvfr/sill");
    });

    it("builds topic/org/author filters and combines them", () => {
        expect(buildGitHubSearchQuery({ topic: "typescript" })).toBe("topic:typescript");
        expect(buildGitHubSearchQuery({ org: "codegouvfr" })).toBe("org:codegouvfr");
        expect(buildGitHubSearchQuery({ author: "guillermau" })).toBe("user:guillermau");
        expect(buildGitHubSearchQuery({ topic: "typescript", org: "codegouvfr" })).toBe(
            "topic:typescript org:codegouvfr"
        );
    });

    it("falls back to a broad query when no filter is given (--all)", () => {
        expect(buildGitHubSearchQuery({ all: true })).toBe("stars:>0");
        expect(buildGitHubSearchQuery({})).toBe("stars:>0");
    });
});

const makeItem = (full_name: string) => ({ full_name }) as GitHubAPI.SearchRepositoriesItem;

const fakeRequest = (pages: GitHubAPI.SearchRepositoriesItem[][], total_count?: number) => {
    return async ({ page }: { q: string; per_page: number; page: number }) => ({
        data: {
            total_count: total_count ?? pages.flat().length,
            items: pages[page - 1] ?? []
        } as GitHubAPI.SearchRepositories
    });
};

describe("searchRepositories", () => {
    it("returns full_name ids of all items", async () => {
        const ids = await searchRepositories({
            query: "topic:typescript",
            request: fakeRequest([[makeItem("a/b"), makeItem("c/d")]])
        });
        expect(ids).toEqual(["a/b", "c/d"]);
    });

    it("paginates until a short page", async () => {
        const fullPage = Array.from({ length: 100 }, (_, i) => makeItem(`o/r${i}`));
        const ids = await searchRepositories({
            query: "stars:>0",
            maxResults: 1000,
            request: fakeRequest([fullPage, [makeItem("o/last")]])
        });
        expect(ids).toHaveLength(101);
        expect(ids[100]).toBe("o/last");
    });

    it("stops at maxResults", async () => {
        const fullPage = Array.from({ length: 100 }, (_, i) => makeItem(`o/r${i}`));
        const ids = await searchRepositories({
            query: "stars:>0",
            maxResults: 150,
            request: fakeRequest([fullPage, fullPage, fullPage])
        });
        expect(ids).toHaveLength(150);
    });

    it("caps maxResults at the API limit of 1000", async () => {
        expect(GITHUB_SEARCH_MAX_RESULTS).toBe(1000);
        const pages = Array.from({ length: 11 }, () => Array.from({ length: 100 }, (_, i) => makeItem(`o/r${i}`)));
        const ids = await searchRepositories({
            query: "stars:>0",
            maxResults: 5000,
            request: fakeRequest(pages, 1100)
        });
        expect(ids).toHaveLength(1000);
    });
});
