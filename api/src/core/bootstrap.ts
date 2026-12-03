// SPDX-FileCopyrightText: 2021-2025 DINUM <floss@numerique.gouv.fr>
// SPDX-FileCopyrightText: 2024-2025 Université Grenoble Alpes
// SPDX-License-Identifier: MIT

import { Kysely } from "kysely";
import { comptoirDuLibreApi } from "./adapters/comptoirDuLibreApi";
import { createKyselyPgDbApi } from "./adapters/dbApi/kysely/createPgDbApi";
import { Database } from "./adapters/dbApi/kysely/kysely.database";
import type { ComptoirDuLibreApi } from "./ports/ComptoirDuLibreApi";
import { DbApiV2 } from "./ports/DbApiV2";
import { UseCasesUsedOnRouter } from "../rpc/router";
import { makeHandleAuthCallback } from "./usecases/auth/handleAuthCallback";
import { makeInitiateAuth } from "./usecases/auth/initiateAuth";
import { makeInitiateLogout } from "./usecases/auth/logout";
import { makeRefreshSession } from "./usecases/auth/refreshSession";
import { HttpOidcClient, TestOidcClient, type OidcParams } from "./usecases/auth/oidcClient";
import { makeGetUser } from "./usecases/getUser";
import { makeGetSoftwareFormAutoFillDataFromExternalAndOtherSources } from "./usecases/getSoftwareFormAutoFillDataFromExternalAndOtherSources";
import { makeCreateSofware } from "./usecases/createSoftware";
import { makeUpdateSoftware } from "./usecases/updateSoftware";
import { makeChangingCatalogueStatusSoftware } from "./usecases/unreferenceSoftware";
import { makeRefreshExternalDataForSoftware } from "./usecases/refreshExternalData";
import { makeResolveRepoUrl } from "./usecases/resolveRepoUrl";
import { makeAdminSources } from "./usecases/adminSources";
import { makeSoftwareCategories } from "./usecases/softwareCategories";
import {
    makeDiscoverSourcesByRepository,
    makeFetchDiscoveredSourcesData
} from "./usecases/discoverSourcesByRepository";
import { resolveRepository } from "./adapters/resolveRepository";
import { makeRepositoryCheckCache } from "./usecases/repositoryCheckCache";

type PgDbConfig = { dbKind: "kysely"; kyselyDb: Kysely<Database> };

type DbConfig = PgDbConfig;

type ParamsOfBootstrapCore = {
    dbConfig: DbConfig;
    oidcKind: "http" | "test";
    oidcParams: OidcParams;
    initialAdminEmail?: string;
};

export type Context = {
    paramsOfBootstrapCore: ParamsOfBootstrapCore;
    dbApi: DbApiV2;
    comptoirDuLibreApi: ComptoirDuLibreApi;
};

const getDbApiAndInitializeCache = (dbConfig: DbConfig): { dbApi: DbApiV2 } => {
    if (dbConfig.dbKind === "kysely") {
        return {
            dbApi: createKyselyPgDbApi(dbConfig.kyselyDb)
        };
    }

    const shouldNotBeReached: never = dbConfig.dbKind;
    throw new Error(`Unsupported case: ${shouldNotBeReached}`);
};

export async function bootstrapCore(
    params: ParamsOfBootstrapCore
): Promise<{ dbApi: DbApiV2; context: Context; useCases: UseCasesUsedOnRouter }> {
    const { dbConfig, oidcParams } = params;

    const { dbApi } = getDbApiAndInitializeCache(dbConfig);

    // Migrations own initialization. Startup only verifies database integrity.
    await dbApi.uiConfig.get();

    // clean up old sessions, where no user ended connecting (we do this on app start to avoid handling a cron job)
    await dbApi.session.deleteSessionsNotCompletedByUser();

    const context: Context = {
        "paramsOfBootstrapCore": params,
        dbApi,
        comptoirDuLibreApi
    };

    const oidcClient =
        params.oidcKind === "http" ? await HttpOidcClient.create(oidcParams) : new TestOidcClient(oidcParams);

    const repositoryCheckCache = makeRepositoryCheckCache();
    const discoverSourcesByRepository = makeDiscoverSourcesByRepository({ dbApi });
    const fetchDiscoveredSourcesData = makeFetchDiscoveredSourcesData({ dbApi });

    const useCases: UseCasesUsedOnRouter = {
        getSoftwareFormAutoFillDataFromExternalAndOtherSources:
            makeGetSoftwareFormAutoFillDataFromExternalAndOtherSources(context, {}),
        getUser: makeGetUser({ userRepository: dbApi.user }),
        fetchAndSaveExternalDataForOneSoftwarePackage: makeRefreshExternalDataForSoftware({ dbApi }),
        createSoftware: makeCreateSofware({
            dbApi,
            withUserInput: true,
            resolveRepository,
            discoverSourcesByRepository,
            repositoryCheckCache
        }),
        resolveRepoUrl: makeResolveRepoUrl({
            dbApi,
            resolveRepository,
            discoverSourcesByRepository,
            fetchDiscoveredSourcesData,
            repositoryCheckCache
        }),
        updateSoftware: makeUpdateSoftware(dbApi),
        changingCatalogueStatusSoftware: makeChangingCatalogueStatusSoftware(dbApi),
        adminSources: makeAdminSources({ dbApi }),
        softwareCategories: makeSoftwareCategories({ dbApi }),
        auth: {
            initiateAuth: makeInitiateAuth({ sessionRepository: dbApi.session, oidcClient }),
            handleAuthCallback: makeHandleAuthCallback({
                sessionRepository: dbApi.session,
                userRepository: dbApi.user,
                oidcClient,
                initialAdminEmail: params.initialAdminEmail
            }),
            initiateLogout: makeInitiateLogout({ sessionRepository: dbApi.session, oidcClient }),
            refreshSession: makeRefreshSession({ sessionRepository: dbApi.session, oidcClient })
        }
    };

    return { dbApi, context, useCases };
}
