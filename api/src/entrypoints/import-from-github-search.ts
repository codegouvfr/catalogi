// SPDX-FileCopyrightText: 2021-2026 DINUM <floss@numerique.gouv.fr>
// SPDX-FileCopyrightText: 2024-2026 Université Grenoble Alpes
// SPDX-License-Identifier: MIT

import { Kysely } from "kysely";
import commandLineArgs from "command-line-args";
import { env } from "../env";
import {
    Database,
    DEFAULT_APP_STATUS,
    softwareCatalogueStatusNames,
    SoftwareCatalogueStatusNames
} from "../core/adapters/dbApi/kysely/kysely.database";
import { createPgDialect } from "../core/adapters/dbApi/kysely/kysely.dialect";
import { createKyselyPgDbApi } from "../core/adapters/dbApi/kysely/createPgDbApi";
import { importTool } from "../core/importTool";
import { resolveGitHubRepoIds } from "../core/adapters/GitHub/searchRepositories";
import { GitHubSearchFilters } from "../core/adapters/GitHub/api/search";

const optionDefinitions = [
    { name: "source", alias: "s", type: String, multiple: false },
    { name: "all", type: Boolean, defaultValue: false },
    { name: "repo", type: String, multiple: false },
    { name: "topic", type: String, multiple: false },
    { name: "org", type: String, multiple: false },
    { name: "author", type: String, multiple: false },
    { name: "maxResults", type: Number, multiple: false },
    { name: "catalogStatus", alias: "c", type: String, multiple: false }
];

const options = commandLineArgs(optionDefinitions);

async function main() {
    const { repo, topic, org, author, all, maxResults, catalogStatus } = options;

    if (catalogStatus && !(softwareCatalogueStatusNames as readonly string[]).includes(catalogStatus))
        throw new RangeError(`${catalogStatus} is not a recognize software catalogue status`);

    // Fail-safe: refuse to run without an explicit filter or --all
    const filters: GitHubSearchFilters = { repo, topic, org, author, all };
    if (!all && !repo && !topic && !org && !author)
        throw new Error(
            "[Entrypoint:ImportFromGitHubSearch] Refusing to import without a filter: pass --all, --repo, --topic, --org or --author"
        );

    const slug = options.source ?? "github";
    const kyselyDb = new Kysely<Database>({ dialect: createPgDialect(env.databaseUrl) });
    const dbApi = createKyselyPgDbApi(kyselyDb);

    try {
        const source = await dbApi.source.getByName({ name: slug });
        if (!source) throw new Error(`[Entrypoint:ImportFromGitHubSearch] Couldn't find the source (${slug})`);
        if (source.kind !== "GitHub")
            throw new Error(`[Entrypoint:ImportFromGitHubSearch] Source ${slug} is ${source.kind}, expected GitHub`);

        console.time("[Entrypoint:ImportFromGitHubSearch] Resolving repository ids");
        const resolvedIds = await resolveGitHubRepoIds({ source, filters, maxResults });
        console.timeEnd("[Entrypoint:ImportFromGitHubSearch] Resolving repository ids");
        console.info(`[Entrypoint:ImportFromGitHubSearch] ${resolvedIds.length} repositories match the query`);

        // Dedup: skip repositories already present in the catalog
        const existingExternalIds = new Set(await dbApi.software.getAllSillSoftwareExternalIds(source.slug));
        const idsToImport = resolvedIds.filter(id => !existingExternalIds.has(id));
        console.info(
            `[Entrypoint:ImportFromGitHubSearch] ${idsToImport.length} to import (${resolvedIds.length - idsToImport.length} already in catalog, skipped)`
        );

        const catalogStatusTarget = (catalogStatus ?? DEFAULT_APP_STATUS) as SoftwareCatalogueStatusNames;

        await importTool({
            "dbConfig": { "dbKind": "kysely", "kyselyDb": kyselyDb },
            "botUserEmail": env.botUserEmail,
            "sourceSlug": source.slug,
            "listToImport": idsToImport,
            "catalogStatusTarget": catalogStatusTarget
        });
    } finally {
        await kyselyDb.destroy();
    }
}

main()
    .then(() => {
        console.info("[Entrypoint:ImportFromGitHubSearch] Import successful ✅ Closing job");
        process.exit(0);
    })
    .catch(error => {
        console.error("[Entrypoint:ImportFromGitHubSearch] Failed:", error);
        process.exit(1);
    });
