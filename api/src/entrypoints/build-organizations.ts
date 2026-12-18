// SPDX-FileCopyrightText: 2021-2026 DINUM <floss@numerique.gouv.fr>
// SPDX-FileCopyrightText: 2024-2026 Université Grenoble Alpes
// SPDX-License-Identifier: MIT

import { Kysely } from "kysely";
import commandLineArgs from "command-line-args";
import commandLineUsage from "command-line-usage";
import { env } from "../env";
import { Database } from "../core/adapters/dbApi/kysely/kysely.database";
import { createPgDialect } from "../core/adapters/dbApi/kysely/kysely.dialect";
import { createKyselyPgDbApi } from "../core/adapters/dbApi/kysely/createPgDbApi";
import {
    pruneAuthorOrganization,
    saveAndgetSoftwareIdsByOrganisation,
    rebuildSoftwareIdsByOrganisation
} from "../core/usecases/getAuthorOrganization";

const mainDefinitions = [{ name: "command", defaultOption: true }];
const mainCommand = commandLineArgs(mainDefinitions, { stopAtFirstUnknown: true });

const usage = commandLineUsage([
    {
        header: "build-organizations",
        content:
            "CLI tool to manage the automatic build of the software-per-organization index (prune, build, rebuild)."
    },
    {
        header: "Synopsis",
        content: "$ build-organizations <command>"
    },
    {
        header: "Command List",
        content: [
            {
                name: "build",
                summary: "Build the index of organizations with developed software, skipping existing ones"
            },
            { name: "prune", summary: "Prune the index of organizations with developed software" },
            { name: "rebuild", summary: "Prune and build the index of organizations with developed software" }
        ]
    },
    {
        header: "Options",
        optionList: [
            {
                name: "help",
                description: "Print this help."
            }
        ]
    }
]);

async function main() {
    const command = mainCommand?.command;
    console.log(`[BuildOrganizations] Starting command "${command ?? "help"}"`);

    const db = new Kysely<Database>({ dialect: createPgDialect(env.databaseUrl) });
    const dbApi = createKyselyPgDbApi(db);

    try {
        console.time("[BuildOrganizations] Done");
        switch (command) {
            case "prune":
                await pruneAuthorOrganization({ dbApi });
                break;
            case "build":
                await saveAndgetSoftwareIdsByOrganisation({ dbApi });
                break;
            case "rebuild":
                await rebuildSoftwareIdsByOrganisation({ dbApi });
                break;
            default:
                console.log(usage);
                return;
        }
        console.timeEnd("[BuildOrganizations] Done");
    } finally {
        await db.destroy();
    }
}

main()
    .then(() => process.exit(0))
    .catch(error => {
        console.error("[BuildOrganizations] Failed:", error);
        process.exit(1);
    });
