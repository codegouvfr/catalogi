// SPDX-FileCopyrightText: 2021-2026 DINUM <floss@numerique.gouv.fr>
// SPDX-FileCopyrightText: 2024-2026 Université Grenoble Alpes
// SPDX-License-Identifier: MIT

import { sql, type Kysely } from "kysely";

// `any` is required here since migrations should be frozen in time.
export async function up(db: Kysely<any>): Promise<void> {
    await db.schema
        .alterTable("sources")
        .addColumn("isActive", "boolean", col => col.notNull().defaultTo(true))
        .execute();

    // The software form searches the lookup source by name: it must stay fetched.
    await sql`
        ALTER TABLE sources ADD CONSTRAINT sources_lookup_source_active_check
        CHECK (NOT "isLookupSource" OR "isActive")
    `.execute(db);

    // Inactive, the user input would rank after every other source in the merge.
    await sql`
        ALTER TABLE sources ADD CONSTRAINT sources_user_input_active_check
        CHECK (kind <> 'UserInput' OR "isActive")
    `.execute(db);

    // Forges without credentials are mostly harvested from repository URLs, and some require
    // an authentication: their fetches fail. They all start inactive, and an admin reactivates
    // the ones that answer without a token.
    await sql`
        UPDATE sources SET "isActive" = false
        WHERE kind IN ('GitHub', 'GitLab')
          AND NOT "isLookupSource"
          AND COALESCE(configuration->>'auth', '') = ''
    `.execute(db);
}

export async function down(db: Kysely<any>): Promise<void> {
    await db.schema.alterTable("sources").dropConstraint("sources_user_input_active_check").execute();
    await db.schema.alterTable("sources").dropConstraint("sources_lookup_source_active_check").execute();
    await db.schema.alterTable("sources").dropColumn("isActive").execute();
}
