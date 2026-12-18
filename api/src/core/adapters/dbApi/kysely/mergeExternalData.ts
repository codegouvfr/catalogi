// SPDX-FileCopyrightText: 2021-2026 DINUM <floss@numerique.gouv.fr>
// SPDX-FileCopyrightText: 2024-2026 Université Grenoble Alpes
// SPDX-License-Identifier: MIT

import { DatabaseDataType, PopulatedExternalData } from "../../../ports/DbApiV2";
import type { SchemaOrganization, SchemaPerson, SchemaIdentifier, ScholarlyArticle } from "./kysely.database";
import { USER_INPUT_SOURCE_SLUG } from "./kysely.database";
import type { Os } from "../../../types";
import {
    isSameAuthor,
    isSamePublication,
    isSameOrganization,
    mergeArrayItems,
    mergeAuthor,
    mergeIdentifiers,
    mergeOrganizations,
    mergePublications
} from "../../../../tools/mergeAndCompare";
import { isSameIdentifier } from "../../../../tools/identifiersTools";

type Merged = DatabaseDataType.SoftwareExternalDataRow;

/**
 * Coerce a value into a lowercase string suitable for dedup. Handles raw
 * strings, numbers, and the localized-label objects that wikidata sometimes
 * stuffs into keyword/language arrays (e.g. `{ value: "Python", language: "en" }`
 * or `{ "@value": "Python" }`).
 */
const stringKey = (v: unknown): string => {
    if (typeof v === "string") return v.toLowerCase();
    if (typeof v === "number" || typeof v === "boolean") return String(v).toLowerCase();
    if (v && typeof v === "object") {
        const o = v as Record<string, unknown>;
        const candidate = o["value"] ?? o["@value"] ?? o["name"] ?? o["label"] ?? o["text"];
        if (typeof candidate === "string") return candidate.toLowerCase();
    }
    return "";
};

/**
 * Merge rows from different sources describing the same software.
 *
 * Convention: **lower priority number = higher precedence** (repository=1 wins over wikidata=2).
 * Priority belongs to the source category (`source_categories.priority`), and an inactive
 * source (no longer refreshed) ranks after every active one.
 * **Input must be sorted by precedence** (highest first); callers get that ordering from
 * their SQL `ORDER BY` on `sources."isActive" DESC, source_categories.priority ASC`.
 *
 * - Scalar fields pick the value from the highest-precedence row that has a non-null value.
 * - Array fields take the UNION across all sources with field-specific dedupe.
 * - `operatingSystems` is a `Record<Os, boolean>`, merged with OR semantics per OS.
 */
export const mergeExternalData = (rows: PopulatedExternalData[]): Merged | undefined => {
    if (rows.length === 0) return undefined;

    const pickScalar = <K extends keyof Merged>(key: K, opts?: { skipUserInput: boolean }): Merged[K] => {
        for (const row of rows) {
            if (opts?.skipUserInput && row.sourceSlug === USER_INPUT_SOURCE_SLUG) continue;
            const v = (row as unknown as Record<string, unknown>)[key as string];
            if (v !== null && v !== undefined) return v as Merged[K];
        }
        return undefined as Merged[K];
    };

    // Localized texts of external sources are merged per language, so a repository with an
    // English description doesn't hide the French one of a lower-precedence source. Empty
    // texts are skipped. A UserInput text is an override and replaces them all.
    const pickLocalized = (key: "name" | "description"): Merged["name"] => {
        const merged: Record<string, string> = {};
        for (const row of rows) {
            const v = row[key] as string | Record<string, string | undefined> | null | undefined;
            if (!v) continue;
            if (typeof v === "string" || row.sourceSlug === USER_INPUT_SOURCE_SLUG) {
                if (Object.keys(merged).length === 0) return v;
                continue;
            }
            for (const [language, text] of Object.entries(v)) {
                if (text && !merged[language]) merged[language] = text;
            }
        }
        return (Object.keys(merged).length > 0 ? merged : undefined) as Merged["name"];
    };

    const unionArrays = <T>(key: keyof Merged, dedupeKey: (item: T) => string): T[] => {
        const seen = new Map<string, T>();
        for (const row of rows) {
            const arr = ((row as unknown as Record<string, unknown>)[key as string] ?? []) as T[];
            for (const item of arr) {
                const k = dedupeKey(item);
                if (!seen.has(k)) seen.set(k, item);
            }
        }
        return Array.from(seen.values());
    };

    const collectArray = <T>(key: keyof Merged): T[] =>
        rows.flatMap(row => ((row as unknown as Record<string, unknown>)[key as string] ?? []) as T[]);

    // Object arrays are deduplicated by isSame* and merged (highest-precedence row first).
    const mergeArrays = <T>(
        key: keyof Merged,
        isSame: (a: T, b: T) => boolean,
        merge: (lower: T, higher: T) => T
    ): T[] => mergeArrayItems(collectArray<T>(key), isSame, merge);

    // Union of boolean maps: true if ANY source says true.
    const unionOperatingSystems = (): Partial<Record<Os, boolean>> | null => {
        const merged: Partial<Record<Os, boolean>> = {};
        let touched = false;
        for (const row of rows) {
            const os = row.operatingSystems as Partial<Record<Os, boolean>> | null | undefined;
            if (!os) continue;
            touched = true;
            for (const key of Object.keys(os) as Os[]) {
                merged[key] = merged[key] || !!os[key];
            }
        }
        return touched ? merged : null;
    };

    return {
        // Identity fields should come from a real external source, not UserInput.
        externalId: pickScalar("externalId", { skipUserInput: true }),
        sourceSlug: pickScalar("sourceSlug", { skipUserInput: true }),
        sourceCategory: pickScalar("sourceCategory", { skipUserInput: true }),
        softwareId: pickScalar("softwareId"),
        name: pickLocalized("name"),
        description: pickLocalized("description"),
        isLibreSoftware: pickScalar("isLibreSoftware"),
        image: pickScalar("image"),
        url: pickScalar("url"),
        codeRepositoryUrl: pickScalar("codeRepositoryUrl"),
        softwareHelp: pickScalar("softwareHelp"),
        license: pickScalar("license"),
        latestVersion: pickScalar("latestVersion"),
        dateCreated: pickScalar("dateCreated"),
        lastDataFetchAt: pickScalar("lastDataFetchAt"),
        repoMetadata: pickScalar("repoMetadata"),

        authors: mergeArrays<SchemaPerson | SchemaOrganization>("authors", isSameAuthor, mergeAuthor),
        // Real-world keyword/language/category arrays sometimes contain
        // objects (e.g. wikidata localized labels) instead of bare strings,
        // so coerce defensively before lowercasing.
        keywords: unionArrays<string>("keywords", stringKey),
        programmingLanguages: unionArrays<string>("programmingLanguages", stringKey),
        applicationCategories: unionArrays<string>("applicationCategories", stringKey),
        runtimePlatforms: unionArrays<string>("runtimePlatforms", stringKey) as Merged["runtimePlatforms"],
        identifiers: mergeArrays<SchemaIdentifier>("identifiers", isSameIdentifier, mergeIdentifiers),
        // Publications are matched by any shared identifier (DOI, HAL, arxiv…), not by @id.
        referencePublications: mergeArrays<ScholarlyArticle>(
            "referencePublications",
            isSamePublication,
            mergePublications
        ),
        providers: mergeArrays<SchemaOrganization>("providers", isSameOrganization, mergeOrganizations),
        operatingSystems: unionOperatingSystems() as Merged["operatingSystems"]
    };
};
