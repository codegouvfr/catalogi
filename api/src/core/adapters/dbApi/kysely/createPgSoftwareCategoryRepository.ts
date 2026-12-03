// SPDX-FileCopyrightText: 2021-2026 DINUM <floss@numerique.gouv.fr>
// SPDX-FileCopyrightText: 2024-2026 Université Grenoble Alpes
// SPDX-License-Identifier: MIT

import { Kysely } from "kysely";
import type { SoftwareCategoryFields, SoftwareCategoryRepository } from "../../../ports/DbApiV2";
import type { SoftwareCategory } from "../../../usecases/readWriteSillData";
import {
    InvalidSoftwareCategoryError,
    SoftwareCategoryNotFoundError,
    SoftwareCategorySlugTakenError
} from "../../../usecases/softwareCategories";
import { Database } from "./kysely.database";

const uniqueViolation = "23505";
const foreignKeyViolation = "23503";

const getPgErrorCode = (error: unknown): string | undefined =>
    typeof error === "object" && error !== null && "code" in error && typeof error.code === "string"
        ? error.code
        : undefined;

/** The use cases check the rules first: these only happen when another request changed the categories meanwhile. */
const translateFieldsErrors = (fields: SoftwareCategoryFields) => (error: unknown) => {
    const code = getPgErrorCode(error);
    if (code === uniqueViolation) throw new SoftwareCategorySlugTakenError(fields.slug);
    if (code === foreignKeyViolation && fields.parentId !== undefined) {
        throw new SoftwareCategoryNotFoundError(fields.parentId);
    }
    throw error;
};

const toRowValues = (fields: SoftwareCategoryFields) => ({
    slug: fields.slug,
    parentId: fields.parentId ?? null,
    label: JSON.stringify(fields.label),
    description: fields.description === undefined ? null : JSON.stringify(fields.description)
});

export const createPgSoftwareCategoryRepository = (db: Kysely<Database>): SoftwareCategoryRepository => ({
    getAll: async () =>
        db
            .selectFrom("software_categories")
            .select(["id", "slug", "parentId", "label", "description", "displayOrder"])
            .orderBy("displayOrder", "asc")
            .orderBy("id", "asc")
            .execute()
            .then(rows =>
                rows.map((row): SoftwareCategory => ({
                    id: row.id,
                    slug: row.slug,
                    parentId: row.parentId ?? undefined,
                    label: row.label,
                    description: row.description ?? undefined,
                    displayOrder: row.displayOrder
                }))
            ),
    countSoftwaresByCategoryId: async () => {
        const rows = await db
            .selectFrom("softwares__software_categories")
            .select(["categoryId", ({ fn }) => fn.countAll<string>().as("count")])
            .groupBy("categoryId")
            .execute();
        return Object.fromEntries(rows.map(({ categoryId, count }) => [categoryId, Number(count)]));
    },
    add: async ({ displayOrder, ...fields }) => {
        const { id } = await db
            .insertInto("software_categories")
            .values({ ...toRowValues(fields), displayOrder })
            .returning("id")
            .executeTakeFirstOrThrow()
            .catch(translateFieldsErrors(fields));
        return id;
    },
    update: async ({ id, displayOrder, ...fields }) => {
        await db
            .updateTable("software_categories")
            .set({ ...toRowValues(fields), displayOrder, updatedAt: new Date() })
            .where("id", "=", id)
            .execute()
            .catch(translateFieldsErrors(fields));
    },
    remove: async ({ id }) => {
        await db.deleteFrom("software_categories").where("id", "=", id).execute();
    },
    mergeInto: async ({ sourceId, targetId }) =>
        db
            .transaction()
            .execute(async trx => {
                await trx
                    .insertInto("softwares__software_categories")
                    .columns(["softwareId", "categoryId"])
                    .expression(eb =>
                        eb
                            .selectFrom("softwares__software_categories")
                            .select(["softwareId", eb.val(targetId).as("categoryId")])
                            .where("categoryId", "=", sourceId)
                    )
                    .onConflict(oc => oc.doNothing())
                    .execute();
                await trx.deleteFrom("software_categories").where("id", "=", sourceId).execute();
            })
            .catch(error => {
                if (getPgErrorCode(error) === foreignKeyViolation) throw new SoftwareCategoryNotFoundError(targetId);
                throw error;
            }),
    reorder: async ({ ids }) =>
        db.transaction().execute(async trx => {
            for (const [displayOrder, id] of ids.entries()) {
                await trx.updateTable("software_categories").set({ displayOrder }).where("id", "=", id).execute();
            }
        }),
    setForSoftware: async ({ softwareId, categoryIds }) =>
        db
            .transaction()
            .execute(async trx => {
                await trx.deleteFrom("softwares__software_categories").where("softwareId", "=", softwareId).execute();
                if (categoryIds.length === 0) return;
                await trx
                    .insertInto("softwares__software_categories")
                    .values([...new Set(categoryIds)].map(categoryId => ({ softwareId, categoryId })))
                    .execute();
            })
            .catch(error => {
                if (getPgErrorCode(error) === foreignKeyViolation) {
                    throw new InvalidSoftwareCategoryError("A chosen category was deleted meanwhile: reload and retry");
                }
                throw error;
            })
});
