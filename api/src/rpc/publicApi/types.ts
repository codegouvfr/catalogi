// SPDX-FileCopyrightText: 2021-2026 DINUM <floss@numerique.gouv.fr>
// SPDX-FileCopyrightText: 2024-2026 Université Grenoble Alpes
// SPDX-License-Identifier: MIT

import type { Software } from "../../core/usecases/readWriteSillData/types";

/** JSON wire representation: Date/URL become strings and undefined object properties may be omitted. */
export type Json<T> = T extends Date | URL
    ? string
    : T extends (infer Item)[]
      ? Json<Item>[]
      : T extends object
        ? JsonObject<T>
        : T;

export type JsonObject<
    T,
    Required = {
        [K in keyof T as undefined extends T[K] ? never : K]: Json<T[K]>;
    },
    Optional = {
        [K in keyof T as undefined extends T[K] ? K : never]?: Json<T[K]>;
    }
> = { [K in keyof (Required & Optional)]: (Required & Optional)[K] };

// These historical values exist in the public export but are not represented by the internal types.
type LegacyKeyword = { id: string; "numeric-id": number; "entity-type": "item" };
type LegacyAuthor = { id: string; name: string; url?: string };
export type Dereferencing = Omit<Software["status"]["changed"], "changedByUserId">;

export type SoftwareV2 = Json<
    // Category ids are internal: the catalog exposes the category names in applicationCategories.
    Omit<Software, "keywords" | "authors" | "status" | "statusHistory" | "categoryIds"> & {
        keywords: Array<Software["keywords"][number] | LegacyKeyword>;
        authors: Array<Software["authors"][number] | LegacyAuthor>;
        dereferencing?: Dereferencing | undefined;
    }
>;

export type CatalogV2 = SoftwareV2[];
