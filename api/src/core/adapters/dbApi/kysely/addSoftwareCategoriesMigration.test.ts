// SPDX-FileCopyrightText: 2021-2026 DINUM <floss@numerique.gouv.fr>
// SPDX-FileCopyrightText: 2024-2026 Université Grenoble Alpes
// SPDX-License-Identifier: MIT

import { Kysely } from "kysely";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { resetDB, testPgUrl, testSource } from "../../../../tools/test.helpers";
import { Database, USER_INPUT_SOURCE_SLUG } from "./kysely.database";
import { createPgDialect } from "./kysely.dialect";
import { down, up } from "./migrations/1796285029067_add-software-categories";

describe("Migration turning source categories into software categories", () => {
    let db: Kysely<Database>;
    let userId: number;

    const insertSoftware = async (name: string) => {
        const now = new Date().toISOString();
        const { id } = await db
            .insertInto("softwares")
            .values({
                name,
                addedTime: now,
                updateTime: now,
                isStillInObservation: false,
                customAttributes: JSON.stringify({}),
                status: JSON.stringify({
                    name: "published",
                    changed: { changedByUSerId: userId, time: now, reason: "" }
                }),
                statusHistory: JSON.stringify([]),
                addedByUserId: userId
            })
            .returning("id")
            .executeTakeFirstOrThrow();
        return id;
    };

    const insertSourceCategories = (params: { softwareId: number; sourceSlug: string; categories: unknown }) =>
        db
            .insertInto("software_external_datas")
            .values({
                softwareId: params.softwareId,
                sourceSlug: params.sourceSlug,
                externalId: `${params.sourceSlug}-${params.softwareId}`,
                name: JSON.stringify("Name"),
                description: JSON.stringify("Description"),
                authors: JSON.stringify([]),
                applicationCategories: JSON.stringify(params.categories)
            })
            .execute();

    const getCategories = () =>
        db.selectFrom("software_categories").select(["slug", "label", "displayOrder"]).orderBy("slug").execute();

    const getLinks = () =>
        db
            .selectFrom("softwares__software_categories as link")
            .innerJoin("software_categories as category", "category.id", "link.categoryId")
            .select(["link.softwareId", "category.slug"])
            .orderBy("link.softwareId")
            .orderBy("category.slug")
            .execute();

    beforeEach(async () => {
        db = new Kysely<Database>({ dialect: createPgDialect(testPgUrl) });
        await resetDB(db);
        ({ id: userId } = await db
            .insertInto("users")
            .values({ email: "admin@example.com", organization: null, isPublic: false, about: null, sub: null })
            .returning("id")
            .executeTakeFirstOrThrow());
        await down(db);
    });

    afterEach(async () => {
        // Leave the schema as the other tests expect it, even when a test failed after `down`.
        const tables = await db.introspection.getTables();
        if (!tables.some(({ name }) => name === "software_categories")) await up(db);
    });

    it("creates one category per slug, with the French label of the SILL categories", async () => {
        const libreOfficeId = await insertSoftware("LibreOffice");
        const postgresId = await insertSoftware("PostgreSQL");
        await insertSourceCategories({
            softwareId: libreOfficeId,
            sourceSlug: USER_INPUT_SOURCE_SLUG,
            categories: ["Office & Productivity", " databases ", ""]
        });
        await insertSourceCategories({
            softwareId: postgresId,
            sourceSlug: USER_INPUT_SOURCE_SLUG,
            categories: ["Databases"]
        });
        await insertSourceCategories({
            softwareId: postgresId,
            sourceSlug: testSource.slug,
            categories: ["Databases", "Géomatique"]
        });

        await up(db);

        expect(await getCategories()).toEqual([
            { slug: "databases", label: { en: "Databases", fr: "Bases de données" }, displayOrder: 0 },
            { slug: "geomatique", label: { en: "Géomatique" }, displayOrder: 1 },
            {
                slug: "office-productivity",
                label: { en: "Office & Productivity", fr: "Bureautique & Productivité" },
                displayOrder: 2
            }
        ]);
        expect(await getLinks()).toEqual([
            { softwareId: libreOfficeId, slug: "databases" },
            { softwareId: libreOfficeId, slug: "office-productivity" },
            { softwareId: postgresId, slug: "databases" },
            { softwareId: postgresId, slug: "geomatique" }
        ]);
    });

    it("gives distinct slugs to names without latin characters and ignores values that are not lists", async () => {
        const softwareId = await insertSoftware("Software");
        await insertSourceCategories({
            softwareId,
            sourceSlug: USER_INPUT_SOURCE_SLUG,
            categories: ["数据库", "办公"]
        });
        await insertSourceCategories({ softwareId, sourceSlug: testSource.slug, categories: "Databases" });

        await up(db);

        expect((await getCategories()).map(({ slug }) => slug)).toEqual(["category", "category-2"]);
        expect(await getLinks()).toHaveLength(2);
    });
});
