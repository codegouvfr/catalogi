// SPDX-FileCopyrightText: 2021-2025 DINUM <floss@numerique.gouv.fr>
// SPDX-FileCopyrightText: 2024-2025 Université Grenoble Alpes
// SPDX-License-Identifier: MIT

import type { FetchAndSaveExternalData, FetchAndSaveExternalDataForSoftware } from "./refreshExternalData";
import type { GetUser } from "./getUser";
import type { GetSoftwareFormAutoFillDataFromExternalAndOtherSources } from "./getSoftwareFormAutoFillDataFromExternalAndOtherSources";
import type { CreateSoftware } from "./createSoftware";
import type { UpdateSoftware } from "./updateSoftware";
import type { ChangingCatalogueStatusSoftware } from "./unreferenceSoftware";
import type { ResolveRepoUrl } from "./resolveRepoUrl";
import type { AdminSourcesUseCases } from "./adminSources";
import type { SoftwareCategoriesUseCases } from "./softwareCategories";
import { ImportFromSource } from "./importFromSource";
import { InitiateAuth } from "./auth/initiateAuth";
import { HandleAuthCallback } from "./auth/handleAuthCallback";
import { InitiateLogout } from "./auth/logout";
import { RefreshSession } from "./auth/refreshSession";

export type UseCases = {
    getSoftwareFormAutoFillDataFromExternalAndOtherSources: GetSoftwareFormAutoFillDataFromExternalAndOtherSources;
    fetchAndSaveExternalDataForAllSoftware: FetchAndSaveExternalData;
    fetchAndSaveExternalDataForOneSoftwarePackage: FetchAndSaveExternalDataForSoftware;
    getUser: GetUser;
    auth: {
        initiateAuth: InitiateAuth;
        handleAuthCallback: HandleAuthCallback;
        initiateLogout: InitiateLogout;
        refreshSession: RefreshSession;
    };
    importFromSource: ImportFromSource;
    createSoftware: CreateSoftware;
    updateSoftware: UpdateSoftware;
    changingCatalogueStatusSoftware: ChangingCatalogueStatusSoftware;
    resolveRepoUrl: ResolveRepoUrl;
    adminSources: AdminSourcesUseCases;
    softwareCategories: SoftwareCategoriesUseCases;
};
