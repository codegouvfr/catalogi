// SPDX-FileCopyrightText: 2021-2026 DINUM <floss@numerique.gouv.fr>
// SPDX-FileCopyrightText: 2024-2026 Université Grenoble Alpes
// SPDX-License-Identifier: MIT

import {
    ScholarlyArticle,
    SchemaIdentifier,
    SchemaOrganization,
    SchemaPerson
} from "../core/adapters/dbApi/kysely/kysely.database";
import { isIdentifierInArray, isSameIdentifier, mergeDepuplicateIdentifierArray } from "./identifiersTools";

// ============================================
// Generic helpers
// ============================================
// higher's defined fields fill the gaps of lower (lower keeps its values otherwise)
export const fillMissingFields = <T extends object>(lower: T, higher: T): T => {
    const out: Record<string, unknown> = { ...(lower as Record<string, unknown>) };
    for (const [k, v] of Object.entries(higher)) {
        if (out[k] === undefined || out[k] === null) out[k] = v;
    }
    return out as T;
};

// Fields of `higher` that carry a value (defined and, for arrays, non-empty)
const definedFields = <T extends object>(higher: T): Partial<T> =>
    Object.fromEntries(
        Object.entries(higher).filter(([, v]) => v !== undefined && v !== null && !(Array.isArray(v) && v.length === 0))
    ) as Partial<T>;

// higher's defined value wins, otherwise lower's (replaces ad-hoc mergeString/selectStringArrays)
const pickDefined = <T>(lower: T | undefined, higher: T | undefined): T | undefined => {
    if (higher === undefined || higher === null) return lower;
    if (Array.isArray(higher) && higher.length === 0) return lower;
    return higher;
};

/**
 * Deduplicate a list by `isSame`, merging duplicates together instead of keeping only the
 * first occurrence. Items are given highest-precedence first, so `merge(lower, higher)` must
 * let the higher-precedence entry win on conflicting fields.
 */
export const mergeArrayItems = <T>(
    items: T[],
    isSame: (a: T, b: T) => boolean,
    merge: (lower: T, higher: T) => T
): T[] => {
    const entries: T[] = [];
    for (const item of items) {
        const index = entries.findIndex(e => isSame(e, item));
        if (index === -1) {
            entries.push(item);
        } else {
            entries[index] = merge(item, entries[index]);
        }
    }
    return entries;
};

// ============================================
// Person Functions
// ============================================
export const isSamePerson = (personA: SchemaPerson, personB: SchemaPerson): boolean => {
    if (personA.name.toLowerCase() === personB.name.toLowerCase()) return true;
    if (!personA.identifiers || !personB.identifiers) return false;
    return personA.identifiers.some(identifierA => isIdentifierInArray(identifierA, personB.identifiers!));
};

// higher wins on conflicting fields; fields only present on lower are kept (spread)
export const mergePersons = (lower: SchemaPerson, higher: SchemaPerson): SchemaPerson => {
    return {
        ...lower,
        ...definedFields(higher),
        "@type": "Person",
        identifiers: mergeDepuplicateIdentifierArray(lower.identifiers, higher.identifiers),
        affiliations: mergeOrganizationArrays(lower.affiliations, higher.affiliations),
        producer: [...new Set([...(lower.producer ?? []), ...(higher.producer ?? [])])]
    };
};

// ============================================
// Publication Functions
// ============================================
// Two publications are the same if they share the same @id or any identifier (DOI, HAL, arxiv…).
export const isSamePublication = (pubA: ScholarlyArticle, pubB: ScholarlyArticle): boolean => {
    if (pubA["@id"] && pubA["@id"] === pubB["@id"]) return true;
    return pubA.identifiers.some(idA => pubB.identifiers.some(idB => isSameIdentifier(idA, idB)));
};

export const mergePublications = (lower: ScholarlyArticle, higher: ScholarlyArticle): ScholarlyArticle =>
    fillMissingFields(lower, higher);

// ============================================
// Identifier Functions
// ============================================
export const mergeIdentifiers = (lower: SchemaIdentifier, higher: SchemaIdentifier): SchemaIdentifier =>
    fillMissingFields(lower, higher);

// ============================================
// Author Functions (Person or Organization)
// ============================================
export const isSameAuthor = (a: SchemaPerson | SchemaOrganization, b: SchemaPerson | SchemaOrganization): boolean => {
    if (a["@type"] !== b["@type"]) return false;
    return a["@type"] === "Organization"
        ? isSameOrganization(a as SchemaOrganization, b as SchemaOrganization)
        : isSamePerson(a as SchemaPerson, b as SchemaPerson);
};

// mergeOrganizations/mergePersons give precedence to their second argument
export const mergeAuthor = (
    lower: SchemaPerson | SchemaOrganization,
    higher: SchemaPerson | SchemaOrganization
): SchemaPerson | SchemaOrganization => {
    if (lower["@type"] === "Organization" && higher["@type"] === "Organization") {
        return mergeOrganizations(lower, higher);
    }
    return mergePersons(lower as SchemaPerson, higher as SchemaPerson);
};

// ============================================
// Organization Functions
// ============================================
export const isSameOrganization = (orgA: SchemaOrganization, orgB: SchemaOrganization): boolean => {
    if (orgA.name === orgB.name) {
        return true;
    }
    if (!orgA.identifiers || !orgB.identifiers) {
        return false;
    }
    return orgA.identifiers.some(identifierA => isIdentifierInArray(identifierA, orgB.identifiers!));
};

// higher wins on conflicting fields; fields only present on lower are kept (spread),
// so new SchemaOrganization fields are merged automatically
export const mergeOrganizations = (lower: SchemaOrganization, higher: SchemaOrganization): SchemaOrganization => {
    return {
        ...lower,
        ...definedFields(higher),
        "@type": "Organization",
        image: pickDefined(lower.image?.toString(), higher.image?.toString()),
        identifiers: mergeDepuplicateIdentifierArray(lower.identifiers, higher.identifiers),
        parentOrganizations: mergeOrganizationArrays(lower.parentOrganizations, higher.parentOrganizations),
        memberOf: mergeOrganizationArrays(lower.memberOf, higher.memberOf),
        producer: [...new Set([...(lower.producer ?? []), ...(higher.producer ?? [])])]
    };
};

const mergeOrganizationArrays = (
    array1: SchemaOrganization[] | undefined,
    array2: SchemaOrganization[] | undefined
): SchemaOrganization[] => {
    if (!array1?.length && !array2?.length) return [];
    if (!array1?.length) return array2 ? [...array2] : [];
    if (!array2?.length) return [...array1];

    const merged = [...array1];
    for (const higher of array2) {
        const index = merged.findIndex(lower => isSameOrganization(lower, higher));
        if (index !== -1) {
            merged[index] = mergeOrganizations(merged[index], higher);
        } else {
            merged.push(higher);
        }
    }
    return merged;
};
