// SPDX-FileCopyrightText: 2021-2026 DINUM <floss@numerique.gouv.fr>
// SPDX-FileCopyrightText: 2024-2026 Université Grenoble Alpes
// SPDX-License-Identifier: MIT

import { Kysely } from "kysely";
import type { Equals } from "tsafe";
import { assert } from "tsafe/assert";
import {
    Database,
    softwareCatalogueStatusNames,
    SoftwareCatalogueStatusNames
} from "../core/adapters/dbApi/kysely/kysely.database";
import { createPgDialect } from "../core/adapters/dbApi/kysely/kysely.dialect";
import { makeRefreshExternalData } from "../core/usecases/refreshExternalData";
import { updateSoftwareIdsByOrganisation } from "../core/usecases/getAuthorOrganization";
import { createKyselyPgDbApi } from "../core/adapters/dbApi/kysely/createPgDbApi";
import { DbApiV2 } from "../core/ports/DbApiV2";
import { uiConfigSchema } from "../core/uiConfigSchema";

type PgDbConfig = { dbKind: "kysely"; kyselyDb: Kysely<Database> };

type DbConfig = PgDbConfig;

const getDbApiAndInitializeCache = (dbConfig: DbConfig): { dbApi: DbApiV2 } => {
    if (dbConfig.dbKind === "kysely") {
        return {
            dbApi: createKyselyPgDbApi(dbConfig.kyselyDb)
        };
    }

    const shouldNotBeReached: never = dbConfig.dbKind;
    throw new Error(`Unsupported case: ${shouldNotBeReached}`);
};

export async function startUpdateService(params: {
    env: {
        isDevEnvironnement: boolean;
        databaseUrl: string;
        updateSkipTimingInMinutes?: number;
        updateSoftwareIds?: number[];
        sources?: string[];
    };
    args: {
        sourceSlugs?: string[];
        updateSkipTimingInMinutes?: number;
        updateSoftwareIds?: number[];
        externalIdsToRefresh?: string[];
        catalogStatus?: string[];
    };
}) {
    console.log("[RPC:Update] Starting fetching of external data on remote sources");
    console.time("[RPC:Update] Fetching of external data on remote sources: Done");
    const {
        isDevEnvironnement,
        databaseUrl,
        updateSkipTimingInMinutes: timeUpEnv,
        updateSoftwareIds,
        sources: sourceEnv,
        ...rest
    } = params.env;
    const {
        sourceSlugs: argSourceSlugs,
        updateSkipTimingInMinutes: argTimeUp,
        updateSoftwareIds: argUpdateSoftwareIds,
        externalIdsToRefresh: argExternalIdsToRefresh,
        catalogStatus
    } = params.args;

    assert<Equals<typeof rest, {}>>();

    if (
        catalogStatus &&
        !catalogStatus.every(value => (softwareCatalogueStatusNames as readonly string[]).includes(value))
    )
        throw new RangeError(`${catalogStatus} is not a recognize software catalogue status`);
    const catalogStatusValid = catalogStatus as SoftwareCatalogueStatusNames[] | undefined;

    console.log({ isDevEnvironnement });

    const kyselyDb = new Kysely<Database>({ dialect: createPgDialect(databaseUrl) });

    const { dbApi } = getDbApiAndInitializeCache({
        "dbKind": "kysely",
        "kyselyDb": kyselyDb
    });

    const refreshExternalData = makeRefreshExternalData({
        dbApi
    });

    const updateSkipTimingInMinutes = argTimeUp ?? timeUpEnv ?? 180;
    const sources = argSourceSlugs ? argSourceSlugs : sourceEnv;
    const softwareIdsToRefresh = argUpdateSoftwareIds ?? updateSoftwareIds;
    const externalIdsToRefresh = argExternalIdsToRefresh;

    await refreshExternalData({
        minuteSkipSince: updateSkipTimingInMinutes,
        sourceSlugs: sources,
        softwareIdsToRefresh,
        externalIdsToRefresh,
        catalogStatus: catalogStatusValid
    });

    const config = await dbApi.uiConfig.get();
    const uiConfig = uiConfigSchema.parse(config);
    if (uiConfig.header.menu.devOrganizations.enabled) {
        await updateSoftwareIdsByOrganisation({ dbApi });
    }

    console.timeEnd("[RPC:Update] Fetching of external data on remote sources: Done");
}
