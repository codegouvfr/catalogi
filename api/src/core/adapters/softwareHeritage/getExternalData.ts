// SPDX-FileCopyrightText: 2021-2026 DINUM <floss@numerique.gouv.fr>
// SPDX-FileCopyrightText: 2024-2026 Université Grenoble Alpes
// SPDX-License-Identifier: MIT

import memoize from "memoizee";
import type { GetSoftwareExternal } from "../../ports/GetSoftwareExternal";
import type { SoftwareExternal } from "../../types/SoftwareTypes";
import type { Source } from "../../usecases/readWriteSillData";
import { identifersUtils } from "../../../tools/identifiersTools";
import { getExtrinsicMetadata, getLatestOriginVisit } from "./swhApi";

// CodeMeta fields we map from SWH extrinsic metadata.
type CodeMeta = {
    name?: string;
    description?: string;
    license?: string[] | string;
    codeRepository?: string[] | string;
    url?: string;
    programmingLanguage?: string[] | string;
    keywords?: string[] | string;
    author?: Array<{ name?: string; affiliation?: Array<{ name?: string }> }>;
    dateCreated?: string;
    softwareVersion?: string;
    downloadUrl?: string;
};

const asStringArray = (value: unknown): string[] => {
    if (typeof value === "string") return [value];
    if (Array.isArray(value)) return value.filter((v): v is string => typeof v === "string");
    return [];
};

const asLocalized = (value: unknown): { en: string } | undefined => {
    if (typeof value !== "string" || value === "") return undefined;
    return { en: value };
};

export const getSoftwareHeritageExternalData: GetSoftwareExternal = memoize(
    async ({ externalId, source }: { externalId: string; source: Source }): Promise<SoftwareExternal | undefined> => {
        if (source.kind !== "softwareheritage")
            throw new Error("This source is not compatible with the Software Heritage adapter");

        // externalId is the origin URL.
        const originUrl = externalId;

        const [metadata, latestVisit] = await Promise.all([
            getExtrinsicMetadata(originUrl),
            getLatestOriginVisit(originUrl)
        ]);

        if (!metadata) return undefined;

        const cm = metadata as unknown as CodeMeta;
        const nowIso = new Date().toISOString();

        const codeRepositoryUrl = asStringArray(cm.codeRepository)[0] ?? originUrl;
        const authors = (cm.author ?? [])
            .filter(a => a.name !== undefined)
            .map(a => ({
                "@type": "Person" as const,
                name: a.name!,
                affiliations: (a.affiliation ?? [])
                    .filter(af => af.name !== undefined)
                    .map(af => ({ "@type": "Organization" as const, name: af.name! }))
            }));

        return {
            variant: "external",
            id: undefined,
            externalId: originUrl,
            sourceSlug: source.slug,
            name: asLocalized(cm.name) ?? { en: originUrl },
            description: asLocalized(cm.description) ?? { en: "" },
            isLibreSoftware: undefined,
            image: undefined,
            url: asStringArray(cm.url)[0] ?? asStringArray(cm.downloadUrl)[0],
            codeRepositoryUrl,
            softwareHelp: undefined,
            license: asStringArray(cm.license)[0],
            latestVersion: cm.softwareVersion ? { version: cm.softwareVersion, releaseDate: undefined } : undefined,
            dateCreated: typeof cm.dateCreated === "string" ? cm.dateCreated : undefined,
            addedTime: nowIso,
            updateTime: nowIso,
            keywords: asStringArray(cm.keywords),
            programmingLanguages: asStringArray(cm.programmingLanguage),
            applicationCategories: [],
            operatingSystems: { windows: false, linux: false, mac: false, android: false, ios: false },
            runtimePlatforms: [],
            authors,
            providers: [],
            referencePublications: [],
            identifiers: [
                identifersUtils.makeSWHIdentifier({
                    swhId: `origin:${originUrl}`,
                    url: `https://archive.softwareheritage.org/browse/origin/directory?origin_url=${encodeURIComponent(originUrl)}`
                })
            ],
            similarSoftwares: [],
            repoMetadata: latestVisit
                ? {
                      healthCheck: {
                          lastCommit: { dateCreated: new Date(latestVisit.date).toISOString() }
                      }
                  }
                : undefined,
            customAttributes: undefined,
            userAndReferentCountByOrganization: undefined,
            hasExpertReferent: undefined,
            instances: undefined
        };
    },
    {
        promise: true,
        maxAge: 3 * 3600 * 1000
    }
);
