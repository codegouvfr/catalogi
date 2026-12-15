// SPDX-FileCopyrightText: 2021-2025 DINUM <floss@numerique.gouv.fr>
// SPDX-FileCopyrightText: 2024-2025 Université Grenoble Alpes
// SPDX-License-Identifier: MIT

import { type Kysely, sql } from "kysely";

export async function up(db: Kysely<any>): Promise<void> {
    await db.schema
        .createTable("author_organizations")
        .addColumn("id", "text", col => col.primaryKey())
        .addColumn("organization", "jsonb", col => col.notNull())
        .execute();

    await sql`update "config_ui" set "config" = jsonb_set("config", '{header,menu,devOrganizations}', '{"enabled": false}', true)`.execute(
        db
    );
}

export async function down(db: Kysely<any>): Promise<void> {
    await db.schema.dropTable("author_organizations").execute();

    await sql`update "config_ui" set "config" = "config" #- '{header,menu,devOrganizations}'`.execute(db);
}
