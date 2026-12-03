// SPDX-FileCopyrightText: 2021-2026 DINUM <floss@numerique.gouv.fr>
// SPDX-FileCopyrightText: 2024-2026 Université Grenoble Alpes
// SPDX-License-Identifier: MIT

import { Generated, JSONColumnType } from "kysely";
import { TransformRepoToRowOutput } from "./kysely.utils";
import type { UiConfig } from "../../../uiConfigSchema";
import type {
    AttributeCardIcon,
    AttributeDetailsSection,
    AttributeOption
} from "../../../usecases/readWriteSillData/attributeTypes";

// from https://schema.org/ScholarlyArticle
export type ScholarlyArticle = {
    "@id": string;
    "@type": "ScholarlyArticle";
    identifiers: ArticleIdentifier[];
    headline?: string;
};

export type ArticleIdentifierOrigin = "doi" | "arxiv" | "HAL";

// from https://schema.org/PropertyValue
export interface ArticleIdentifier extends SchemaIdentifier {
    subjectOf: WebSite;
    additionalType: "Article";
}

export type OrganizationIdentifierOrigin = "wikidata" | "HAL";
export interface OrganizationIdentifer extends SchemaIdentifier {
    subjectOf: WebSite;
    additionalType: "Organization";
}

// from https://schema.org/Organization
export type SchemaOrganization = {
    "@type": "Organization";
    name: string;
    url?: string;
    identifiers?: SchemaIdentifier[];
    parentOrganizations?: SchemaOrganization[];
    //
    foundingDate?: string;
    alternateName?: string[]; // Accronym
    description?: string;
    sameAs?: string[];
    address?: SchemaPostalAddress;
    memberOf?: SchemaOrganization[];
    additionalType?: string[]; // education, government, facility, funder
    image?: URL | string; // logo
    //
    producer?: string[]; // software Ids
};

export type SchemaPostalAddress = {
    "@type": "PostalAddress";
    addressCountry?: string;
    addressCountryCode?: string;
    addressRegion?: string;
    addressLocality?: string;
    postalCode?: string;
    streetAddress?: string;
    postOfficeBoxNumber?: string;
    geo?: SchemaGeoCoordinates;
};

type SchemaGeoCoordinates = {
    "@type": "GeoCoordinates";
    latitude: number;
    longitude: number;
    elevation?: number;
};

// from https://schema.org/Person
export type SchemaPerson = {
    "@type": "Person";
    name: string;
    identifiers?: SchemaIdentifier[];
    url?: string;
    affiliations?: SchemaOrganization[];
    producer?: Array<string>;
};

// from https://schema.org/WebSite
export type WebSite = {
    "@type": "WebSite";
    name: string; // Name of the website or database
    description?: string;
    url: URL; // Name of the website or database
    additionalType?: string; // Type of the database
};

// from https://schema.org/identifier & https://schema.org/PropertyValue
export type SchemaIdentifier = {
    "@type": "PropertyValue";
    name?: string; // Name of the property
    value: string; // Value of the property
    url?: string | URL; // Url to direct access to the element on the database
    valueReference?: string; // Value of the instance / database
    subjectOf?: WebSite; // Value of the instance / database
    additionalType?: string; // Organization | Article | Person | ...
};

// Created from nowhere
export type RepoMetadata = {
    healthCheck?: {
        lastCommit?: {
            dateCreated: string;
        };
        lastClosedIssue?: {
            dateModified: string;
        };
        lastClosedIssuePullRequest?: {
            dateModified: string;
        };
    };
};

export type Database = {
    users: UsersTable;
    software_referents: SoftwareReferentsTable;
    software_users: SoftwareUsersTable;
    instances: InstancesTable;
    softwares: SoftwaresTable;
    software_external_datas: SoftwareExternalDatasTable;
    softwares__similar_software_external_datas: SimilarExternalSoftwareExternalDataTable;
    sources: SourcesTable;
    source_categories: SourceCategoriesTable;
    user_sessions: SessionsTable;
    software_attribute_definitions: SoftwareAttributeDefinitionsTable;
    software_categories: SoftwareCategoriesTable;
    softwares__software_categories: SoftwaresSoftwareCategoriesTable;
    config_ui: ConfigUiTable;
};

// Singleton table: at most one row (id is always true). Holds the UI configuration
// as a single jsonb document validated against uiConfigSchema at the application boundary.
type ConfigUiTable = {
    id: Generated<boolean>;
    config: JSONColumnType<UiConfig>;
    createdAt: Generated<Date>;
    updatedAt: Generated<Date>;
};

type UsersTable = {
    id: Generated<number>;
    email: string;
    organization: string | null;
    about: string | null;
    isPublic: boolean;
    sub: string | null;
    role: Generated<UserRole>;
    createdAt: Date | null;
    updatedAt: Date | null;
};

export type UserRole = "user" | "admin";

type Os = "windows" | "linux" | "mac" | "android" | "ios";

type SoftwareUsersTable = {
    softwareId: number;
    userId: number;
    useCaseDescription: string;
    os: Os | null;
    version: string;
    serviceUrl: string | null;
};

type SoftwareReferentsTable = {
    softwareId: number;
    userId: number;
    isExpert: boolean;
    useCaseDescription: string;
    serviceUrl: string | null;
};

type InstancesTable = {
    id: Generated<number>;
    mainSoftwareSillId: number;
    organization: string;
    targetAudience: string;
    instanceUrl: string | null;
    isPublic: boolean;
    addedByUserId: number;
    referencedSinceTime: Date;
    updateTime: Date;
};

type ExternalId = string;
export type ExternalDataOriginKind =
    "wikidata" | "HAL" | "ComptoirDuLibre" | "CNLL" | "Zenodo" | "GitHub" | "GitLab" | "RNSR" | "ROR" | "UserInput";

/**
 * Slug AND kind of the pseudo-source that tracks form-entered content. Used as both
 * `sources.slug` and `sources.kind` so the same identifier resolves to the correct row
 * whether you're discriminating on slug (write path) or kind (refresh/import paths).
 */
export const USER_INPUT_SOURCE_SLUG = "UserInput" as const;

export type SourceCategory =
    "UserInput" | "repository" | "wikidata" | "HAL" | "Zenodo" | "ComptoirDuLibre" | "CNLL" | "ROR" | "RNSR";

/**
 * Priority is carried by source categories, not by sources: several sources (e.g. one per
 * GitLab instance) can share a category, and a software has at most one external data per
 * category (enforced in DB). A category must therefore only group sources that are mutually
 * exclusive for a given software — never complementary ones such as wikidata and HAL.
 */
export const categoryByKind = {
    UserInput: "UserInput",
    GitHub: "repository",
    GitLab: "repository",
    wikidata: "wikidata",
    HAL: "HAL",
    Zenodo: "Zenodo",
    ComptoirDuLibre: "ComptoirDuLibre",
    CNLL: "CNLL",
    ROR: "ROR",
    RNSR: "RNSR"
} as const satisfies Record<ExternalDataOriginKind, SourceCategory>;

// Kinds whose adapter can search softwares by name: the only candidates for the lookup source
// (enforced in DB by `sources_lookup_source_kind_check`).
export const lookupSourceKinds = [
    "wikidata",
    "HAL",
    "ComptoirDuLibre",
    "Zenodo"
] as const satisfies readonly ExternalDataOriginKind[];
export type LookupSourceKind = (typeof lookupSourceKinds)[number];
export const isLookupSourceKind = (kind: ExternalDataOriginKind): kind is LookupSourceKind =>
    (lookupSourceKinds as readonly ExternalDataOriginKind[]).includes(kind);
type LocalizedString = Partial<Record<string, string>>;
export type AttributeKind = "boolean" | "string" | "number" | "date" | "url" | "enum" | "text";

type SimilarExternalSoftwareExternalDataTable = {
    softwareId: number;
    similarExternalId: ExternalId;
    sourceSlug: string;
};

export type SourceConfig = {
    queryTimeout?: number;
    auth?: string;
    rateLimitRetryDuration?: number;
};

type SourceCategoriesTable = {
    category: SourceCategory;
    // Lower number = higher precedence in the merge.
    priority: number;
};

type SourcesTable = {
    slug: string;
    kind: ExternalDataOriginKind;
    category: SourceCategory;
    url: string;
    description: JSONColumnType<LocalizedString> | null;
    configuration: JSONColumnType<SourceConfig> | null;
    lastImport: Date | null;
    // Exactly one source is queried by name to identify a software (enforced in DB: at most one).
    isLookupSource: Generated<boolean>;
};

type SoftwareAttributeDefinitionsTable = {
    name: string;
    kind: AttributeKind;
    label: JSONColumnType<LocalizedString>;
    description: JSONColumnType<LocalizedString> | null;
    options: JSONColumnType<AttributeOption[]> | null;
    displayInForm: boolean;
    editableByAdminOnly: boolean;
    displayInDetails: boolean;
    detailsSection: Generated<AttributeDetailsSection>;
    detailsSubsection: JSONColumnType<LocalizedString> | null;
    displayInCardIcon: AttributeCardIcon | null;
    enableFiltering: boolean;
    required: boolean;
    displayOrder: number;
    createdAt: Date;
    updatedAt: Date;
};

// Catalog taxonomy, configured per instance. Softwares only belong to categories without children.
type SoftwareCategoriesTable = {
    id: Generated<number>;
    slug: string;
    parentId: number | null;
    label: JSONColumnType<LocalizedString>;
    description: JSONColumnType<LocalizedString> | null;
    // Order among the categories sharing the same parent.
    displayOrder: number;
    createdAt: Generated<Date>;
    updatedAt: Generated<Date>;
};

type SoftwaresSoftwareCategoriesTable = {
    softwareId: number;
    categoryId: number;
};

type RuntimePlatform = "cloud" | "mobile" | "desktop";

export type SoftwareExternalDatasTable = {
    externalId: ExternalId;
    sourceSlug: string;
    // Copy of sources.category, filled by a DB trigger from sourceSlug.
    sourceCategory: Generated<SourceCategory>;
    softwareId: number | null;
    authors: JSONColumnType<Array<SchemaOrganization | SchemaPerson>>;
    name: string | JSONColumnType<LocalizedString> | null;
    description: string | JSONColumnType<LocalizedString> | null;
    isLibreSoftware: boolean | null;
    image: string | null;
    url: string | null;
    codeRepositoryUrl: string | null;
    softwareHelp: string | null;
    license: string | null;
    latestVersion: JSONColumnType<{ version: string | null; releaseDate: string | null }> | null;
    keywords: JSONColumnType<string[]> | null;
    programmingLanguages: JSONColumnType<string[]> | null;
    applicationCategories: JSONColumnType<string[]> | null;
    referencePublications: JSONColumnType<ScholarlyArticle[]> | null;
    dateCreated: Date | null;
    identifiers: JSONColumnType<SchemaIdentifier[]> | null;
    lastDataFetchAt: Date | null;
    providers: JSONColumnType<Array<SchemaOrganization>> | null;
    repoMetadata: JSONColumnType<RepoMetadata> | null;
    operatingSystems: JSONColumnType<Record<Os, boolean>> | null;
    runtimePlatforms: JSONColumnType<RuntimePlatform[]> | null;
};

export type SoftwareProtection = {
    isProtected: boolean;
    reason: string | null;
    updatedAt: string;
    updatedByUserId: number;
};

export type SoftwareProtections = {
    statusChanging?: SoftwareProtection | undefined;
    edition?: SoftwareProtection | undefined;
};

export const softwareCatalogueStatusNames = [
    "draft",
    "submitted",
    "waiting for change",
    "published",
    "rejected",
    "archived"
] as const;

export type SoftwareCatalogueStatusNames = (typeof softwareCatalogueStatusNames)[number];

export const DEFAULT_APP_STATUS: SoftwareCatalogueStatusNames = "published";
export const SHOWN_STATUS: SoftwareCatalogueStatusNames[] = ["published"];
export const DROPPED_STATUS: SoftwareCatalogueStatusNames[] = ["rejected", "archived"];
export const UPDATED_STATUS: SoftwareCatalogueStatusNames[] = ["submitted", "waiting for change", "published"];

export type Status = {
    name: SoftwareCatalogueStatusNames;
    changed: {
        reason?: string;
        time: string;
        lastRecommendedVersion?: string;
        changedByUserId: number;
    };
};

type SoftwaresTable = {
    id: Generated<number>;
    name: string; // kept: denormalized for ORDER BY and getByName lookups
    addedTime: string;
    updateTime: string;
    status: JSONColumnType<Status>;
    statusHistory: JSONColumnType<Status[]> | null;
    isStillInObservation: boolean;
    customAttributes: JSONColumnType<Record<string, any>> | null;
    protections: JSONColumnType<SoftwareProtections> | null;
    addedByUserId: number;
};

export namespace DatabaseRowOutput {
    export type User = TransformRepoToRowOutput<UsersTable>;
    export type SoftwareReferent = TransformRepoToRowOutput<SoftwareReferentsTable>;
    export type SoftwareUsert = TransformRepoToRowOutput<SoftwareUsersTable>;
    export type Instance = TransformRepoToRowOutput<InstancesTable>;
    export type Software = TransformRepoToRowOutput<SoftwaresTable>;
    export type SoftwareExternalData = TransformRepoToRowOutput<SoftwareExternalDatasTable>;
    export type SimilarExternalSoftwareExternalData =
        TransformRepoToRowOutput<SimilarExternalSoftwareExternalDataTable>;
    export type Source = TransformRepoToRowOutput<SourcesTable>;
}

type SessionsTable = {
    id: string;
    state: string;
    redirectUrl: string | null;
    userId: number | null;
    email: string | null;
    accessToken: string | null;
    refreshToken: string | null;
    idToken: string | null;
    expiresAt: Date | null;
    createdAt: Date;
    updatedAt: Date;
    loggedOutAt: Date | null;
};

// ---------- compiled data ----------
// TODO DELETE ?
export namespace PgComptoirDuLibre {
    type Provider = {
        id: number;
        url: string;
        name: string;
        type: string;
        external_resources: {
            website: string | null;
        };
    };

    type User = {
        id: number;
        url: string;
        name: string;
        type: string;
        external_resources: {
            website: string | null;
        };
    };

    export type Software = {
        id: number;
        logoUrl: string | undefined;
        keywords: string[] | undefined;
        created: string;
        modified: string;
        url: string;
        name: string;
        licence: string;
        external_resources: {
            website: string | null;
            repository: string | null;
            wikidata: WikidataIdentifier | never[];
            sill: SILLIdentifier | never[];
            wikipedia: WikipediaIdentifier | never[];
            cnll: CNLLIdentifier | never[];
            framalibre: FramaLibreIdentifier | never[];
        };
        providers: Provider[];
        users: User[];
    };

    type CNLLIdentifier = {
        url: string;
    };

    type FramaLibreIdentifier = {
        slug: string;
        url: string;
    };

    type WikidataIdentifier = {
        id: string;
        url: string;
        data: string;
    };

    type SILLIdentifier = {
        id: number;
        url: string;
        i18n_url: {
            fr: string;
            en: string;
        };
    };

    type WikipediaIdentifier = {
        url: string;
        i18n_url: {
            fr: string;
            en: string;
        };
    };
}
