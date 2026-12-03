// SPDX-FileCopyrightText: 2021-2025 DINUM <floss@numerique.gouv.fr>
// SPDX-FileCopyrightText: 2024-2025 Université Grenoble Alpes
// SPDX-License-Identifier: MIT

import type { SillApi } from "../ports/SillApi";
import {
    createTRPCProxyClient,
    httpBatchLink,
    loggerLink,
    TRPCClientError,
    type TRPCLink
} from "@trpc/client";
import type { TrpcRouter } from "api";
import superjson from "superjson";
import memoize from "memoizee";
import * as Sentry from "@sentry/react";

// updateSource carries source credentials: its calls are not logged.
const loggerLinkWithoutCredentials: TRPCLink<TrpcRouter> = runtime => {
    const log = loggerLink<TrpcRouter>()(runtime);
    return opts => (opts.op.path === "updateSource" ? opts.next(opts.op) : log(opts));
};

export function createSillApi(params: { url: string }): SillApi {
    const { url } = params;

    const trpcClient = createTRPCProxyClient<TrpcRouter>({
        transformer: superjson,
        links: [
            loggerLinkWithoutCredentials,
            httpBatchLink({
                url,
                fetch(url, options) {
                    return fetch(url, options).catch(error => {
                        Sentry.captureException(error, {
                            contexts: {
                                trpc: {
                                    url: url.toString()
                                }
                            }
                        });
                        throw error;
                    });
                }
            })
        ]
    });

    const captureError = (err: any) => {
        if (err instanceof TRPCClientError) {
            Sentry.captureException(err, {
                contexts: {
                    trpc: {
                        data: err.data,
                        message: err.message
                    }
                }
            });
        } else {
            Sentry.captureException(err);
        }
    };

    const errorHandler = (err: any) => {
        captureError(err);

        if (err.shape?.message) {
            alert(err.shape.message);
        } else {
            alert("An unknown error occurred");
        }
        throw err;
    };

    // Categories reach the web app through the ui config, and their links through the software list.
    const clearCategoryCaches = () => {
        sillApi.getUiConfig.clear();
        sillApi.getSoftwareList.clear();
    };

    const sillApi: SillApi = {
        getLookupSource: memoize(() => trpcClient.getLookupSource.query(), {
            promise: true
        }),
        getCurrentUser: memoize(() => trpcClient.getCurrentUser.query(), {
            promise: true,
            maxAge: 5 * 60 * 1000 // 5 minutes cache
        }),
        getExternalSoftwareDataOrigin: memoize(
            () => trpcClient.getExternalSoftwareDataOrigin.query(),
            { promise: true }
        ),
        getRedirectUrl: params => trpcClient.getRedirectUrl.query(params),
        getUiConfig: memoize(() => trpcClient.getUiConfig.query(), {
            promise: true
        }),
        getApiVersion: memoize(() => trpcClient.getApiVersion.query(), {
            promise: true
        }),
        getOidcManageProfileUrl: memoize(
            () => trpcClient.getOidcManageProfileUrl.query(),
            {
                promise: true
            }
        ),
        getSoftwareList: memoize(() => trpcClient.getSoftwareList.query(), {
            promise: true
        }),
        getSoftwareDetails: params => trpcClient.getSoftwareDetails.query(params),
        getInstances: memoize(() => trpcClient.getInstances.query(), {
            promise: true
        }),
        getExternalSoftwareOptions: params =>
            trpcClient.getExternalSoftwareOptions.query(params),
        getSoftwareFormAutoFillDataFromExternalSoftwareAndOtherSources: params =>
            trpcClient.getSoftwareFormAutoFillDataFromExternalSoftwareAndOtherSources.query(
                params
            ),
        resolveRepoUrl: params => trpcClient.resolveRepoUrl.query(params),
        createSoftware: async params => {
            const out = await trpcClient.createSoftware
                .mutate(params)
                .catch(errorHandler);

            sillApi.getSoftwareList.clear();

            return out;
        },
        updateSoftware: async params => {
            const out = await trpcClient.updateSoftware
                .mutate(params)
                .catch(errorHandler);

            sillApi.getSoftwareList.clear();

            return out;
        },
        createUserOrReferent: async params => {
            const out = await trpcClient.createUserOrReferent
                .mutate(params)
                .catch(errorHandler);

            sillApi.getTotalReferentCount.clear();
            sillApi.getUsers.clear();
            sillApi.getSoftwareList.clear();

            return out;
        },
        removeUserOrReferent: async params => {
            const out = await trpcClient.removeUserOrReferent
                .mutate(params)
                .catch(errorHandler);

            sillApi.getTotalReferentCount.clear();
            sillApi.getUsers.clear();
            sillApi.getSoftwareList.clear();

            return out;
        },
        createInstance: async params => {
            const out = await trpcClient.createInstance
                .mutate(params)
                .catch(errorHandler);

            sillApi.getInstances.clear();

            return out;
        },
        updateInstance: async params => {
            const out = await trpcClient.updateInstance
                .mutate(params)
                .catch(errorHandler);

            sillApi.getInstances.clear();

            return out;
        },
        getUsers: memoize(() => trpcClient.getUsers.query(), { promise: true }),
        updateEmail: async params => {
            const out = await trpcClient.updateEmail.mutate(params).catch(errorHandler);

            sillApi.getUsers.clear();

            return out;
        },
        getAllOrganizations: memoize(() => trpcClient.getAllOrganizations.query(), {
            promise: true
        }),
        getTotalReferentCount: memoize(() => trpcClient.getTotalReferentCount.query(), {
            promise: true
        }),
        getRegisteredUserCount: memoize(() => trpcClient.getRegisteredUserCount.query(), {
            promise: true
        }),
        getUser: params => trpcClient.getUser.query(params),
        getIsUserProfilePublic: params => trpcClient.getIsUserProfilePublic.query(params),
        updateUserProfile: async params => {
            await trpcClient.updateUserProfile.mutate(params).catch(errorHandler);
            sillApi.getUsers.clear();
        },
        unreferenceSoftware: async params => {
            const newStatus = await trpcClient.unreferenceSoftware
                .mutate(params)
                .catch(errorHandler);

            sillApi.getSoftwareList.clear();
            return newStatus;
        },
        getAttributeDefinitions: memoize(
            () => trpcClient.getAttributeDefinitions.query(),
            { promise: true }
        ),
        createAttributeDefinition: async params => {
            const out = await trpcClient.createAttributeDefinition
                .mutate(params)
                .catch(errorHandler);

            sillApi.getAttributeDefinitions.clear();
            sillApi.getUiConfig.clear();

            return out;
        },
        updateAttributeDefinition: async params => {
            const out = await trpcClient.updateAttributeDefinition
                .mutate(params)
                .catch(errorHandler);

            sillApi.getAttributeDefinitions.clear();
            sillApi.getUiConfig.clear();

            return out;
        },
        reorderAttributeDefinitions: async params => {
            const out = await trpcClient.reorderAttributeDefinitions
                .mutate(params)
                .catch(errorHandler);

            sillApi.getAttributeDefinitions.clear();
            sillApi.getUiConfig.clear();

            return out;
        },
        getAdminSoftwareCategories: () => trpcClient.getAdminSoftwareCategories.query(),
        createSoftwareCategory: async params => {
            const out = await trpcClient.createSoftwareCategory
                .mutate(params)
                .catch(errorHandler);

            clearCategoryCaches();

            return out;
        },
        updateSoftwareCategory: async params => {
            const out = await trpcClient.updateSoftwareCategory
                .mutate(params)
                .catch(errorHandler);

            clearCategoryCaches();

            return out;
        },
        deleteSoftwareCategory: async params => {
            const out = await trpcClient.deleteSoftwareCategory
                .mutate(params)
                .catch(errorHandler);

            clearCategoryCaches();

            return out;
        },
        mergeSoftwareCategory: async params => {
            const out = await trpcClient.mergeSoftwareCategory
                .mutate(params)
                .catch(errorHandler);

            clearCategoryCaches();

            return out;
        },
        reorderSoftwareCategories: async params => {
            const out = await trpcClient.reorderSoftwareCategories
                .mutate(params)
                .catch(errorHandler);

            clearCategoryCaches();

            return out;
        },
        updateUiConfig: async params => {
            const out = await trpcClient.updateUiConfig.mutate(params).catch(error => {
                captureError(error);
                throw error;
            });

            sillApi.getUiConfig.clear();

            return out;
        },
        getAdminSources: () => trpcClient.getAdminSources.query(),
        updateSource: params =>
            trpcClient.updateSource.mutate(params).catch(errorHandler),
        setLookupSource: async params => {
            await trpcClient.setLookupSource.mutate(params).catch(errorHandler);

            sillApi.getLookupSource.clear();
            sillApi.getExternalSoftwareDataOrigin.clear();
        },
        reorderSourceCategories: async params => {
            await trpcClient.reorderSourceCategories.mutate(params).catch(errorHandler);

            // The merge of external data follows the new order.
            sillApi.getSoftwareList.clear();
        },
        // Not alerted: its outcome is only shown in the source form.
        checkSourceConnection: params =>
            trpcClient.checkSourceConnection.mutate(params).catch(error => {
                captureError(error);
                throw error;
            })
    };

    return sillApi;
}
