// SPDX-FileCopyrightText: 2021-2026 DINUM <floss@numerique.gouv.fr>
// SPDX-FileCopyrightText: 2024-2026 Université Grenoble Alpes
// SPDX-License-Identifier: MIT

import { sql, type Kysely } from "kysely";

// Frozen copy of the French labels the web app used to hardcode for the SILL categories.
const frenchLabelByEnglishLabel: Record<string, string> = {
    /* spell-checker: disable */
    "Operating Systems": "Systèmes d'exploitation",
    "Web Servers": "Serveurs Web",
    "Databases": "Bases de données",
    "Programming Languages": "Langages de programmation",
    "Web Frameworks": "Frameworks Web",
    "Testing & CI/CD": "Tests & CI/CD",
    "Version Control": "Gestion de versions",
    "Virtualization & Containers": "Virtualisation & Conteneurs",
    "IDEs & Text Editors": "IDEs & Éditeurs de texte",
    "Project Management & Collaboration": "Gestion de projets & Collaboration",
    "Content Management Systems": "Systèmes de gestion de contenu",
    "E-Learning & Education": "E-Learning & Éducation",
    "Desktop Applications": "Applications de bureau",
    "Web Applications": "Applications Web",
    "Office & Productivity": "Bureautique & Productivité",
    "Security & Privacy": "Sécurité & Confidentialité",
    "Web Browsers & Extensions": "Navigateurs Web & Extensions",
    "Email Clients & Servers": "Clients de messagerie & Serveurs",
    "API Management & Networking": "Gestion d'API & Réseautage",
    "GeoSpatial": "GéoSpatial",
    "Other Development Tools": "Autres outils de développement",
    "Miscellaneous": "Divers"
    /* spell-checker: enable */
};

// Frozen copy of the slug rule at the time of this migration.
const toSlug = (label: string) =>
    label
        .normalize("NFD")
        .replace(/[̀-ͯ]/g, "")
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-+|-+$/g, "");

// Postgres accepts at most 65535 parameters per query: insert rows by batches.
const batchSize = 1000;
const toBatches = <T>(items: T[]): T[][] =>
    Array.from({ length: Math.ceil(items.length / batchSize) }, (_, index) =>
        items.slice(index * batchSize, (index + 1) * batchSize)
    );

// `any` is required here since migrations should be frozen in time.
export async function up(db: Kysely<any>): Promise<void> {
    await db.schema
        .createTable("software_categories")
        .addColumn("id", "serial", col => col.primaryKey())
        .addColumn("slug", "text", col => col.notNull().unique())
        .addColumn("parentId", "integer", col => col.references("software_categories.id"))
        .addColumn("label", "jsonb", col => col.notNull())
        .addColumn("description", "jsonb")
        .addColumn("displayOrder", "integer", col => col.notNull())
        .addColumn("createdAt", "timestamptz", col => col.notNull().defaultTo(sql`now()`))
        .addColumn("updatedAt", "timestamptz", col => col.notNull().defaultTo(sql`now()`))
        .execute();

    await db.schema
        .createIndex("software_categories_parentId_idx")
        .on("software_categories")
        .column("parentId")
        .execute();

    await db.schema
        .createTable("softwares__software_categories")
        .addColumn("softwareId", "integer", col => col.notNull().references("softwares.id").onDelete("cascade"))
        .addColumn("categoryId", "integer", col =>
            col.notNull().references("software_categories.id").onDelete("cascade")
        )
        .addPrimaryKeyConstraint("softwares__software_categories_pkey", ["softwareId", "categoryId"])
        .execute();

    await db.schema
        .createIndex("softwares__software_categories_categoryId_idx")
        .on("softwares__software_categories")
        .column("categoryId")
        .execute();

    // The free-text categories of every source (SILL list in user input, HAL domains, Zenodo
    // communities) become flat categories, so that no catalog loses its category filter.
    const { rows } = await sql<{ softwareId: number; name: string }>`
        SELECT DISTINCT ext."softwareId", btrim(element.value) AS name
        FROM software_external_datas ext,
        LATERAL jsonb_array_elements_text(
            CASE WHEN jsonb_typeof(ext."applicationCategories") = 'array'
                THEN ext."applicationCategories"
                ELSE '[]'::jsonb
            END
        ) AS element(value)
        WHERE ext."softwareId" IS NOT NULL AND btrim(element.value) <> ''
    `.execute(db);

    if (rows.length === 0) return;

    // Spellings giving the same slug ("Databases", "databases") are the same category. Names
    // without any latin character keep a category of their own.
    const groupKey = (name: string) => toSlug(name) || `name:${name}`;

    const namesByGroupKey = rows.reduce(
        (acc, { name }) => acc.set(groupKey(name), [...(acc.get(groupKey(name)) ?? []), name]),
        new Map<string, string[]>()
    );

    // The label is the translated SILL spelling if any, otherwise the most used one.
    const pickLabelName = (names: string[]) => {
        const countByName = names.reduce(
            (acc, name) => acc.set(name, (acc.get(name) ?? 0) + 1),
            new Map<string, number>()
        );
        return [...countByName.entries()].sort(
            ([nameA, countA], [nameB, countB]) =>
                Number(frenchLabelByEnglishLabel[nameB] !== undefined) -
                    Number(frenchLabelByEnglishLabel[nameA] !== undefined) ||
                countB - countA ||
                nameA.localeCompare(nameB)
        )[0][0];
    };

    const groups = [...namesByGroupKey.entries()]
        .map(([key, names]) => ({ key, labelName: pickLabelName(names) }))
        .sort((a, b) => a.labelName.localeCompare(b.labelName));

    const usedSlugs = new Set<string>();
    const uniqueSlug = (labelName: string) => {
        const base = toSlug(labelName) || "category";
        let slug = base;
        for (let suffix = 2; usedSlugs.has(slug); suffix++) slug = `${base}-${suffix}`;
        usedSlugs.add(slug);
        return slug;
    };

    const slugByGroupKey = new Map(groups.map(({ key, labelName }) => [key, uniqueSlug(labelName)]));

    const categoryRows = groups.map(({ key, labelName }, displayOrder) => {
        const frenchLabel = frenchLabelByEnglishLabel[labelName];
        return {
            slug: slugByGroupKey.get(key),
            label: JSON.stringify(frenchLabel === undefined ? { en: labelName } : { en: labelName, fr: frenchLabel }),
            displayOrder
        };
    });

    const insertedCategories: { id: number; slug: string }[] = [];
    for (const batch of toBatches(categoryRows)) {
        insertedCategories.push(
            ...(await db.insertInto("software_categories").values(batch).returning(["id", "slug"]).execute())
        );
    }

    const idBySlug = new Map(insertedCategories.map(({ id, slug }) => [slug, id]));

    const links = [
        ...new Map(
            rows.map(({ softwareId, name }) => {
                const categoryId = idBySlug.get(slugByGroupKey.get(groupKey(name))!)!;
                return [`${softwareId}:${categoryId}`, { softwareId, categoryId }];
            })
        ).values()
    ];

    for (const batch of toBatches(links)) {
        await db.insertInto("softwares__software_categories").values(batch).execute();
    }
}

export async function down(db: Kysely<any>): Promise<void> {
    await db.schema.dropTable("softwares__software_categories").execute();
    await db.schema.dropTable("software_categories").execute();
}
