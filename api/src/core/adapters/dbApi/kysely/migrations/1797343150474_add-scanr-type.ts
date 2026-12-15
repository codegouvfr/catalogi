// SPDX-FileCopyrightText: 2021-2026 DINUM <floss@numerique.gouv.fr>
// SPDX-FileCopyrightText: 2024-2026 Université Grenoble Alpes
// SPDX-License-Identifier: MIT

import { Kysely, sql } from "kysely";

const SCANR_CATEGORY = "ScanR";

// Constraints comparing kind to an enum literal break when kind becomes text: drop them first.
const dropKindConstraints = async (db: Kysely<any>): Promise<void> => {
    await db.schema.alterTable("sources").dropConstraint("sources_user_input_active_check").execute();
    await db.schema.alterTable("sources").dropConstraint("sources_lookup_source_kind_check").execute();
};

// Re-add the constraints once kind is back to the enum type.
// (kysely's schema builder cannot express CHECK constraints, hence raw sql here.)
const addKindConstraints = async (db: Kysely<any>): Promise<void> => {
    await sql`ALTER TABLE sources ADD CONSTRAINT sources_lookup_source_kind_check CHECK (NOT "isLookupSource" OR kind::text IN ('wikidata', 'HAL', 'ComptoirDuLibre', 'Zenodo'))`.execute(
        db
    );
    await sql`ALTER TABLE sources ADD CONSTRAINT sources_user_input_active_check CHECK (kind <> 'UserInput' OR "isActive")`.execute(
        db
    );
};

const setKindToText = (db: Kysely<any>) =>
    db.schema
        .alterTable("sources")
        .alterColumn("kind", col => col.setDataType("text"))
        .execute();

const setKindToEnum = (db: Kysely<any>) =>
    db.schema
        .alterTable("sources")
        .alterColumn("kind", col =>
            col.setDataType(sql`external_data_origin_type USING kind::external_data_origin_type`)
        )
        .execute();

const recreateKindEnum = (db: Kysely<any>, kinds: string[]) =>
    db.schema
        .dropType("external_data_origin_type")
        .execute()
        .then(() => db.schema.createType("external_data_origin_type").asEnum(kinds).execute());

const ALL_KINDS = [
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
];

export async function up(db: Kysely<any>): Promise<void> {
    await dropKindConstraints(db);
    await setKindToText(db);
    await recreateKindEnum(db, [...ALL_KINDS, SCANR_CATEGORY]);
    await setKindToEnum(db);
    await addKindConstraints(db);

    // Register the ScanR category, appended last (lowest precedence).
    const [{ maxPriority }] = await db
        .selectFrom("source_categories")
        .select(sql<number>`COALESCE(MAX(priority), -1)`.as("maxPriority"))
        .execute();
    await db
        .insertInto("source_categories")
        .values({ category: SCANR_CATEGORY, priority: maxPriority + 1 })
        .onConflict(oc => oc.column("category").doNothing())
        .execute();
}

export async function down(db: Kysely<any>): Promise<void> {
    await db.schema.alterTable("software_external_datas").dropColumn("repoMetadata").execute();

    await dropKindConstraints(db);
    await setKindToText(db);
    await recreateKindEnum(db, ALL_KINDS);
    await setKindToEnum(db);
    await addKindConstraints(db);

    await db.deleteFrom("source_categories").where("category", "=", SCANR_CATEGORY).execute();
}
