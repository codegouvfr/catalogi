// SPDX-FileCopyrightText: 2021-2026 DINUM <floss@numerique.gouv.fr>
// SPDX-FileCopyrightText: 2024-2026 Université Grenoble Alpes
// SPDX-License-Identifier: MIT

import { Kysely } from "kysely";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { Database } from "../core/adapters/dbApi/kysely/kysely.database";
import { createPgDialect } from "../core/adapters/dbApi/kysely/kysely.dialect";
import { resetDB, testPgUrl } from "../tools/test.helpers";
import { createTestCaller, defaultUser } from "./createTestCaller";

describe("Status workflow scripts RPC", () => {
    let kyselyDb: Kysely<Database>;

    beforeAll(() => {
        kyselyDb = new Kysely<Database>({ dialect: createPgDialect(testPgUrl) });
    });

    afterAll(async () => {
        await kyselyDb.destroy();
    });

    beforeEach(async () => {
        await resetDB(kyselyDb);
    });

    it("allows administrators to list available scripts", async () => {
        const admin = { ...defaultUser, email: "status-script.admin@example.com", role: "admin" as const };
        const { apiCaller } = await createTestCaller({ db: kyselyDb, currentUser: admin });

        await expect(apiCaller.getStatusWorkflowScripts()).resolves.toEqual([]);
    });

    it("denies non-administrators access to script listing and execution", async () => {
        const { apiCaller } = await createTestCaller({ db: kyselyDb, currentUser: defaultUser });

        await expect(apiCaller.getStatusWorkflowScripts()).rejects.toMatchObject({
            code: "FORBIDDEN",
            message: "Insufficient permissions to run this endpoint."
        });
        await expect(
            apiCaller.runStatusWorkflowScript({ scriptName: "evolve.js", softwareIds: [1] })
        ).rejects.toMatchObject({
            code: "FORBIDDEN",
            message: "Insufficient permissions to run this endpoint."
        });
    });
});
