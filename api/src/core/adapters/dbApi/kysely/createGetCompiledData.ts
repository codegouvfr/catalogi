// SPDX-FileCopyrightText: 2021-2026 DINUM <floss@numerique.gouv.fr>
// SPDX-FileCopyrightText: 2024-2026 Université Grenoble Alpes
// SPDX-License-Identifier: MIT

import { Kysely } from "kysely";
import { CompiledData } from "../../../ports/CompileData";
import { PopulatedExternalData } from "../../../ports/DbApiV2";
import type { Os, RuntimePlatform } from "../../../types";
import { Database, DROPPED_STATUS } from "./kysely.database";
import { isNotNull, transformNullToUndefined } from "./kysely.utils";
import { mergeExternalData } from "./mergeExternalData";
import { toCategoryName } from "./createPgSoftwareRepository";

export const createGetCompiledData = (db: Kysely<Database>) => async (): Promise<CompiledData<"private">> => {
    console.time("agentById query");
    const agentById: Record<
        number,
        { email: string; organization: string; about: string | undefined; isPublic: boolean }
    > = await db
        .selectFrom("users")
        .selectAll()
        .execute()
        .then(users => users.reduce((acc, user) => ({ ...acc, [user.id]: user }), {}));
    console.timeEnd("agentById query");

    console.time("externalData query");
    const externalDataRows = await db
        .selectFrom("software_external_datas as ext")
        .selectAll("ext")
        .innerJoin("sources as src", "src.slug", "ext.sourceSlug")
        .innerJoin("source_categories as sc", "sc.category", "src.category")
        .select(["src.kind", "sc.priority", "src.url as sourceUrl", "src.slug"])
        .where("ext.softwareId", "is not", null)
        .orderBy("ext.softwareId", "asc")
        .orderBy("sc.priority", "asc")
        .execute();

    const externalDataBySoftwareId = externalDataRows.reduce(
        (acc, row) => ({
            ...acc,
            [row.softwareId!]: [...(acc[row.softwareId!] ?? []), transformNullToUndefined(row)]
        }),
        {} as Record<number, PopulatedExternalData[]>
    );
    console.timeEnd("externalData query");

    const categoryNamesBySoftwareId = await db
        .selectFrom("softwares__software_categories as link")
        .innerJoin("software_categories as category", "category.id", "link.categoryId")
        .select(["link.softwareId", "category.label"])
        .orderBy("category.displayOrder", "asc")
        .orderBy("category.id", "asc")
        .execute()
        .then(rows =>
            rows.reduce(
                (acc, { softwareId, label }) => ({
                    ...acc,
                    [softwareId]: [...(acc[softwareId] ?? []), toCategoryName(label)]
                }),
                {} as Record<number, string[]>
            )
        );

    console.time("softwares query");
    const compliedSoftwares = await db
        .selectFrom("softwares as s")
        .leftJoin("software_referents as referents", "s.id", "referents.softwareId")
        .leftJoin("software_users", "s.id", "software_users.softwareId")
        .leftJoin("instances", "s.id", "instances.mainSoftwareSillId")
        .leftJoin(
            "softwares__similar_software_external_datas",
            "softwares__similar_software_external_datas.softwareId",
            "s.id"
        )
        .leftJoin(
            "software_external_datas as similarExt",
            "softwares__similar_software_external_datas.similarExternalId",
            "similarExt.externalId"
        )
        .groupBy(["s.id"])
        .select([
            "s.id",
            "s.addedByUserId",
            "s.status",
            "s.customAttributes",
            "s.isStillInObservation",
            "s.name",
            "s.addedTime",
            "s.updateTime",
            ({ fn }) => fn.jsonAgg("similarExt").distinct().as("similarExternalSoftwares"),
            ({ fn }) => fn.jsonAgg("software_users").distinct().as("users"),
            ({ fn }) => fn.jsonAgg("referents").distinct().as("referents"),
            ({ fn }) => fn.jsonAgg("instances").distinct().as("instances")
        ])
        .execute()
        .then(results => {
            console.timeEnd("softwares query");
            console.time("software processing");
            const processedSoftwares = results.map(
                ({
                    id,
                    addedByUserId,
                    similarExternalSoftwares,
                    status,
                    customAttributes,
                    users,
                    referents,
                    instances,
                    updateTime,
                    addedTime,
                    name,
                    isStillInObservation
                }): CompiledData.Software<"private"> => {
                    const softwareExternalData = mergeExternalData(externalDataBySoftwareId[id] ?? []);
                    const publicationTime = softwareExternalData?.latestVersion?.releaseDate
                        ? new Date(softwareExternalData.latestVersion.releaseDate).getTime()
                        : softwareExternalData?.dateCreated?.valueOf();
                    const version =
                        softwareExternalData?.latestVersion?.version && publicationTime !== undefined
                            ? {
                                  semVer: softwareExternalData.latestVersion.version,
                                  publicationTime
                              }
                            : undefined;

                    const description = softwareExternalData?.description;
                    const { changedByUserId, ...dereferencing } = status.changed;

                    return {
                        id,
                        name,
                        description:
                            description == null
                                ? ""
                                : typeof description === "string"
                                  ? description
                                  : ((description as Record<string, string>)?.fr ?? ""),
                        referencedSinceTime: new Date(addedTime).getTime(),
                        updateTime: new Date(updateTime).getTime(),
                        isStillInObservation,
                        license: softwareExternalData?.license ?? "",
                        image: softwareExternalData?.image ?? undefined,
                        keywords: softwareExternalData?.keywords ?? [],
                        categories: categoryNamesBySoftwareId[id] ?? [],
                        operatingSystems: (softwareExternalData?.operatingSystems ?? {}) as Partial<
                            Record<Os, boolean>
                        >,
                        runtimePlatforms: (softwareExternalData?.runtimePlatforms ?? []) as RuntimePlatform[],
                        customAttributes,
                        addedByUserEmail: agentById[addedByUserId].email,
                        softwareExternalData: softwareExternalData ?? undefined,
                        latestVersion: version,
                        dereferencing: DROPPED_STATUS.includes(status.name) ? dereferencing : undefined,
                        serviceProviders: softwareExternalData?.providers ?? [],
                        similarExternalSoftwares: (similarExternalSoftwares ?? [])
                            .filter(isNotNull)
                            .map(similar => ({
                                "externalId": similar.externalId!,
                                "sourceSlug": similar.sourceSlug!,
                                "name": similar.name!,
                                "description": similar.description!,
                                "isLibreSoftware": similar.isLibreSoftware!
                            }))
                            .sort((a, b) => a.externalId.localeCompare(b.externalId)),
                        users: users.filter(isNotNull).map(user => ({
                            ...(user as any),
                            organization: agentById[user.userId!]?.organization
                        })),
                        referents: referents.filter(isNotNull).map(referent => ({
                            ...(referent as any),
                            organization: agentById[referent.userId!]?.organization
                        })),
                        instances: (instances ?? []).filter(isNotNull).map(instance => ({
                            id: instance.id!,
                            organization: instance.organization!,
                            targetAudience: instance.targetAudience!,
                            publicUrl: instance.instanceUrl ?? undefined,
                            addedByUserEmail: agentById[instance.addedByUserId!].email,
                            otherWikidataSoftwares: []
                        }))
                    };
                }
            );
            console.timeEnd("software processing");
            return processedSoftwares;
        });

    console.log("numberOfCompiledSoftwares : ", compliedSoftwares.length);
    return compliedSoftwares;
};
