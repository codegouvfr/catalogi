// SPDX-FileCopyrightText: 2021-2026 DINUM <floss@numerique.gouv.fr>
// SPDX-FileCopyrightText: 2024-2026 Université Grenoble Alpes
// SPDX-License-Identifier: MIT

import type { DbApiV2, SoftwareCategoryFields } from "../ports/DbApiV2";
import type { AdminSoftwareCategory, SoftwareCategory } from "./readWriteSillData";
import { slugRegex } from "../../tools/toSlug";

export class SoftwareCategoryNotFoundError extends Error {
    constructor(id: number) {
        super(`Software category #${id} not found`);
        this.name = "SoftwareCategoryNotFoundError";
    }
}

/** The request breaks a rule of the category tree */
export class InvalidSoftwareCategoryError extends Error {
    constructor(message: string) {
        super(message);
        this.name = "InvalidSoftwareCategoryError";
    }
}

export class SoftwareCategorySlugTakenError extends Error {
    constructor(slug: string) {
        super(`The slug "${slug}" is already used by another category`);
        this.name = "SoftwareCategorySlugTakenError";
    }
}

export type SoftwareCategoriesUseCases = {
    getAllForAdmin: () => Promise<AdminSoftwareCategory[]>;
    create: (params: SoftwareCategoryFields) => Promise<number>;
    update: (params: SoftwareCategoryFields & { id: number }) => Promise<void>;
    remove: (params: { id: number }) => Promise<void>;
    merge: (params: { sourceId: number; targetId: number }) => Promise<void>;
    reorder: (params: { parentId?: number; ids: number[] }) => Promise<void>;
};

const hasChildren = (categories: SoftwareCategory[], id: number) =>
    categories.some(category => category.parentId === id);

const getOrThrow = (categories: SoftwareCategory[], id: number) => {
    const category = categories.find(category => category.id === id);
    if (category === undefined) throw new SoftwareCategoryNotFoundError(id);
    return category;
};

const nextDisplayOrder = (categories: SoftwareCategory[], parentId: number | undefined) =>
    Math.max(-1, ...categories.filter(c => c.parentId === parentId).map(c => c.displayOrder)) + 1;

const isDescendantOrSelf = (categories: SoftwareCategory[], params: { id: number; ancestorId: number }): boolean => {
    const { id, ancestorId } = params;
    if (id === ancestorId) return true;
    const parentId = categories.find(category => category.id === id)?.parentId;
    return parentId !== undefined && isDescendantOrSelf(categories, { id: parentId, ancestorId });
};

/** Softwares only belong to categories without children. */
export const assertSoftwareCategoriesAssignable = async (params: { dbApi: DbApiV2; categoryIds: number[] }) => {
    const { dbApi, categoryIds } = params;
    if (categoryIds.length === 0) return;
    const categories = await dbApi.softwareCategory.getAll();
    for (const id of categoryIds) {
        getOrThrow(categories, id);
        if (hasChildren(categories, id)) {
            throw new InvalidSoftwareCategoryError(
                `Software category #${id} has subcategories: choose one of them instead`
            );
        }
    }
};

export const makeSoftwareCategories = (deps: { dbApi: DbApiV2 }): SoftwareCategoriesUseCases => {
    const { dbApi } = deps;

    const assertValidFields = async (params: {
        categories: SoftwareCategory[];
        fields: SoftwareCategoryFields;
        id: number | undefined;
    }) => {
        const { categories, fields, id } = params;

        if (!slugRegex.test(fields.slug)) {
            throw new InvalidSoftwareCategoryError(
                `The slug "${fields.slug}" must only contain lowercase letters, digits and single hyphens`
            );
        }
        if (categories.some(category => category.slug === fields.slug && category.id !== id)) {
            throw new SoftwareCategorySlugTakenError(fields.slug);
        }

        if (fields.parentId === undefined) return;
        getOrThrow(categories, fields.parentId);
        if (id !== undefined && isDescendantOrSelf(categories, { id: fields.parentId, ancestorId: id })) {
            throw new InvalidSoftwareCategoryError("A category cannot be placed under itself or its subcategories");
        }
        const softwareCount = (await dbApi.softwareCategory.countSoftwaresByCategoryId())[fields.parentId] ?? 0;
        if (softwareCount > 0) {
            throw new InvalidSoftwareCategoryError(
                `The parent category has ${softwareCount} softwares: merge them into another category first`
            );
        }
    };

    return {
        getAllForAdmin: async () => {
            const [categories, countByCategoryId] = await Promise.all([
                dbApi.softwareCategory.getAll(),
                dbApi.softwareCategory.countSoftwaresByCategoryId()
            ]);
            return categories.map(category => ({ ...category, softwareCount: countByCategoryId[category.id] ?? 0 }));
        },
        create: async fields => {
            const categories = await dbApi.softwareCategory.getAll();
            await assertValidFields({ categories, fields, id: undefined });
            return dbApi.softwareCategory.add({
                ...fields,
                displayOrder: nextDisplayOrder(categories, fields.parentId)
            });
        },
        update: async ({ id, ...fields }) => {
            const categories = await dbApi.softwareCategory.getAll();
            const existing = getOrThrow(categories, id);
            await assertValidFields({ categories, fields, id });
            await dbApi.softwareCategory.update({
                id,
                ...fields,
                displayOrder:
                    existing.parentId === fields.parentId
                        ? existing.displayOrder
                        : nextDisplayOrder(categories, fields.parentId)
            });
        },
        remove: async ({ id }) => {
            const categories = await dbApi.softwareCategory.getAll();
            getOrThrow(categories, id);
            if (hasChildren(categories, id)) {
                throw new InvalidSoftwareCategoryError("Delete or move the subcategories first");
            }
            await dbApi.softwareCategory.remove({ id });
        },
        merge: async ({ sourceId, targetId }) => {
            const categories = await dbApi.softwareCategory.getAll();
            getOrThrow(categories, sourceId);
            getOrThrow(categories, targetId);
            if (sourceId === targetId) {
                throw new InvalidSoftwareCategoryError("A category cannot be merged into itself");
            }
            if (hasChildren(categories, sourceId) || hasChildren(categories, targetId)) {
                throw new InvalidSoftwareCategoryError("Only categories without subcategories can be merged");
            }
            await dbApi.softwareCategory.mergeInto({ sourceId, targetId });
        },
        reorder: async ({ parentId, ids }) => {
            const siblingIds = (await dbApi.softwareCategory.getAll())
                .filter(category => category.parentId === parentId)
                .map(category => category.id);
            const isPermutation =
                new Set(ids).size === ids.length &&
                ids.length === siblingIds.length &&
                ids.every(id => siblingIds.includes(id));
            if (!isPermutation) {
                throw new InvalidSoftwareCategoryError("ids must list every category of the parent exactly once");
            }
            await dbApi.softwareCategory.reorder({ ids });
        }
    };
};
