// SPDX-FileCopyrightText: 2021-2026 DINUM <floss@numerique.gouv.fr>
// SPDX-FileCopyrightText: 2024-2026 Université Grenoble Alpes
// SPDX-License-Identifier: MIT

import { type Kysely, sql } from "kysely";

const constraintName = "software_attribute_definitions_details_section_check";

const replaceSectionCheck = async (db: Kysely<any>, sections: string[]) => {
    await db.schema.alterTable("software_attribute_definitions").dropConstraint(constraintName).execute();
    await db.schema
        .alterTable("software_attribute_definitions")
        .addCheckConstraint(
            constraintName,
            sql`"detailsSection" IN (${sql.join(sections.map(section => sql.lit(section)))})
                AND ("detailsSection" = 'summary' OR "detailsSubsection" IS NOT NULL)`
        )
        .execute();
};

export async function up(db: Kysely<any>): Promise<void> {
    await replaceSectionCheck(db, ["summary", "usages", "security", "deployment", "similar-software", "sources"]);
}

export async function down(db: Kysely<any>): Promise<void> {
    await db
        .updateTable("software_attribute_definitions")
        .set({ detailsSection: "usages" })
        .where("detailsSection", "=", "security")
        .execute();
    await replaceSectionCheck(db, ["summary", "usages", "deployment", "similar-software", "sources"]);
}
