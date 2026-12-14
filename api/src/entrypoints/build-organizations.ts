// SPDX-FileCopyrightText: 2021-2026 DINUM <floss@numerique.gouv.fr>
// SPDX-FileCopyrightText: 2024-2026 Université Grenoble Alpes
// SPDX-License-Identifier: MIT

import { Kysely } from "kysely";
import { env } from "../env";
import { Database } from "../core/adapters/dbApi/kysely/kysely.database";
import { createPgDialect } from "../core/adapters/dbApi/kysely/kysely.dialect";
import { createKyselyPgDbApi } from "../core/adapters/dbApi/kysely/createPgDbApi";
import { updateSoftwareIdsByOrganisation } from "../core/usecases/getAuthorOrganization";

async function main() {
    const db = new Kysely<Database>({ dialect: createPgDialect(env.databaseUrl) });
    const dbApi = createKyselyPgDbApi(db);

    console.log("[BuildOrganizations] Flushing and rebuilding author_organizations table");
    console.time("[BuildOrganizations] Done");
    await updateSoftwareIdsByOrganisation({ dbApi });
    console.timeEnd("[BuildOrganizations] Done");

    await db.destroy();
}

main()
    .then(() => process.exit(0))
    .catch(error => {
        console.error("[BuildOrganizations] Failed:", error);
        process.exit(1);
    });
