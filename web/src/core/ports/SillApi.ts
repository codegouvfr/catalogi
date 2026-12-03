// SPDX-FileCopyrightText: 2021-2025 DINUM <floss@numerique.gouv.fr>
// SPDX-FileCopyrightText: 2024-2025 Université Grenoble Alpes
// SPDX-License-Identifier: MIT

import { assert, type Equals } from "tsafe/assert";
import type { TrpcRouterInput, TrpcRouterOutput } from "api";

export type SillApi = {
    getCurrentUser: {
        (
            params: TrpcRouterInput["getCurrentUser"]
        ): Promise<TrpcRouterOutput["getCurrentUser"]>;
        clear: () => void;
    };
    getLookupSource: {
        (
            params: TrpcRouterInput["getLookupSource"]
        ): Promise<TrpcRouterOutput["getLookupSource"]>;
        clear: () => void;
    };
    getExternalSoftwareDataOrigin: {
        (
            params: TrpcRouterInput["getExternalSoftwareDataOrigin"]
        ): Promise<TrpcRouterOutput["getExternalSoftwareDataOrigin"]>;
        clear: () => void;
    };
    getRedirectUrl: (
        params: TrpcRouterInput["getRedirectUrl"]
    ) => Promise<TrpcRouterOutput["getRedirectUrl"]>;
    getUiConfig: {
        (
            params: TrpcRouterInput["getUiConfig"]
        ): Promise<TrpcRouterOutput["getUiConfig"]>;
        clear: () => void;
    };
    getApiVersion: {
        (
            params: TrpcRouterInput["getApiVersion"]
        ): Promise<TrpcRouterOutput["getApiVersion"]>;
        clear: () => void;
    };
    getOidcManageProfileUrl: {
        (
            params: TrpcRouterInput["getOidcManageProfileUrl"]
        ): Promise<TrpcRouterOutput["getOidcManageProfileUrl"]>;
        clear: () => void;
    };
    getSoftwareList: {
        (
            params: TrpcRouterInput["getSoftwareList"]
        ): Promise<TrpcRouterOutput["getSoftwareList"]>;
        clear: () => void;
    };
    getSoftwareDetails: (
        params: TrpcRouterInput["getSoftwareDetails"]
    ) => Promise<TrpcRouterOutput["getSoftwareDetails"]>;
    getInstances: {
        (): Promise<TrpcRouterOutput["getInstances"]>;
        clear: () => void;
    };
    getExternalSoftwareOptions: (
        params: TrpcRouterInput["getExternalSoftwareOptions"]
    ) => Promise<TrpcRouterOutput["getExternalSoftwareOptions"]>;
    getSoftwareFormAutoFillDataFromExternalSoftwareAndOtherSources: (
        params: TrpcRouterInput["getSoftwareFormAutoFillDataFromExternalSoftwareAndOtherSources"]
    ) => Promise<
        TrpcRouterOutput["getSoftwareFormAutoFillDataFromExternalSoftwareAndOtherSources"]
    >;
    resolveRepoUrl: (
        params: TrpcRouterInput["resolveRepoUrl"]
    ) => Promise<TrpcRouterOutput["resolveRepoUrl"]>;
    createSoftware: (
        params: TrpcRouterInput["createSoftware"]
    ) => Promise<TrpcRouterOutput["createSoftware"]>;
    updateSoftware: (
        params: TrpcRouterInput["updateSoftware"]
    ) => Promise<TrpcRouterOutput["updateSoftware"]>;
    createUserOrReferent: (
        params: TrpcRouterInput["createUserOrReferent"]
    ) => Promise<TrpcRouterOutput["createUserOrReferent"]>;
    removeUserOrReferent: (
        params: TrpcRouterInput["removeUserOrReferent"]
    ) => Promise<TrpcRouterOutput["removeUserOrReferent"]>;
    createInstance: (
        params: TrpcRouterInput["createInstance"]
    ) => Promise<TrpcRouterOutput["createInstance"]>;
    updateInstance: (
        params: TrpcRouterInput["updateInstance"]
    ) => Promise<TrpcRouterOutput["updateInstance"]>;
    getUsers: {
        (params: TrpcRouterInput["getUsers"]): Promise<TrpcRouterOutput["getUsers"]>;
        clear: () => void;
    };
    updateEmail: (
        params: TrpcRouterInput["updateEmail"]
    ) => Promise<TrpcRouterOutput["updateEmail"]>;

    getAllOrganizations: {
        (
            params: TrpcRouterInput["getAllOrganizations"]
        ): Promise<TrpcRouterOutput["getAllOrganizations"]>;
        clear: () => void;
    };
    getTotalReferentCount: {
        (
            params: TrpcRouterInput["getTotalReferentCount"]
        ): Promise<TrpcRouterOutput["getTotalReferentCount"]>;
        clear: () => void;
    };
    getRegisteredUserCount: {
        (
            params: TrpcRouterInput["getRegisteredUserCount"]
        ): Promise<TrpcRouterOutput["getRegisteredUserCount"]>;
        clear: () => void;
    };
    getIsUserProfilePublic: (
        params: TrpcRouterInput["getIsUserProfilePublic"]
    ) => Promise<TrpcRouterOutput["getIsUserProfilePublic"]>;
    getUser: (params: TrpcRouterInput["getUser"]) => Promise<TrpcRouterOutput["getUser"]>;
    updateUserProfile: (
        params: TrpcRouterInput["updateUserProfile"]
    ) => Promise<TrpcRouterOutput["updateUserProfile"]>;
    unreferenceSoftware: (
        params: TrpcRouterInput["unreferenceSoftware"]
    ) => Promise<TrpcRouterOutput["unreferenceSoftware"]>;
    getAttributeDefinitions: {
        (
            params: TrpcRouterInput["getAttributeDefinitions"]
        ): Promise<TrpcRouterOutput["getAttributeDefinitions"]>;
        clear: () => void;
    };
    createAttributeDefinition: (
        params: TrpcRouterInput["createAttributeDefinition"]
    ) => Promise<TrpcRouterOutput["createAttributeDefinition"]>;
    updateAttributeDefinition: (
        params: TrpcRouterInput["updateAttributeDefinition"]
    ) => Promise<TrpcRouterOutput["updateAttributeDefinition"]>;
    reorderAttributeDefinitions: (
        params: TrpcRouterInput["reorderAttributeDefinitions"]
    ) => Promise<TrpcRouterOutput["reorderAttributeDefinitions"]>;
    getAdminSoftwareCategories: (
        params: TrpcRouterInput["getAdminSoftwareCategories"]
    ) => Promise<TrpcRouterOutput["getAdminSoftwareCategories"]>;
    createSoftwareCategory: (
        params: TrpcRouterInput["createSoftwareCategory"]
    ) => Promise<TrpcRouterOutput["createSoftwareCategory"]>;
    updateSoftwareCategory: (
        params: TrpcRouterInput["updateSoftwareCategory"]
    ) => Promise<TrpcRouterOutput["updateSoftwareCategory"]>;
    deleteSoftwareCategory: (
        params: TrpcRouterInput["deleteSoftwareCategory"]
    ) => Promise<TrpcRouterOutput["deleteSoftwareCategory"]>;
    mergeSoftwareCategory: (
        params: TrpcRouterInput["mergeSoftwareCategory"]
    ) => Promise<TrpcRouterOutput["mergeSoftwareCategory"]>;
    reorderSoftwareCategories: (
        params: TrpcRouterInput["reorderSoftwareCategories"]
    ) => Promise<TrpcRouterOutput["reorderSoftwareCategories"]>;
    updateUiConfig: (
        params: TrpcRouterInput["updateUiConfig"]
    ) => Promise<TrpcRouterOutput["updateUiConfig"]>;
    getAdminSources: (
        params: TrpcRouterInput["getAdminSources"]
    ) => Promise<TrpcRouterOutput["getAdminSources"]>;
    updateSource: (
        params: TrpcRouterInput["updateSource"]
    ) => Promise<TrpcRouterOutput["updateSource"]>;
    setLookupSource: (
        params: TrpcRouterInput["setLookupSource"]
    ) => Promise<TrpcRouterOutput["setLookupSource"]>;
    reorderSourceCategories: (
        params: TrpcRouterInput["reorderSourceCategories"]
    ) => Promise<TrpcRouterOutput["reorderSourceCategories"]>;
    checkSourceConnection: (
        params: TrpcRouterInput["checkSourceConnection"]
    ) => Promise<TrpcRouterOutput["checkSourceConnection"]>;
};

//NOTE: We make sure we don't forget queries
{
    type X = Exclude<keyof SillApi, keyof TrpcRouterInput>;
    type Y = Exclude<keyof TrpcRouterInput, keyof SillApi>;

    assert<Equals<X, never>>();
    assert<Equals<Y, never>>();
}
