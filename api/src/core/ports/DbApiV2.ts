// SPDX-FileCopyrightText: 2021-2026 DINUM <floss@numerique.gouv.fr>
// SPDX-FileCopyrightText: 2024-2026 Université Grenoble Alpes
// SPDX-License-Identifier: MIT

import type {
    Database,
    DatabaseRowOutput,
    SoftwareCatalogueStatusNames,
    Status,
    ExternalDataOriginKind,
    SchemaOrganization,
    SchemaPerson
} from "../adapters/dbApi/kysely/kysely.database";
import { TransformRepoToCleanedRow } from "../adapters/dbApi/kysely/kysely.utils";
import type { LocalizedString } from "../ports/GetSoftwareExternalData";
import type {
    CreateUserParams,
    Instance,
    InstanceFormData,
    Software,
    SoftwareDetail,
    SoftwareInList,
    UIOrganization,
    UserWithId
} from "../usecases/readWriteSillData";
import type { OmitFromExisting } from "../utils";
import type { CompiledData } from "./CompileData";

import type { SoftwareExternal } from "../types/SoftwareTypes";
import type { SourceConfig, UserRole } from "../adapters/dbApi/kysely/kysely.database";
import type { AttributeDefinition } from "../usecases/readWriteSillData/attributeTypes";
import type { UiConfig } from "../uiConfigSchema";
import { SoftwareExternalDataOption } from "./GetSoftwareExternalDataOptions";
import type { Os, RuntimePlatform } from "../types";

export type WithUserId = { userId: number };

// DB-only fields + content fields (content is routed to the UserInput external-data row)
export type SoftwareExtrinsicRow = Pick<
    DatabaseDataType.SoftwareRow,
    "name" | "status" | "statusHistory" | "isStillInObservation" | "customAttributes" | "addedByUserId"
> & {
    nameOverride: string | null;
    protections?: DatabaseDataType.SoftwareRow["protections"];
    description: LocalizedString | null;
    license: string | null;
    image: string | null;
    isLibreSoftware: boolean | null;
    url: string | null;
    codeRepositoryUrl: string | null;
    softwareHelp: string | null;
    latestVersion: { version: string | null; releaseDate: string | null } | null;
    keywords: string[];
    programmingLanguages: string[] | undefined;
    applicationCategories: string[];
    operatingSystems: Partial<Record<Os, boolean>>;
    runtimePlatforms: RuntimePlatform[];
};

export namespace DatabaseDataType {
    export type UserRow = TransformRepoToCleanedRow<DatabaseRowOutput.User>;
    export type SoftwareReferentRow = TransformRepoToCleanedRow<DatabaseRowOutput.SoftwareReferent>;
    export type SoftwareUsertRow = TransformRepoToCleanedRow<DatabaseRowOutput.SoftwareUsert>;
    export type InstanceRow = TransformRepoToCleanedRow<DatabaseRowOutput.Instance>;
    export type SoftwareRow = TransformRepoToCleanedRow<DatabaseRowOutput.Software>;
    export type SoftwareExternalDataRow = TransformRepoToCleanedRow<DatabaseRowOutput.SoftwareExternalData>;
    export type SimilarExternalSoftwareExternalDataRow =
        TransformRepoToCleanedRow<DatabaseRowOutput.SimilarExternalSoftwareExternalData>;
    export type SourceRow = TransformRepoToCleanedRow<DatabaseRowOutput.Source>;
}

export type SoftwareExtrinsicCreation = Omit<SoftwareExtrinsicRow, "status"> &
    Pick<DatabaseDataType.SoftwareRow, "addedTime"> & { status: Status | undefined };

export type SearchOptions = {
    name?: string;
    identifier?: {
        key?: string;
        value: string;
    };
};

export type SearchOptions = {
    name?: string;
    identifier?: {
        key?: string;
        value: string;
    };
};

export interface SoftwareRepository {
    getFullList: () => Promise<SoftwareInList[]>;
    getPublicList: () => Promise<Software[]>;
    getDetails: (softwareId: number) => Promise<SoftwareDetail | undefined>;
    create: (params: {
        software: SoftwareExtrinsicCreation;
        sourceSlug?: string;
        externalId?: string;
    }) => Promise<number>;
    update: (params: { softwareId: number; software: SoftwareExtrinsicRow }) => Promise<void>;
    getSoftwareIdByExternalIdAndSlug: (params: {
        externalId: string;
        sourceSlug: string;
        // GitHub repositories are case-insensitive.
        ignoreCase?: boolean;
    }) => Promise<number | undefined>;
    getBySoftwareId: (id: number) => Promise<DatabaseDataType.SoftwareRow | undefined>;
    getByName: (params: { softwareName: string }) => Promise<DatabaseDataType.SoftwareRow | undefined>;
    // Save = insert or update
    saveSimilarSoftwares: (
        params: {
            softwareId: number;
            softwareExternalDataItems: SoftwareExternalDataOption[];
        }[]
    ) => Promise<void>;
    getSimilarSoftwareExternalDataPks: (params: {
        softwareId: number;
    }) => Promise<{ sourceSlug: string; externalId: string; softwareId: number | undefined }[]>;
    countAddedByUser: (params: { userId: number }) => Promise<number>;
    getAllSillSoftwareExternalIds: (sourceSlug: string) => Promise<string[]>;
    changeCatalogStatus: (params: {
        statusName: SoftwareCatalogueStatusNames;
        softwareId: number;
        reason: string;
        time: string;
        changedByUserId: number;
        recommendedVersion?: string;
    }) => Promise<Status>;
    // Alternative index
    getSoftwareIdsByAuthors: (params: { search?: SearchOptions }) => Promise<Array<SchemaPerson | UIOrganization>>;
    getSoftwareIdsByOrganisation: (params: { search?: SearchOptions }) => Promise<Array<UIOrganization>>;
}

export type PopulatedExternalData = DatabaseDataType.SoftwareExternalDataRow & {
    sourceUrl: string;
    kind: DatabaseDataType.SourceRow["kind"];
    slug: string;
    priority: number;
    isSourceActive: boolean;
};

export interface SoftwareExternalDataRepository {
    saveMany: (
        params: Array<
            { sourceSlug: string; externalId: string; softwareId?: number } & Partial<SoftwareExternalDataOption>
        >
    ) => Promise<void>;
    update: (params: {
        sourceSlug: string;
        externalId: string;
        softwareId?: number;
        lastDataFetchAt?: Date;
        softwareExternalData: SoftwareExternal | DatabaseDataType.SoftwareExternalDataRow;
    }) => Promise<void>;
    save: (params: {
        softwareExternalData: SoftwareExternal | DatabaseDataType.SoftwareExternalDataRow;
        softwareId: number | undefined;
    }) => Promise<void>;
    get: (params: {
        sourceSlug: string;
        externalId: string;
    }) => Promise<DatabaseDataType.SoftwareExternalDataRow | undefined>;
    // A software has at most one external data per source category (enforced in DB).
    hasSourceCategory: (params: { softwareId: number; sourceSlug: string }) => Promise<boolean>;
    getIds: (params: {
        minuteSkipSince?: number;
        sourceSlug?: string;
        catalogStatus?: SoftwareCatalogueStatusNames[];
    }) => Promise<
        {
            sourceSlug: string;
            externalId: string;
        }[]
    >;
    getBySoftwareId: (params: {
        softwareId: number;
    }) => Promise<DatabaseDataType.SoftwareExternalDataRow[] | undefined>;
    getAll: () => Promise<DatabaseDataType.SoftwareExternalDataRow[] | undefined>;
    delete: (params: { sourceSlug: string; externalId: string }) => Promise<boolean>;
    getOtherIdentifierIdsBySourceURL: (params: { sourceURL: string }) => Promise<Record<string, number> | undefined>;
    // Software whose external data (user input included) gives this repository, whatever its spelling.
    getSoftwareIdByCodeRepositoryUrl: (params: { repoUrl: string }) => Promise<number | undefined>;
}

export interface InstanceRepository {
    create: (
        params: {
            formData: InstanceFormData;
        } & WithUserId
    ) => Promise<number>;
    update: (params: { formData: InstanceFormData; instanceId: number }) => Promise<void>;
    countAddedByUser: (params: { userId: number }) => Promise<number>;
    getAll: () => Promise<Instance[]>;
}

export type DbUser = {
    id: number;
    sub: string | null;
    firstName?: string;
    lastName?: string;
    email: string;
    organization: string | null;
    about: string | undefined;
    isPublic: boolean;
    role: UserRole;
};

export interface UserRepository {
    add: (user: OmitFromExisting<DbUser, "id">) => Promise<number>;
    update: (user: DbUser & Partial<CreateUserParams>) => Promise<void>;
    remove: (userId: number) => Promise<void>;
    getByEmail: (email: string) => Promise<UserWithId | undefined>;
    getBySub: (sub: string) => Promise<UserWithId | undefined>;
    getAll: () => Promise<UserWithId[]>;
    hasAdmin: () => Promise<boolean>;
    runExclusiveForInitialAdmin: <T>(operation: (repository: UserRepository) => Promise<T>) => Promise<T>;
    countAll: () => Promise<number>;
    getAllOrganizations: () => Promise<string[]>;
    getBySessionId: (sessionId: string) => Promise<UserWithId | undefined>;
}

export interface SoftwareReferentRepository {
    add: (params: Database["software_referents"]) => Promise<void>;
    remove: (params: { softwareId: number; userId: number }) => Promise<void>;
    countSoftwaresForUser: (params: { userId: number }) => Promise<number>;
    getTotalCount: () => Promise<number>;
}

export interface SoftwareUserRepository {
    add: (params: Database["software_users"]) => Promise<void>;
    remove: (params: { softwareId: number; userId: number }) => Promise<void>;
    countSoftwaresForUser: (params: { userId: number }) => Promise<number>;
}

export interface SourceRepository {
    getAll: (params?: { all: boolean }) => Promise<DatabaseDataType.SourceRow[]>;
    getByName: (params: { name: string }) => Promise<DatabaseDataType.SourceRow | undefined>;
    // Throws when no source is flagged as the lookup source.
    getLookupSource: () => Promise<DatabaseDataType.SourceRow>;
    setLookupSource: (params: { slug: string }) => Promise<void>;
    getWikidataSource: () => Promise<DatabaseDataType.SourceRow | undefined>;
    // Lower number = higher precedence in the merge.
    getCategoryPriorities: () => Promise<Partial<Record<DatabaseDataType.SourceRow["category"], number>>>;
    // `categories` must be a permutation of all the categories, the first one getting priority 0.
    reorderCategories: (params: { categories: DatabaseDataType.SourceRow["category"][] }) => Promise<void>;
    countSoftwaresBySlug: () => Promise<Partial<Record<string, number>>>;
    update: (params: { slug: string; url?: string; configuration?: SourceConfig; isActive?: boolean }) => Promise<void>;
    // Returns the existing source when the slug is already taken, whatever its kind or url.
    createIfMissing: (
        params: Pick<DatabaseDataType.SourceRow, "slug" | "kind" | "url" | "isActive">
    ) => Promise<DatabaseDataType.SourceRow>;
    updateLastImport: (params: { name: string; date: Date }) => Promise<boolean>;
    getByType: (params: { type: ExternalDataOriginKind }) => Promise<DatabaseDataType.SourceRow[]>;
}

export interface AuthorOrganizationsRepository {
    getAll: (params?: { ids?: Array<string> }) => Promise<SchemaOrganization[]>;
    get: (params: { id: string }) => Promise<SchemaOrganization | undefined>;
    save: (params: { organization: SchemaOrganization }) => Promise<void>;
    checkIfSaved: (params: { ids: Array<string> }) => Promise<Record<string, boolean>>;
    flush: () => Promise<void>;
}

export type Session = {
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

export interface SessionRepository {
    create: (params: { id: string; state: string; redirectUrl: string | null }) => Promise<void>;
    // Atomically clear the state of a matching, unexpired, unauthenticated transaction.
    consumePending: (params: { id: string; state: string; createdAfter: Date }) => Promise<Session | undefined>;
    findById: (id: string) => Promise<Session | undefined>;
    update: (session: Session) => Promise<void>;
    deleteSessionsNotCompletedByUser: () => Promise<void>;
}

export interface AttributeDefinitionRepository {
    getAll: () => Promise<AttributeDefinition[]>;
    getByName: (name: string) => Promise<AttributeDefinition | undefined>;
    add: (def: AttributeDefinition) => Promise<void>;
    update: (
        name: string,
        patch: Partial<
            Omit<
                AttributeDefinition,
                | "name"
                | "kind"
                | "createdAt"
                | "displayOrder"
                | "description"
                | "detailsSubsection"
                | "displayInCardIcon"
            > & {
                description: LocalizedString | null;
                detailsSubsection: LocalizedString | null;
                displayInCardIcon: AttributeDefinition["displayInCardIcon"] | null;
            }
        >
    ) => Promise<void>;
    getUsedValues: (name: string) => Promise<string[]>;
    reorder: (names: string[]) => Promise<void>;
}

export interface UiConfigRepository {
    // Reads and validates the singleton row created by the database migration.
    get: () => Promise<UiConfig>;
    // Updates the existing singleton row. A missing row is a database integrity error.
    save: (config: UiConfig) => Promise<void>;
}

export type DbApiV2 = {
    source: SourceRepository;
    software: SoftwareRepository;
    softwareExternalData: SoftwareExternalDataRepository;
    instance: InstanceRepository;
    user: UserRepository;
    softwareReferent: SoftwareReferentRepository;
    softwareUser: SoftwareUserRepository;
    session: SessionRepository;
    attributeDefinition: AttributeDefinitionRepository;
    uiConfig: UiConfigRepository;
    authorOrganization: AuthorOrganizationsRepository;
    getCompiledDataPrivate: () => Promise<CompiledData<"private">>;
};
