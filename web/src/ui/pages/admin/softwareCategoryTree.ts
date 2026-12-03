// SPDX-FileCopyrightText: 2021-2026 DINUM <floss@numerique.gouv.fr>
// SPDX-FileCopyrightText: 2024-2026 Université Grenoble Alpes
// SPDX-License-Identifier: MIT

import type { ApiTypes } from "api";

export type SoftwareCategoryTreeRow<Category extends ApiTypes.SoftwareCategory> = {
    category: Category;
    ancestors: Category[];
    depth: number;
    siblings: Category[];
    hasChildren: boolean;
};

/** Categories in tree order: each one followed by its subcategories, siblings by display order */
export const flattenSoftwareCategoryTree = <Category extends ApiTypes.SoftwareCategory>(
    categories: Category[],
    ancestors: Category[] = []
): SoftwareCategoryTreeRow<Category>[] => {
    const siblings = categories
        .filter(category => category.parentId === ancestors.at(-1)?.id)
        .sort((a, b) => a.displayOrder - b.displayOrder || a.id - b.id);
    return siblings.flatMap(category => {
        const children = flattenSoftwareCategoryTree(categories, [
            ...ancestors,
            category
        ]);
        return [
            {
                category,
                ancestors,
                depth: ancestors.length,
                siblings,
                hasChildren: children.length > 0
            },
            ...children
        ];
    });
};

export const getSelfAndDescendantIds = (
    categories: ApiTypes.SoftwareCategory[],
    id: number
): number[] => [
    id,
    ...categories
        .filter(category => category.parentId === id)
        .flatMap(category => getSelfAndDescendantIds(categories, category.id))
];
