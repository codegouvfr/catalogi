// SPDX-FileCopyrightText: 2021-2026 DINUM <floss@numerique.gouv.fr>
// SPDX-FileCopyrightText: 2024-2026 Université Grenoble Alpes
// SPDX-License-Identifier: MIT

import { type Kysely, sql } from "kysely";

export async function up(db: Kysely<any>): Promise<void> {
    await sql`ALTER TYPE attribute_kind ADD VALUE IF NOT EXISTS 'cards'`.execute(db);
}

export async function down(db: Kysely<any>): Promise<void> {
    const cardsAttributeNames = db
        .selectFrom("software_attribute_definitions")
        .select("name")
        .where("kind", "=", "cards");
    await db
        .updateTable("softwares")
        .set({ customAttributes: sql`"customAttributes" - ARRAY(${cardsAttributeNames})` })
        .execute();
    await db.deleteFrom("software_attribute_definitions").where("kind", "=", "cards").execute();

    await db.schema
        .alterTable("software_attribute_definitions")
        .alterColumn("kind", col => col.setDataType("text"))
        .execute();
    await db.schema.dropType("attribute_kind").execute();
    await db.schema
        .createType("attribute_kind")
        .asEnum(["boolean", "string", "number", "date", "url", "enum", "text"])
        .execute();
    await db.schema
        .alterTable("software_attribute_definitions")
        .alterColumn("kind", col => col.setDataType(sql`attribute_kind USING kind::attribute_kind`))
        .execute();
}
