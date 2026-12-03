// SPDX-FileCopyrightText: 2021-2026 DINUM <floss@numerique.gouv.fr>
// SPDX-FileCopyrightText: 2024-2026 Université Grenoble Alpes
// SPDX-License-Identifier: MIT

import type { LocalizedString } from "../../ports/GetSoftwareExternalData";
import { DatabaseDataType } from "../../ports/DbApiV2";
import {
    ExternalDataOriginKind,
    RepoMetadata,
    SchemaIdentifier,
    SchemaOrganization,
    SchemaPerson,
    ScholarlyArticle,
    SoftwareCatalogueStatusNames,
    Status,
    UserRole
} from "../../adapters/dbApi/kysely/kysely.database";
import { CustomAttributes } from "./attributeTypes";
import type { SoftwareExternalDataOption } from "../../ports/GetSoftwareExternalDataOptions";
import type { Os, RuntimePlatform, SimilarSoftware, SoftwareProtectionsData } from "../../types";

export type {
    SoftwareProtection,
    SoftwareProtections,
    SoftwareProtectionData,
    SoftwareProtectionsData
} from "../../types";

/** Content fields shared by `Software` (the merged result) and `SoftwareSourceData` (per-source slice). */
export type SoftwareData = {
    name: LocalizedString;
    description: LocalizedString;
    image: string | undefined;
    url: string | undefined;
    codeRepositoryUrl: string | undefined;
    softwareHelp: string | undefined;
    license: string;
    latestVersion: { version: string | undefined; releaseDate: string | undefined } | undefined;
    keywords: string[];
    programmingLanguages: string[];
    applicationCategories: string[];
    authors: Array<SchemaPerson | SchemaOrganization>;
    providers: SchemaOrganization[];
    operatingSystems: Partial<Record<Os, boolean>>;
    runtimePlatforms: RuntimePlatform[];
    isLibreSoftware: boolean | undefined;
    referencePublications?: ScholarlyArticle[];
    identifiers?: SchemaIdentifier[];
    repoMetadata?: RepoMetadata;
};

export type SoftwareInList = {
    id: number;
    name: LocalizedString;
    description: LocalizedString;
    image: string | undefined;
    latestVersion: { version: string | undefined; releaseDate: string | undefined } | undefined;
    addedTime: string;
    updateTime: string;
    categoryIds: number[];
    keywords: string[];
    operatingSystems: Partial<Record<Os, boolean>>;
    runtimePlatforms: RuntimePlatform[];
    customAttributes: CustomAttributes | undefined;
    protections?: SoftwareProtectionsData | undefined;
    programmingLanguages: string[];
    authors: Array<SchemaPerson | SchemaOrganization>;
    userAndReferentCountByOrganization: Record<string, { userCount: number; referentCount: number }>;
    similarSoftwares: SimilarSoftware[];
};

/** `applicationCategories` holds the names of the catalog categories, not the values given by the sources. */
export type Software = SoftwareData & {
    id: number;
    categoryIds: number[];
    addedTime: string;
    updateTime: string;
    status: Status;
    statusHistory?: Status[];
    customAttributes: CustomAttributes | undefined;
    protections?: SoftwareProtectionsData | undefined;
    userAndReferentCountByOrganization: Record<string, { userCount: number; referentCount: number }>;
    similarSoftwares: SimilarSoftware[];
    externalId: string | undefined;
    sourceSlug: string | undefined;
};

/**
 * The content one source contributes to a software. Mirrors the columns of
 * `software_external_datas` plus the source discriminators (`sourceSlug`, `priority`, `kind`).
 *
 * For the `UserInput` source, `lastDataFetchAt` is semantically "last edited at" — the
 * schema is unchanged but the UI labels it differently.
 */
export type SoftwareSourceData = Partial<SoftwareData> & {
    sourceSlug: string;
    priority: number;
    kind: ExternalDataOriginKind;
    sourceUrl: string;
    externalId: string | undefined;
    lastDataFetchAt: string | undefined;
};

export type SoftwareDetail = Software & {
    /** Ordered by precedence (highest first). Only sources that actually contribute a row appear. */
    dataBySource: SoftwareSourceData[];
};

export type Source = DatabaseDataType.SourceRow;

export type SoftwareCategory = {
    id: number;
    /** Identifies the category in urls */
    slug: string;
    parentId: number | undefined;
    label: LocalizedString;
    description: LocalizedString | undefined;
    /** Order among the categories sharing the same parent */
    displayOrder: number;
};

export type AdminSoftwareCategory = SoftwareCategory & {
    softwareCount: number;
};

export type CreateUserParams = {
    firstName?: string;
    lastName?: string;
    email: string;
    organization: string | null;
    declarations: (DeclarationFormData & { softwareName: string })[];
    isPublic: boolean;
    about: string | undefined;
    sub: string | null;
    role: UserRole;
};

export type UserWithId = CreateUserParams & { id: number };

export type Instance = {
    id: number;
    mainSoftwareSillId: number;
    organization: string;
    targetAudience: string;
    instanceUrl: string | undefined;
    isPublic: boolean;
};

export type SoftwareFormData = {
    name: string;
    nameOverride: string | null;
    description: string | null;
    operatingSystems: Partial<Record<Os, boolean>>;
    runtimePlatforms: RuntimePlatform[];
    externalIdForSource: string | undefined;
    sourceSlug: string;
    license: string | null;
    similarSoftwareExternalDataItems: SoftwareExternalDataOption[];
    image: string | null;
    keywords: string[];
    /** Only categories without children */
    categoryIds: number[];
    customAttributes: CustomAttributes | undefined;
    protections?: SoftwareProtectionsData | undefined;
    isLibreSoftware: boolean | null;
    url: string | null;
    codeRepositoryUrl: string | null;
    softwareHelp: string | null;
    latestVersion: { version: string | null; releaseDate: string | null } | null;
    programmingLanguages?: string[] | undefined;
    catalogStatusTarget?: SoftwareCatalogueStatusNames | undefined;
};

export type DeclarationFormData = DeclarationFormData.User | DeclarationFormData.Referent;

export namespace DeclarationFormData {
    export type User = {
        declarationType: "user";
        usecaseDescription: string;
        /** NOTE: undefined if the software is not of type desktop/mobile */
        os: Os | undefined;
        version: string;
        /** NOTE: Defined only when software is cloud */
        serviceUrl: string | undefined;
    };

    export type Referent = {
        declarationType: "referent";
        isTechnicalExpert: boolean;
        usecaseDescription: string;
        /** NOTE: Can be not undefined only if cloud */
        serviceUrl: string | undefined;
    };
}

export type InstanceFormData = {
    mainSoftwareSillId: number;
    organization: string;
    targetAudience: string;
    instanceUrl: string | undefined;
    isPublic: boolean;
};
