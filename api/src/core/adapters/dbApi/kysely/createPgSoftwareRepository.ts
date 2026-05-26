// SPDX-FileCopyrightText: 2021-2026 DINUM <floss@numerique.gouv.fr>
// SPDX-FileCopyrightText: 2024-2026 Université Grenoble Alpes
// SPDX-License-Identifier: MIT

import { Kysely, sql } from "kysely";
import { DatabaseDataType, PopulatedExternalData, SoftwareRepository } from "../../../ports/DbApiV2";
import type { LocalizedString } from "../../../ports/GetSoftwareExternalData";
import { SoftwareInList, Software, SoftwareDetail, SoftwareSourceData } from "../../../usecases/readWriteSillData";
import type { Os, RuntimePlatform, SimilarSoftware, SoftwareProtectionsData } from "../../../types";
import {
    Database,
    DEFAULT_APP_STATUS,
    SHOWN_STATUS,
    Status,
    USER_INPUT_SOURCE_SLUG,
    SchemaOrganization,
    SchemaPerson
} from "./kysely.database";
import { stripNullOrUndefinedValues, transformNullToUndefined } from "./kysely.utils";
import { mergeExternalData } from "./mergeExternalData";
import { isSameOrganization, isSamePerson, mergeOrganizations, mergePersons } from "../../../../tools/mergeAndCompare";

const resolveLocalizedField = (extValue: unknown, fallback: string): LocalizedString =>
    extValue ? (extValue as LocalizedString) : ({ fr: fallback } as LocalizedString);

const toSoftwareSourceData = (row: PopulatedExternalData): SoftwareSourceData => {
    const { slug, lastDataFetchAt, latestVersion, authors, softwareId: _softwareId, ...rest } = row;
    return {
        ...rest,
        sourceSlug: slug,
        lastDataFetchAt: lastDataFetchAt?.toISOString(),
        latestVersion: latestVersion
            ? {
                  version: latestVersion.version ?? undefined,
                  releaseDate: latestVersion.releaseDate ?? undefined
              }
            : undefined,
        // Hide the empty-authors array that every source row carries by default.
        authors: authors && authors.length > 0 ? authors : undefined
    };
};

// Audit fields (updatedAt/updatedByUserId) stay server-side: list/details payloads
// are served to unauthenticated clients.
const toProtectionsData = (
    protections: DatabaseDataType.SoftwareRow["protections"] | null
): SoftwareProtectionsData | undefined => {
    if (!protections) return undefined;
    const { statusChanging, edition } = protections;
    return {
        ...(statusChanging
            ? { statusChanging: { isProtected: statusChanging.isProtected, reason: statusChanging.reason } }
            : {}),
        ...(edition ? { edition: { isProtected: edition.isProtected, reason: edition.reason } } : {})
    };
};

type CountRow = { softwareId: number; organization: string | null; countType: string; count: string };
const aggregateCounts = (
    countRows: CountRow[]
): Record<number, Record<string, { userCount: number; referentCount: number }>> =>
    countRows.reduce(
        (acc, row) => {
            const org = row.organization ?? "NO_ORGANIZATION";
            const softwareCounts = acc[row.softwareId] ?? {};
            const orgCounts = softwareCounts[org] ?? { userCount: 0, referentCount: 0 };
            return {
                ...acc,
                [row.softwareId]: { ...softwareCounts, [org]: { ...orgCounts, [row.countType]: parseInt(row.count) } }
            };
        },
        {} as Record<number, Record<string, { userCount: number; referentCount: number }>>
    );

type EnrichedSimilarRow = {
    softwareId: number;
    externalId: string;
    sourceSlug: string;
    linkedSoftwareId: number | null;
    linkedSoftwareStatus: Status | undefined;
    name: LocalizedString;
    description: LocalizedString;
    isLibreSoftware: boolean | null;
};

const aggregateEnrichedSimilars = (rows: EnrichedSimilarRow[]): Record<number, SimilarSoftware[]> =>
    rows.reduce(
        (acc, row) => ({
            ...acc,
            [row.softwareId]: [
                ...(acc[row.softwareId] ?? []),
                {
                    externalId: row.externalId,
                    sourceSlug: row.sourceSlug,
                    name: row.name,
                    description: row.description,
                    isLibreSoftware: row.isLibreSoftware,
                    isInCatalogi:
                        row.linkedSoftwareId !== null &&
                        !!row.linkedSoftwareStatus &&
                        SHOWN_STATUS.includes(row.linkedSoftwareStatus.name),
                    softwareId: row.linkedSoftwareId ?? undefined
                }
            ]
        }),
        {} as Record<number, SimilarSoftware[]>
    );

// Scalar fields are nullable: `null` = "no override, let external sources drive the merged value".
// Arrays always carry the form value (union-merged downstream).
type UserInputWriteValues = {
    softwareId: number;
    nameOverride: string | null;
    description: string | LocalizedString | null;
    license: string | null;
    image: string | null;
    isLibreSoftware: boolean | null;
    url: string | null;
    codeRepositoryUrl: string | null;
    softwareHelp: string | null;
    latestVersion: { version: string | null; releaseDate: string | null } | null;
    keywords: string[];
    programmingLanguages: string[] | null;
    applicationCategories: string[];
    operatingSystems: Partial<Record<Os, boolean>>;
    runtimePlatforms: RuntimePlatform[];
};

// `externalId` is part of the primary key and can't be NULL, so we use `softwareId::text`
// as a stable sentinel that's unique per software within the `UserInput` source. Refresh/
// import jobs skip `kind='UserInput'` so this sentinel never gets fed to an external gateway.
const toUserInputRowValues = (v: UserInputWriteValues) => ({
    externalId: v.softwareId.toString(),
    sourceSlug: USER_INPUT_SOURCE_SLUG,
    softwareId: v.softwareId,
    authors: JSON.stringify([]),
    name: v.nameOverride === null ? null : JSON.stringify(v.nameOverride),
    description: v.description === null ? null : JSON.stringify(v.description),
    isLibreSoftware: v.isLibreSoftware,
    image: v.image,
    url: v.url,
    codeRepositoryUrl: v.codeRepositoryUrl,
    softwareHelp: v.softwareHelp,
    license: v.license,
    latestVersion: v.latestVersion ? JSON.stringify(v.latestVersion) : null,
    keywords: JSON.stringify(v.keywords),
    programmingLanguages: v.programmingLanguages ? JSON.stringify(v.programmingLanguages) : null,
    applicationCategories: JSON.stringify(v.applicationCategories),
    operatingSystems: JSON.stringify(v.operatingSystems),
    runtimePlatforms: JSON.stringify(v.runtimePlatforms),
    lastDataFetchAt: new Date()
});

const toSlugRowValues = (params: { values: UserInputWriteValues; sourceSlug: string; externalId: string }) => ({
    ...toUserInputRowValues(params.values),
    externalId: params.externalId,
    sourceSlug: params.sourceSlug,
    lastDataFetchAt: null
});

const buildUserInputWriteValues = (
    softwareId: number,
    software: {
        name: string;
        nameOverride: string | null;
        description: LocalizedString | null;
        license: string | null;
        image: string | null;
        isLibreSoftware: boolean | null;
        url: string | null;
        codeRepositoryUrl: string | null;
        softwareHelp: string | null;
        latestVersion: { version: string | null; releaseDate: string | null } | null;
        keywords: string[];
        programmingLanguages?: string[] | null;
        applicationCategories: string[];
        operatingSystems: Partial<Record<Os, boolean>>;
        runtimePlatforms: RuntimePlatform[];
    }
): UserInputWriteValues => {
    return {
        softwareId,
        nameOverride: software.nameOverride,
        description: software.description,
        license: software.license,
        image: software.image,
        isLibreSoftware: software.isLibreSoftware,
        url: software.url,
        codeRepositoryUrl: software.codeRepositoryUrl,
        softwareHelp: software.softwareHelp,
        latestVersion: software.latestVersion,
        keywords: software.keywords,
        programmingLanguages: software.programmingLanguages ?? null,
        applicationCategories: software.applicationCategories,
        operatingSystems: software.operatingSystems,
        runtimePlatforms: software.runtimePlatforms
    };
};

export const createPgSoftwareRepository = (db: Kysely<Database>): SoftwareRepository => {
    return {
        getFullList: async (): Promise<SoftwareInList[]> => {
            const [softwareRows, userCountRows, referentCountRows, enrichedSimilarRows, externalRows] =
                await Promise.all([
                    db
                        .selectFrom("softwares")
                        .selectAll()
                        .where(sql`status ->> 'name'`, "in", SHOWN_STATUS)
                        .orderBy("name", "asc")
                        .execute(),

                    db
                        .selectFrom("software_users")
                        .innerJoin("users", "users.id", "software_users.userId")
                        .select([
                            "software_users.softwareId",
                            "users.organization",
                            sql<string>`'userCount'`.as("countType"),
                            ({ fn }) => fn.countAll<string>().as("count")
                        ])
                        .groupBy(["software_users.softwareId", "users.organization"])
                        .execute(),

                    db
                        .selectFrom("software_referents")
                        .innerJoin("users", "users.id", "software_referents.userId")
                        .select([
                            "software_referents.softwareId",
                            "users.organization",
                            sql<string>`'referentCount'`.as("countType"),
                            ({ fn }) => fn.countAll<string>().as("count")
                        ])
                        .groupBy(["software_referents.softwareId", "users.organization"])
                        .execute(),

                    db
                        .selectFrom("softwares__similar_software_external_datas as sim")
                        .innerJoin("software_external_datas as ext", join =>
                            join
                                .onRef("ext.externalId", "=", "sim.similarExternalId")
                                .onRef("ext.sourceSlug", "=", "sim.sourceSlug")
                        )
                        .leftJoin("softwares as linkedSoft", "linkedSoft.id", "ext.softwareId")
                        .select([
                            "sim.softwareId",
                            "ext.externalId",
                            "ext.sourceSlug",
                            "ext.softwareId as linkedSoftwareId",
                            "linkedSoft.status as linkedSoftwareStatus",
                            "ext.name",
                            "ext.description",
                            "ext.isLibreSoftware"
                        ])
                        .execute(),

                    db
                        .selectFrom("software_external_datas as ext")
                        .selectAll("ext")
                        .innerJoin("sources as s", "s.slug", "ext.sourceSlug")
                        .innerJoin("source_categories as sc", "sc.category", "s.category")
                        .select([
                            "s.kind",
                            "sc.priority",
                            "s.url as sourceUrl",
                            "s.slug",
                            "s.isActive as isSourceActive"
                        ])
                        .where("ext.softwareId", "is not", null)
                        .orderBy("ext.softwareId", "asc")
                        // Data of an inactive source is kept but no longer refreshed: it ranks last.
                        .orderBy("s.isActive", "desc")
                        .orderBy("sc.priority", "asc")
                        .execute()
                ]);

            const externalBySoftwareId = externalRows.reduce(
                (acc, row) => ({
                    ...acc,
                    [row.softwareId!]: [...(acc[row.softwareId!] ?? []), transformNullToUndefined(row)]
                }),
                {} as Record<number, PopulatedExternalData[]>
            );

            const externalDataRecord = Object.entries(externalBySoftwareId).reduce(
                (acc, [softwareId, items]) => {
                    const merged = mergeExternalData(items);
                    return merged ? { ...acc, [softwareId]: merged } : acc;
                },
                {} as Record<number, DatabaseDataType.SoftwareExternalDataRow>
            );

            const allCountRows: CountRow[] = [
                ...userCountRows.map(r => ({ ...r, countType: "userCount" })),
                ...referentCountRows.map(r => ({ ...r, countType: "referentCount" }))
            ];
            const countsMap = aggregateCounts(allCountRows);

            const similarMap = aggregateEnrichedSimilars(enrichedSimilarRows as EnrichedSimilarRow[]);

            return softwareRows.map(software => {
                const extData = externalDataRecord[software.id];
                const resolvedLatestVersion = extData?.latestVersion;
                return {
                    id: software.id,
                    name: software.name,
                    description: resolveLocalizedField(extData?.description, ""),
                    image: extData?.image ?? undefined,
                    latestVersion: resolvedLatestVersion
                        ? {
                              version: resolvedLatestVersion.version ?? undefined,
                              releaseDate:
                                  resolvedLatestVersion.releaseDate ??
                                  (extData?.dateCreated ? extData.dateCreated.toISOString().slice(0, 10) : undefined)
                          }
                        : undefined,
                    addedTime: software.addedTime,
                    updateTime: software.updateTime,
                    applicationCategories: extData?.applicationCategories ?? [],
                    keywords: extData?.keywords ?? [],
                    operatingSystems: (extData?.operatingSystems ?? {}) as Partial<Record<Os, boolean>>,
                    runtimePlatforms: (extData?.runtimePlatforms ?? []) as RuntimePlatform[],
                    customAttributes: software.customAttributes ?? undefined,
                    protections: toProtectionsData(software.protections),
                    programmingLanguages: extData?.programmingLanguages ?? [],
                    authors: extData?.authors ?? [],
                    userAndReferentCountByOrganization: countsMap[software.id] ?? {},
                    similarSoftwares: similarMap[software.id] ?? []
                };
            });
        },
        getPublicList: async (): Promise<Software[]> => {
            const [softwareRows, userCountRows, referentCountRows, enrichedSimilarRows, externalRows] =
                await Promise.all([
                    db.selectFrom("softwares").selectAll().orderBy("name", "asc").execute(),

                    db
                        .selectFrom("software_users")
                        .innerJoin("users", "users.id", "software_users.userId")
                        .select([
                            "software_users.softwareId",
                            "users.organization",
                            sql<string>`'userCount'`.as("countType"),
                            ({ fn }) => fn.countAll<string>().as("count")
                        ])
                        .groupBy(["software_users.softwareId", "users.organization"])
                        .execute(),

                    db
                        .selectFrom("software_referents")
                        .innerJoin("users", "users.id", "software_referents.userId")
                        .select([
                            "software_referents.softwareId",
                            "users.organization",
                            sql<string>`'referentCount'`.as("countType"),
                            ({ fn }) => fn.countAll<string>().as("count")
                        ])
                        .groupBy(["software_referents.softwareId", "users.organization"])
                        .execute(),

                    db
                        .selectFrom("softwares__similar_software_external_datas as sim")
                        .innerJoin("software_external_datas as ext", join =>
                            join
                                .onRef("ext.externalId", "=", "sim.similarExternalId")
                                .onRef("ext.sourceSlug", "=", "sim.sourceSlug")
                        )
                        .leftJoin("softwares as linkedSoft", "linkedSoft.id", "ext.softwareId")
                        .select([
                            "sim.softwareId",
                            "ext.externalId",
                            "ext.sourceSlug",
                            "ext.softwareId as linkedSoftwareId",
                            "linkedSoft.status as linkedSoftwareStatus",
                            "ext.name",
                            "ext.description",
                            "ext.isLibreSoftware"
                        ])
                        .execute(),

                    db
                        .selectFrom("software_external_datas as ext")
                        .selectAll("ext")
                        .innerJoin("sources as s", "s.slug", "ext.sourceSlug")
                        .innerJoin("source_categories as sc", "sc.category", "s.category")
                        .select([
                            "s.kind",
                            "sc.priority",
                            "s.url as sourceUrl",
                            "s.slug",
                            "s.isActive as isSourceActive"
                        ])
                        .where("ext.softwareId", "is not", null)
                        .orderBy("ext.softwareId", "asc")
                        // Data of an inactive source is kept but no longer refreshed: it ranks last.
                        .orderBy("s.isActive", "desc")
                        .orderBy("sc.priority", "asc")
                        .execute()
                ]);

            const externalBySoftwareId = externalRows.reduce(
                (acc, row) => ({
                    ...acc,
                    [row.softwareId!]: [...(acc[row.softwareId!] ?? []), transformNullToUndefined(row)]
                }),
                {} as Record<number, PopulatedExternalData[]>
            );

            const externalDataRecord = Object.entries(externalBySoftwareId).reduce(
                (acc, [softwareId, items]) => {
                    const merged = mergeExternalData(items);
                    return merged ? { ...acc, [softwareId]: merged } : acc;
                },
                {} as Record<number, DatabaseDataType.SoftwareExternalDataRow>
            );

            const allCountRows: CountRow[] = [
                ...userCountRows.map(r => ({ ...r, countType: "userCount" })),
                ...referentCountRows.map(r => ({ ...r, countType: "referentCount" }))
            ];
            const countsMap = aggregateCounts(allCountRows);
            const similarMap = aggregateEnrichedSimilars(enrichedSimilarRows as EnrichedSimilarRow[]);

            const identitySourceBySoftwareId: Record<number, PopulatedExternalData | undefined> = {};
            for (const [softwareId, rows] of Object.entries(externalBySoftwareId)) {
                identitySourceBySoftwareId[Number(softwareId)] = rows.find(
                    row => row.sourceSlug !== USER_INPUT_SOURCE_SLUG
                );
            }

            return softwareRows.map(softwareRow => {
                const extData = externalDataRecord[softwareRow.id];
                const resolvedLatestVersion = extData?.latestVersion;
                const externalIdentitySource = identitySourceBySoftwareId[softwareRow.id];

                return {
                    id: softwareRow.id,
                    name: softwareRow.name,
                    description: resolveLocalizedField(extData?.description, ""),
                    image: extData?.image ?? undefined,
                    latestVersion: resolvedLatestVersion
                        ? {
                              version: resolvedLatestVersion.version ?? undefined,
                              releaseDate:
                                  resolvedLatestVersion.releaseDate ??
                                  (extData?.dateCreated ? extData.dateCreated.toISOString().slice(0, 10) : undefined)
                          }
                        : undefined,
                    addedTime: softwareRow.addedTime,
                    updateTime: softwareRow.updateTime,
                    applicationCategories: extData?.applicationCategories ?? [],
                    customAttributes: softwareRow.customAttributes ?? undefined,
                    protections: toProtectionsData(softwareRow.protections),
                    userAndReferentCountByOrganization: countsMap[softwareRow.id] ?? {},
                    authors: extData?.authors ?? [],
                    url: extData?.url ?? undefined,
                    codeRepositoryUrl: extData?.codeRepositoryUrl ?? undefined,
                    softwareHelp: extData?.softwareHelp ?? undefined,
                    license: extData?.license ?? "",
                    status: softwareRow.status,
                    statusHistory: softwareRow.statusHistory ?? [],
                    externalId: externalIdentitySource?.externalId,
                    sourceSlug: externalIdentitySource?.sourceSlug,
                    operatingSystems: (extData?.operatingSystems ?? {}) as Partial<Record<Os, boolean>>,
                    runtimePlatforms: (extData?.runtimePlatforms ?? []) as RuntimePlatform[],
                    similarSoftwares: similarMap[softwareRow.id] ?? [],
                    keywords: extData?.keywords ?? [],
                    programmingLanguages: extData?.programmingLanguages ?? [],
                    providers: extData?.providers ?? [],
                    referencePublications: extData?.referencePublications ?? [],
                    identifiers:
                        extData?.identifiers && extData.identifiers.length > 0 ? extData.identifiers : undefined,
                    repoMetadata: extData?.repoMetadata,
                    isLibreSoftware: extData?.isLibreSoftware ?? undefined
                };
            });
        },
        getDetails: async (softwareId: number): Promise<SoftwareDetail | undefined> => {
            const [softwareRow, externalDataRows, userCounts, referentCounts, similarSoftwareRows] = await Promise.all([
                db.selectFrom("softwares").selectAll().where("id", "=", softwareId).executeTakeFirst(),

                db
                    .selectFrom("software_external_datas as ext")
                    .selectAll("ext")
                    .innerJoin("sources as s", "s.slug", "ext.sourceSlug")
                    .innerJoin("source_categories as sc", "sc.category", "s.category")
                    .select(["s.kind", "sc.priority", "s.url as sourceUrl", "s.slug", "s.isActive as isSourceActive"])
                    .where("ext.softwareId", "=", softwareId)
                    // Data of an inactive source is kept but no longer refreshed: it ranks last.
                    .orderBy("s.isActive", "desc")
                    .orderBy("sc.priority", "asc")
                    .execute(),

                db
                    .selectFrom("software_users")
                    .innerJoin("users", "users.id", "software_users.userId")
                    .select(["users.organization", ({ fn }) => fn.countAll<string>().as("count")])
                    .where("software_users.softwareId", "=", softwareId)
                    .groupBy("users.organization")
                    .execute(),

                db
                    .selectFrom("software_referents")
                    .innerJoin("users", "users.id", "software_referents.userId")
                    .select(["users.organization", ({ fn }) => fn.countAll<string>().as("count")])
                    .where("software_referents.softwareId", "=", softwareId)
                    .groupBy("users.organization")
                    .execute(),

                db
                    .selectFrom("softwares__similar_software_external_datas as sim")
                    .innerJoin("software_external_datas as ext", join =>
                        join
                            .onRef("ext.externalId", "=", "sim.similarExternalId")
                            .onRef("ext.sourceSlug", "=", "sim.sourceSlug")
                    )
                    .leftJoin("softwares as linkedSoft", "linkedSoft.id", "ext.softwareId")
                    .select([
                        "ext.externalId",
                        "ext.sourceSlug",
                        "ext.softwareId as linkedSoftwareId",
                        "linkedSoft.name as linkedSoftwareName",
                        "linkedSoft.status as linkedSoftwareStatus",
                        "ext.name",
                        "ext.description",
                        "ext.isLibreSoftware"
                    ])
                    .where("sim.softwareId", "=", softwareId)
                    .execute()
            ]);

            if (!softwareRow) return undefined;

            // `externalDataRows` is already sorted by the query: active sources first, then priority ASC.
            const populatedExternalRows = externalDataRows.map(row => transformNullToUndefined(row));
            const extData = mergeExternalData(populatedExternalRows);
            // One row per source category (enforced in DB), so no duplicate source column.
            const dataBySource: SoftwareSourceData[] = populatedExternalRows.map(toSoftwareSourceData);

            const userAndReferentCountByOrganization = [
                ...userCounts.map(r => ({ ...r, countType: "userCount" as const })),
                ...referentCounts.map(r => ({ ...r, countType: "referentCount" as const }))
            ].reduce(
                (acc, row) => {
                    const org = row.organization ?? "NO_ORGANIZATION";
                    const existing = acc[org] ?? { userCount: 0, referentCount: 0 };
                    return { ...acc, [org]: { ...existing, [row.countType]: parseInt(row.count) } };
                },
                {} as Record<string, { userCount: number; referentCount: number }>
            );

            const similarSoftwares: SimilarSoftware[] = similarSoftwareRows.map(row => ({
                externalId: row.externalId,
                sourceSlug: row.sourceSlug,
                name: row.name ?? {},
                description: row.description ?? {},
                isLibreSoftware: row.isLibreSoftware,
                isInCatalogi:
                    row.linkedSoftwareId !== null &&
                    !!row.linkedSoftwareStatus &&
                    SHOWN_STATUS.includes(row.linkedSoftwareStatus.name),
                softwareId: row.linkedSoftwareId ?? undefined
            }));

            const resolvedLatestVersion = extData?.latestVersion;
            // Identity fields (externalId/sourceSlug) must come from a real external source —
            // the UserInput row's sentinel externalId would otherwise leak into the response.
            const externalIdentitySource = populatedExternalRows.find(row => row.sourceSlug !== USER_INPUT_SOURCE_SLUG);

            return {
                id: softwareRow.id,
                name: softwareRow.name,
                description: resolveLocalizedField(extData?.description, ""),
                image: extData?.image ?? undefined,
                latestVersion: resolvedLatestVersion
                    ? {
                          version: resolvedLatestVersion.version ?? undefined,
                          releaseDate:
                              resolvedLatestVersion.releaseDate ??
                              (extData?.dateCreated ? extData.dateCreated.toISOString().slice(0, 10) : undefined)
                      }
                    : undefined,
                addedTime: softwareRow.addedTime,
                updateTime: softwareRow.updateTime,
                status: softwareRow.status,
                statusHistory: softwareRow.statusHistory ?? [],
                applicationCategories: extData?.applicationCategories ?? [],
                customAttributes: softwareRow.customAttributes ?? undefined,
                protections: toProtectionsData(softwareRow.protections),
                userAndReferentCountByOrganization,
                authors: extData?.authors ?? [],
                url: extData?.url ?? undefined,
                codeRepositoryUrl: extData?.codeRepositoryUrl ?? undefined,
                softwareHelp: extData?.softwareHelp ?? undefined,
                license: extData?.license ?? "",
                externalId: externalIdentitySource?.externalId,
                sourceSlug: externalIdentitySource?.sourceSlug,
                operatingSystems: (extData?.operatingSystems ?? {}) as Partial<Record<Os, boolean>>,
                runtimePlatforms: (extData?.runtimePlatforms ?? []) as RuntimePlatform[],
                similarSoftwares,
                keywords: extData?.keywords ?? [],
                programmingLanguages: extData?.programmingLanguages ?? [],
                providers: extData?.providers ?? [],
                referencePublications: extData?.referencePublications ?? [],
                identifiers: extData?.identifiers && extData.identifiers.length > 0 ? extData.identifiers : undefined,
                repoMetadata: extData?.repoMetadata,
                isLibreSoftware: extData?.isLibreSoftware ?? undefined,
                dataBySource
            };
        },
        getBySoftwareId: async (softwareId: number) => {
            const row = await db.selectFrom("softwares").selectAll().where("id", "=", softwareId).executeTakeFirst();
            if (!row) return;
            return stripNullOrUndefinedValues(row);
        },
        getByName: async ({ softwareName }) => {
            const row = await db
                .selectFrom("softwares")
                .selectAll()
                .where("name", "=", softwareName)
                .executeTakeFirst();
            return row ? stripNullOrUndefinedValues(row) : row;
        },
        create: async ({ software, sourceSlug, externalId }) => {
            const {
                name,
                addedTime,
                isStillInObservation,
                status,
                customAttributes,
                protections,
                addedByUserId,
                statusHistory
            } = software;

            const now = new Date().toISOString();

            const statusValid: Status = status ?? {
                name: DEFAULT_APP_STATUS,
                changed: {
                    time: now,
                    changedByUserId: addedByUserId
                }
            };

            return db.transaction().execute(async trx => {
                const { softwareId } = await trx
                    .insertInto("softwares")
                    .values({
                        name,
                        addedTime,
                        updateTime: now,
                        status: JSON.stringify(statusValid),
                        statusHistory: JSON.stringify(statusHistory ?? []),
                        isStillInObservation,
                        customAttributes: JSON.stringify(customAttributes),
                        protections: JSON.stringify(protections),
                        addedByUserId
                    })
                    .returning("id as softwareId")
                    .executeTakeFirstOrThrow();

                if (sourceSlug && externalId) {
                    await trx
                        .insertInto("software_external_datas")
                        .values(
                            toSlugRowValues({
                                values: buildUserInputWriteValues(softwareId, software),
                                sourceSlug,
                                externalId
                            })
                        )
                        .execute();
                } else {
                    await trx
                        .insertInto("software_external_datas")
                        .values(toUserInputRowValues(buildUserInputWriteValues(softwareId, software)))
                        .execute();
                }

                return softwareId;
            });
        },
        update: async ({ software, softwareId }) => {
            const { name, status, customAttributes, protections, addedByUserId } = software;

            const now = new Date().toISOString();
            await db.transaction().execute(async trx => {
                await trx
                    .updateTable("softwares")
                    .set({
                        name,
                        status: JSON.stringify(status),
                        updateTime: now,
                        isStillInObservation: false,
                        customAttributes: JSON.stringify(customAttributes),
                        protections: JSON.stringify(protections),
                        addedByUserId
                    })
                    .where("id", "=", softwareId)
                    .execute();

                const userInputValues = toUserInputRowValues(buildUserInputWriteValues(softwareId, software));
                const {
                    externalId: _externalId,
                    sourceSlug: _sourceSlug,
                    softwareId: _softwareId,
                    ...updateSet
                } = userInputValues;

                await trx
                    .insertInto("software_external_datas")
                    .values(userInputValues)
                    .onConflict(oc => oc.columns(["externalId", "sourceSlug"]).doUpdateSet(updateSet))
                    .execute();
            });
        },
        getSoftwareIdByExternalIdAndSlug: async ({ externalId, sourceSlug, ignoreCase = false }) => {
            const result = await db
                .selectFrom("software_external_datas")
                .select("softwareId")
                .where("sourceSlug", "=", sourceSlug)
                .where(eb =>
                    ignoreCase
                        ? eb(sql<string>`lower(${eb.ref("externalId")})`, "=", externalId.toLowerCase())
                        : eb("externalId", "=", externalId)
                )
                .where("softwareId", "is not", null)
                .orderBy("softwareId")
                .executeTakeFirst();
            return result?.softwareId ?? undefined;
        },
        getAllSillSoftwareExternalIds: async sourceSlug =>
            db
                .selectFrom("software_external_datas")
                .select("externalId")
                .where("sourceSlug", "=", sourceSlug)
                .execute()
                .then(rows => rows.map(row => row.externalId!)),

        countAddedByUser: async ({ userId }) => {
            const { count } = await db
                .selectFrom("softwares")
                .select(qb => qb.fn.countAll<string>().as("count"))
                .where("addedByUserId", "=", userId)
                .executeTakeFirstOrThrow();
            return +count;
        },
        changeCatalogStatus: async ({ softwareId, statusName, reason, time, changedByUserId, recommendedVersion }) => {
            const row = await db
                .selectFrom("softwares")
                .select(["customAttributes", "status", "statusHistory"])
                .where("id", "=", softwareId)
                .executeTakeFirstOrThrow();

            const history = row.statusHistory ?? [];

            if (row.status.name !== statusName) {
                history.push(row.status);
            }

            const newStatus = {
                name: statusName,
                changed: {
                    reason,
                    time,
                    lastRecommendedVersion: recommendedVersion,
                    changedByUserId
                }
            };

            await db
                .updateTable("softwares")
                .set({
                    status: JSON.stringify(newStatus),
                    statusHistory: JSON.stringify(history)
                })
                .where("id", "=", softwareId)
                .executeTakeFirstOrThrow();

            return newStatus;
        },
        saveSimilarSoftwares: async params => {
            const dataToInsert = params.flatMap(({ softwareId, softwareExternalDataItems }) => {
                return softwareExternalDataItems.map(softwareExternalData => ({
                    ...softwareExternalData,
                    softwareId
                }));
            });

            if (dataToInsert.length > 0) {
                await db
                    .insertInto("software_external_datas")
                    .values(
                        dataToInsert.map(({ externalId, sourceSlug, name, description, isLibreSoftware }) => ({
                            externalId,
                            sourceSlug,
                            name: JSON.stringify(name),
                            description: JSON.stringify(description),
                            isLibreSoftware: isLibreSoftware ?? null,
                            authors: JSON.stringify([])
                        }))
                    )
                    .onConflict(oc => oc.doNothing())
                    .execute();
            }

            await db.transaction().execute(async trx => {
                await trx
                    .deleteFrom("softwares__similar_software_external_datas")
                    .where(
                        "softwareId",
                        "in",
                        params.map(({ softwareId }) => softwareId)
                    )
                    .execute();

                if (dataToInsert.length > 0) {
                    await trx
                        .insertInto("softwares__similar_software_external_datas")
                        .values(
                            dataToInsert.map(({ externalId, sourceSlug, softwareId }) => ({
                                softwareId,
                                similarExternalId: externalId,
                                sourceSlug
                            }))
                        )
                        .onConflict(oc => oc.columns(["softwareId", "sourceSlug", "similarExternalId"]).doNothing())
                        .execute();
                }
            });
        },
        getSimilarSoftwareExternalDataPks: async ({ softwareId }) => {
            const similarIds = await db
                .selectFrom("softwares__similar_software_external_datas as similar")
                .innerJoin("software_external_datas as ext", "ext.externalId", "similar.similarExternalId")
                .select(["ext.softwareId", "ext.externalId", "ext.sourceSlug"])
                .where("similar.softwareId", "=", softwareId)
                .execute();

            return similarIds.map(({ externalId, sourceSlug, softwareId }) => ({
                externalId,
                sourceSlug,
                softwareId: softwareId ?? undefined
            }));
        },
        // Alternative index
        getSoftwareIdsByAuthors: async ({ search }) => {
            type ResultQ = {
                softwareId: number | null;
                authors: SchemaOrganization | SchemaPerson;
            }[];
            type ResultFunction = {
                authors: SchemaOrganization | SchemaPerson;
                softwareIds: number[];
            };
            const resultQuery = await db
                .selectFrom("software_external_datas")
                .select([
                    "software_external_datas.softwareId as softwareId",
                    sql<
                        SchemaOrganization | SchemaPerson
                    >`jsonb_array_elements("software_external_datas"."authors")`.as("authors")
                ])
                .execute();

            const result: ResultFunction[] = [];

            while (resultQuery.length !== 0) {
                let personA: ResultFunction = {
                    authors: resultQuery[0].authors,
                    softwareIds: [Number(resultQuery[0].softwareId)]
                };
                resultQuery.splice(0, 1);

                if (personA.authors["@type"] === "Person") {
                    resultQuery.reduce(
                        (
                            acc: ResultQ,
                            val: { softwareId: number | null; authors: SchemaOrganization | SchemaPerson },
                            index: number
                        ) => {
                            if (val.authors["@type"] === "Person" && personA.authors["@type"] === "Person") {
                                if (isSamePerson(val.authors, personA.authors)) {
                                    personA.authors = mergePersons(personA.authors, val.authors);
                                    personA.softwareIds.push(Number(val.softwareId));
                                    resultQuery.splice(index, 1);
                                }
                                return acc;
                            }
                            // If Orga or not the same
                            acc.push(val);
                            return acc;
                        },
                        []
                    );
                }

                result.push(personA);
            }

            if (search) {
                if (search.name) {
                    const searchCrit = search.name;
                    result.filter(row => row.authors.name.includes(searchCrit));
                }
                if (search.identifier) {
                    const searchCritValue = search.identifier.value;
                    if (search.identifier.key) {
                        const searchCritKey = search.identifier.key;
                        result.filter(row =>
                            row.authors.identifiers?.some(
                                id =>
                                    id.subjectOf?.additionalType?.includes(searchCritKey) &&
                                    id.value.includes(searchCritValue)
                            )
                        );
                    } else {
                        result.filter(row => row.authors.identifiers?.some(id => id.value.includes(searchCritValue)));
                    }
                }
            }

            return result.map(row => {
                return {
                    ...row.authors,
                    producer: row.softwareIds.map(a => a.toString())
                };
            });
        },
        getSoftwareIdsByOrganisation: async ({ search }) => {
            type OrganizationRow = {
                organization: SchemaOrganization;
                softwareId: number | null;
            };

            const test = sql<OrganizationRow>`WITH RECURSIVE FlattenedOrganizations AS (
    -- Base case: Select the root affiliations
    SELECT
        jsonb_array_elements(author->'affiliations') AS orga,
        software_external_datas."softwareId" AS "softwareId"
    FROM
        software_external_datas,
        jsonb_array_elements(software_external_datas.authors) AS author
    WHERE
        software_external_datas."softwareId" IS NOT NULL
        UNION ALL

    -- Recursive case: Select parent organizations
    SELECT
        jsonb_array_elements(fo.orga->'parentOrganizations') AS orga,
        fo."softwareId"
    FROM
        FlattenedOrganizations AS fo
    WHERE
        fo.orga->'parentOrganizations' IS NOT NULL
)

SELECT DISTINCT
    orga AS organization,
    "softwareId"
FROM
    FlattenedOrganizations;`;

            const resultQuery = await test.execute(db);
            const resultArray = resultQuery.rows;

            // First innocent iteration
            const resultMap: Map<string, SchemaOrganization> = resultArray.reduce((map, org) => {
                if (org.softwareId === null) return map;
                const actual = { ...org.organization, producer: [org.softwareId.toString()] };
                const saved = map.get(org.organization.name);
                if (!saved) {
                    map.set(org.organization.name, actual);
                } else {
                    const toSet = mergeOrganizations(saved, actual);

                    map.set(org.organization.name, toSet);
                }
                return map;
            }, new Map());

            // Second
            const keys = Array.from(resultMap.keys());
            const deduplicatedResultMap = new Map<string, SchemaOrganization>();

            for (let i = 0; i < keys.length; i++) {
                const currentKey = keys[i];
                const currentOrg = resultMap.get(currentKey)!;

                let isDuplicate = false;

                for (const [existingKey, existingOrg] of deduplicatedResultMap) {
                    if (isSameOrganization(currentOrg, existingOrg)) {
                        const mergedOrg = mergeOrganizations(existingOrg, currentOrg);
                        deduplicatedResultMap.set(existingKey, mergedOrg);
                        isDuplicate = true;
                        break;
                    }
                }

                if (!isDuplicate) {
                    deduplicatedResultMap.set(currentKey, currentOrg);
                }
            }

            let sortedArray = Array.from(deduplicatedResultMap.values());

            if (search) {
                if (search.name) {
                    const searchCrit = search.name;
                    sortedArray = sortedArray.filter(row => row.name.toLowerCase().includes(searchCrit.toLowerCase()));
                }
                if (search.identifier) {
                    const searchCritValue = search.identifier.value;
                    if (search.identifier.key) {
                        const searchCritKey = search.identifier.key;
                        sortedArray = sortedArray.filter(row =>
                            row.identifiers?.some(
                                id =>
                                    id.subjectOf?.additionalType?.includes(searchCritKey) &&
                                    id.value.includes(searchCritValue)
                            )
                        );
                    } else {
                        sortedArray = sortedArray.filter(row =>
                            row.identifiers?.some(id => id.value.includes(searchCritValue))
                        );
                    }
                }
            }

            return sortedArray;
        }
    };
};

export type UserAndReferentCountByOrganizationBySoftwareId = Record<
    string,
    Record<string, { userCount: number; referentCount: number }>
>;
