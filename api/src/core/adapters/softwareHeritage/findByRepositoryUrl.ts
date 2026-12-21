// SPDX-FileCopyrightText: 2021-2026 DINUM <floss@numerique.gouv.fr>
// SPDX-FileCopyrightText: 2024-2026 Université Grenoble Alpes
// SPDX-License-Identifier: MIT

import type { FindSoftwareByRepositoryUrl } from "../../ports/SourceGateway";
import { searchOriginByUrl } from "./swhApi";

export const findSoftwareHeritageByRepositoryUrl: FindSoftwareByRepositoryUrl = async ({ repoUrls, signal }) => {
    for (const url of repoUrls) {
        const results = await searchOriginByUrl(url, signal);
        // Exact match on the origin URL.
        const exact = results.find(r => r.url === url) ?? results[0];
        if (exact) {
            return {
                externalId: exact.url,
                name: undefined,
                url: `https://archive.softwareheritage.org/browse/origin/directory?origin_url=${encodeURIComponent(exact.url)}`
            };
        }
    }
    return undefined;
};
