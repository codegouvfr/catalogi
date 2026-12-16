// SPDX-FileCopyrightText: 2021-2026 DINUM <floss@numerique.gouv.fr>
// SPDX-FileCopyrightText: 2024-2026 Université Grenoble Alpes
// SPDX-License-Identifier: MIT

import { Kysely, sql } from "kysely";

export async function up(db: Kysely<any>): Promise<void> {
    await db.schema
        .alterTable("instances")
        .renameColumn("mainSoftwareSillId", "mainSoftwareId")
        .execute();

    await sql`ALTER INDEX "instances_mainSoftwareSillId_idx" RENAME TO "instances_mainSoftwareId_idx"`.execute(db);
}

export async function down(db: Kysely<any>): Promise<void> {
    await db.schema
        .alterTable("instances")
        .renameColumn("mainSoftwareId", "mainSoftwareSillId")
        .execute();

    await sql`ALTER INDEX "instances_mainSoftwareId_idx" RENAME TO "instances_mainSoftwareSillId_idx"`.execute(db);
}
