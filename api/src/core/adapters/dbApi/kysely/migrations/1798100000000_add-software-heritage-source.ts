// SPDX-FileCopyrightText: 2021-2026 DINUM <floss@numerique.gouv.fr>
// SPDX-FileCopyrightText: 2024-2026 Université Grenoble Alpes
// SPDX-License-Identifier: MIT

import { sql, type Kysely } from "kysely";

export async function up(db: Kysely<any>): Promise<void> {
    // 1. Add the new kind to the enum (raw SQL: Postgres has no ORM support for ALTER TYPE).
    await sql`ALTER TYPE external_data_origin_type ADD VALUE IF NOT EXISTS 'softwareheritage'`.execute(db);

    // 2. Add the new category at the lowest priority (highest number).
    const maxPriority = await db
        .selectFrom("source_categories")
        .select(({ fn }) => fn.max("priority").as("max"))
        .executeTakeFirstOrThrow();

    await db
        .insertInto("source_categories")
        .values({ category: "SoftwareHeritage", priority: Number(maxPriority.max ?? 0) + 1 })
        .execute();
}

export async function down(db: Kysely<any>): Promise<void> {
    await db.schema
        .alterTable("sources")
        .alterColumn("kind", col => col.setDataType("text"))
        .execute();

    await db.deleteFrom("source_categories").where("category", "=", "SoftwareHeritage").execute();

    // Postgres does not support removing an enum value; recreate the type without it.
    await sql`DROP TYPE external_data_origin_type`.execute(db);
    await db.schema
        .createType("external_data_origin_type")
        .asEnum([
            "wikidata",
            "HAL",
            "ComptoirDuLibre",
            "CNLL",
            "Zenodo",
            "GitLab",
            "GitHub",
            "UserInput",
            "RNSR",
            "ROR"
        ])
        .execute();
    await db.schema
        .alterTable("sources")
        .alterColumn("kind", col =>
            col.setDataType(sql`external_data_origin_type USING kind::external_data_origin_type`)
        )
        .execute();
}
