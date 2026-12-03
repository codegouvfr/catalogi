// SPDX-FileCopyrightText: 2021-2025 DINUM <floss@numerique.gouv.fr>
// SPDX-FileCopyrightText: 2024-2025 Université Grenoble Alpes
// SPDX-License-Identifier: MIT

import type { Thunks } from "core/bootstrap";
import { assert } from "tsafe/assert";
import { USER_INPUT_SOURCE_SLUG, type ApiTypes } from "api";
import type { Language } from "api";
import { createResolveLocalizedString } from "i18nifty";
import { name, actions, type FormData } from "./state";
import { selectors as sourceSelectors } from "core/usecases/source.slice";

export const thunks = {
    initialize:
        (
            params:
                | {
                      scenario: "create";
                      externalId: string | undefined;
                  }
                | {
                      scenario: "update";
                      softwareId: number;
                  }
        ) =>
        async (...args) => {
            const [dispatch, getState, { sillApi }] = args;

            {
                const state = getState()[name];

                assert(
                    state.stateDescription === "not ready",
                    "The clear function should have been called"
                );

                if (state.isInitializing) {
                    return;
                }
            }

            if (params.scenario === "create" && params.externalId === undefined) {
                dispatch(actions.initializedForCreate());
                return;
            }

            dispatch(actions.initializationStarted());

            switch (params.scenario) {
                case "create":
                    {
                        const { externalId } = params;

                        assert(externalId !== undefined);

                        const { keywords, description, license, image, name } =
                            await dispatch(thunks.getAutofillData({ externalId }));

                        dispatch(
                            actions.initializedForCreateWithPreSelectedSoftware({
                                externalId,
                                name: name ?? "",
                                description: description ?? "",
                                license: license ?? "",
                                image,
                                keywords
                            })
                        );
                    }
                    break;
                case "update":
                    {
                        const software = await sillApi.getSoftwareDetails({
                            softwareId: params.softwareId
                        });

                        assert(software !== undefined);

                        const { resolveLocalizedString } = createResolveLocalizedString({
                            currentLanguage: "fr",
                            fallbackLanguage: "en"
                        });

                        // Pre-fill from the UserInput source only: editors see values
                        // they (or a prior editor) explicitly pinned. Fields only external
                        // sources contribute stay blank; the per-field popover lets the
                        // editor pull from them on demand.
                        const userInputSource = software.dataBySource.find(
                            source => source.kind === USER_INPUT_SOURCE_SLUG
                        );

                        dispatch(
                            actions.initializedForUpdate({
                                softwareSillId: software.id,
                                dataBySource: software.dataBySource,
                                formData: {
                                    step1: {
                                        operatingSystems:
                                            userInputSource?.operatingSystems ??
                                            software.operatingSystems,
                                        runtimePlatforms:
                                            userInputSource?.runtimePlatforms ??
                                            software.runtimePlatforms
                                    },
                                    step2: {
                                        codeRepositoryUrl:
                                            userInputSource?.codeRepositoryUrl,
                                        externalId: software.externalId,
                                        description:
                                            userInputSource?.description === undefined
                                                ? ""
                                                : resolveLocalizedString(
                                                      userInputSource.description
                                                  ),
                                        license: userInputSource?.license ?? "",
                                        name:
                                            userInputSource?.name === undefined
                                                ? resolveLocalizedString(software.name)
                                                : resolveLocalizedString(
                                                      userInputSource.name
                                                  ),
                                        image: userInputSource?.image,
                                        keywords: userInputSource?.keywords ?? [],
                                        categoryIds: software.categoryIds,
                                        // A non-null UserInput value means a prior
                                        // editor explicitly overrode that field, so
                                        // open the form in state 3 for it.
                                        userInputOverrides: {
                                            name: userInputSource?.name !== undefined,
                                            description:
                                                userInputSource?.description !==
                                                undefined,
                                            license:
                                                userInputSource?.license !== undefined,
                                            image: userInputSource?.image !== undefined
                                        }
                                    },
                                    step3: {
                                        customAttributes: software.customAttributes,
                                        protections: software.protections
                                    },
                                    step4: {
                                        similarSoftwares: software.similarSoftwares.map(
                                            similarSoftware => ({
                                                name: similarSoftware.name,
                                                description: similarSoftware.description,
                                                isLibreSoftware:
                                                    similarSoftware.isLibreSoftware,
                                                externalId: similarSoftware.externalId,
                                                sourceSlug: similarSoftware.sourceSlug
                                            })
                                        )
                                    }
                                }
                            })
                        );
                    }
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
    setStep1Data:
        (props: { formDataStep1: FormData["step1"] }) =>
        (...args) => {
            const { formDataStep1 } = props;

            const [dispatch] = args;

            dispatch(actions.step1DataSet({ formDataStep1 }));
        },
    setStep2Data:
        (props: { formDataStep2: FormData["step2"] }) =>
        (...args) => {
            const { formDataStep2 } = props;

            const [dispatch] = args;

            dispatch(actions.step2DataSet({ formDataStep2 }));
        },
    setStep3Data:
        (props: { formDataStep3: FormData["step3"] }) =>
        (...args) => {
            const { formDataStep3 } = props;

            const [dispatch] = args;

            dispatch(actions.step3DataSet({ formDataStep3 }));
        },
    setStep4DataAndSubmit:
        (props: { formDataStep4: FormData["step4"] }) =>
        async (...args) => {
            const { formDataStep4 } = props;

            const [dispatch, getState, { sillApi }] = args;

            const rootState = getState();
            const state = rootState[name];

            assert(state.stateDescription === "ready");

            const lookupSource = sourceSelectors.main(rootState);
            assert(lookupSource !== undefined);

            const { step1, step2, step3 } = state.formData;

            assert(step1 !== undefined);
            assert(step2 !== undefined);
            assert(step3 !== undefined);

            const userInputSource = state.dataBySource.find(
                source => source.kind === USER_INPUT_SOURCE_SLUG
            );

            const formData: ApiTypes.SoftwareFormData = {
                operatingSystems: step1.operatingSystems,
                runtimePlatforms: step1.runtimePlatforms,
                externalIdForSource: step2.externalId,
                sourceSlug: lookupSource.slug,
                name: step2.name,
                nameOverride: step2.userInputOverrides.name ? step2.name : null,
                description: step2.userInputOverrides.description
                    ? step2.description
                    : null,
                license: step2.userInputOverrides.license ? step2.license : null,
                customAttributes: step3.customAttributes,
                protections: step3.protections,
                similarSoftwareExternalDataItems: formDataStep4.similarSoftwares.map(
                    ({ externalId, sourceSlug, name, description, isLibreSoftware }) => ({
                        externalId,
                        sourceSlug: sourceSlug ?? lookupSource.slug,
                        name,
                        description,
                        isLibreSoftware
                    })
                ),
                image: step2.userInputOverrides.image ? (step2.image ?? null) : null,
                keywords: step2.keywords,
                categoryIds: step2.categoryIds,
                isLibreSoftware: userInputSource?.isLibreSoftware ?? null,
                url: userInputSource?.url ?? null,
                codeRepositoryUrl: step2.codeRepositoryUrl || null,
                softwareHelp: userInputSource?.softwareHelp ?? null,
                latestVersion: userInputSource?.latestVersion
                    ? {
                          version: userInputSource.latestVersion.version ?? null,
                          releaseDate: userInputSource.latestVersion.releaseDate ?? null
                      }
                    : null,
                programmingLanguages: userInputSource?.programmingLanguages
            };

            dispatch(actions.submissionStarted());

            try {
                await (state.softwareSillId !== undefined
                    ? sillApi.updateSoftware({
                          softwareSillId: state.softwareSillId,
                          formData
                      })
                    : sillApi.createSoftware({
                          formData
                      }));

                dispatch(actions.formSubmitted({ name: step2.name }));
            } finally {
                dispatch(actions.submissionEnded());
            }
        },
    returnToPreviousStep:
        () =>
        (...args) => {
            const [dispatch] = args;

            dispatch(actions.navigatedToPreviousStep());
        },
    getExternalSoftwareOptions:
        (props: { queryString: string; language: Language }) =>
        async (...args) => {
            const { queryString, language } = props;

            const [, , { sillApi }] = args;

            return await sillApi.getExternalSoftwareOptions({ queryString, language });
        },
    resolveRepoUrl:
        (props: { url: string }) =>
        (...args) => {
            const { url } = props;

            const [, , extraArg] = args;

            return extraArg.sillApi.resolveRepoUrl({ url });
        },
    getAutofillData:
        (props: { externalId: string }) =>
        (...args) => {
            const { externalId } = props;

            const [, , extraArg] = args;

            return extraArg.sillApi.getSoftwareFormAutoFillDataFromExternalSoftwareAndOtherSources(
                { externalId }
            );
        }
} satisfies Thunks;
