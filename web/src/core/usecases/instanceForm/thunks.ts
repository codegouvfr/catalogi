// SPDX-FileCopyrightText: 2021-2025 DINUM <floss@numerique.gouv.fr>
// SPDX-FileCopyrightText: 2024-2025 Université Grenoble Alpes
// SPDX-License-Identifier: MIT

import type { Thunks } from "core/bootstrap";
import { assert } from "tsafe/assert";
import type { ApiTypes } from "api";
import { createResolveLocalizedString } from "i18nifty";
import { name, actions } from "./state";

export const thunks = {
    initialize:
        (
            params:
                | {
                      type: "update";
                      instanceId: number;
                  }
                | {
                      type: "create";
                      softwareId: number | undefined;
                  }
        ) =>
        async (...args) => {
            const [dispatch, getState, { catalogiApi }] = args;

            const state = getState();
            const { currentUser } = state.userAuthentication;

            {
                const instanceFormState = state[name];

                assert(
                    instanceFormState.stateDescription === "not ready",
                    "The clear function should have been called"
                );

                if (instanceFormState.isInitializing) {
                    return;
                }
            }

            dispatch(actions.initializationStarted());

            const softwares = await catalogiApi.getSoftwareList();

            const { resolveLocalizedString } = createResolveLocalizedString({
                currentLanguage: "fr",
                fallbackLanguage: "en"
            });

            const allSoftwares = softwares.map(({ name, id, description }) => ({
                description: resolveLocalizedString(description),
                softwareId: id,
                name: resolveLocalizedString(name)
            }));

            switch (params.type) {
                case "update":
                    const instance = (await catalogiApi.getInstances()).find(
                        instance => instance.id === params.instanceId
                    );

                    assert(instance !== undefined);

                    dispatch(
                        actions.initializationCompleted({
                            allSoftwares,
                            preFillData: {
                                type: "update",
                                instanceId: instance.id,
                                mainSoftwareId: instance.mainSoftwareId,
                                organization: instance.organization,
                                instanceUrl: instance.instanceUrl,
                                isPublic: instance.isPublic,
                                targetAudience: instance.targetAudience
                            }
                        })
                    );

                    break;
                case "create":
                    const software =
                        params.softwareId === undefined
                            ? undefined
                            : softwares.find(
                                  software => software.id === params.softwareId
                              );

                    assert(currentUser);

                    const { user } = await catalogiApi.getUser({ email: currentUser.email });

                    dispatch(
                        actions.initializationCompleted({
                            allSoftwares,
                            preFillData:
                                software === undefined
                                    ? undefined
                                    : {
                                          type: "navigated from software form",
                                          justRegisteredSoftwareId: software.id,
                                          userOrganization: user.organization
                                      }
                        })
                    );

                    break;
            }
        },
    clear:
        () =>
        (...args) => {
            const [dispatch, getState] = args;

            {
                const state = getState()[name];

                if (state.stateDescription === "not ready") {
                    return;
                }
            }

            dispatch(actions.cleared());
        },
    completeStep1:
        (props: { mainSoftwareId: number }) =>
        (...args) => {
            const { mainSoftwareId } = props;

            const [dispatch] = args;

            dispatch(
                actions.step1Completed({
                    step1Data: { mainSoftwareId }
                })
            );
        },
    submit:
        (props: {
            targetAudience: string;
            organization: string;
            instanceUrl: string | undefined;
            isPublic: boolean;
        }) =>
        async (...args) => {
            const { targetAudience, instanceUrl, organization, isPublic } = props;

            const [dispatch, getState, { catalogiApi }] = args;

            const state = getState()[name];

            assert(state.stateDescription === "ready");

            const { step1Data } = state;

            assert(step1Data !== undefined);

            const formData: ApiTypes.InstanceFormData = {
                mainSoftwareId: step1Data.mainSoftwareId,
                organization,
                instanceUrl,
                targetAudience,
                isPublic
            };

            let instanceId =
                state.preFillData?.type !== "update"
                    ? undefined
                    : state.preFillData.instanceId;

            dispatch(actions.submissionStarted());

            if (instanceId !== undefined) {
                await catalogiApi.updateInstance({
                    formData,
                    instanceId
                });
            } else {
                instanceId = (
                    await catalogiApi.createInstance({
                        formData
                    })
                ).instanceId;
            }

            const software = (await catalogiApi.getSoftwareList()).find(
                software => software.id === formData.mainSoftwareId
            );

            assert(software !== undefined);

            const { resolveLocalizedString: resolve } = createResolveLocalizedString({
                currentLanguage: "fr",
                fallbackLanguage: "en"
            });

            dispatch(actions.formSubmitted({ name: resolve(software.name) }));
        },
    returnToPreviousStep:
        () =>
        (...args) => {
            const [dispatch] = args;

            dispatch(actions.navigatedToPreviousStep());
        }
} satisfies Thunks;
