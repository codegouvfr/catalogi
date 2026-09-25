// SPDX-FileCopyrightText: 2021-2025 DINUM <floss@numerique.gouv.fr>
// SPDX-FileCopyrightText: 2024-2025 Université Grenoble Alpes
// SPDX-License-Identifier: MIT

import { type Kysely, sql } from "kysely";

export async function up(db: Kysely<any>): Promise<void> {
    await sql`update "config_ui" set "config" = jsonb_set("config", '{header,menu,documentation}', '{"enabled": false, "href": "external.doc.org"}', true)`.execute(
        db
    );
}

export async function down(db: Kysely<any>): Promise<void> {
    await sql`update "config_ui" set "config" = "config" #- '{header,menu,documentation}'`.execute(db);
}
