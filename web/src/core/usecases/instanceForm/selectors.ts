// SPDX-FileCopyrightText: 2021-2025 DINUM <floss@numerique.gouv.fr>
// SPDX-FileCopyrightText: 2024-2025 Université Grenoble Alpes
// SPDX-License-Identifier: MIT

import type { State as RootState } from "core/bootstrap";
import { createSelector } from "redux-clean-architecture";
import { name } from "./state";
import { assert } from "tsafe/assert";

const readyState = (rootState: RootState) => {
    const state = rootState[name];

    if (state.stateDescription === "not ready") {
        return undefined;
    }

    return state;
};

const step = createSelector(readyState, readyState => readyState?.step);

const initializationData = createSelector(
    readyState,
    (
        readyState
    ):
        | undefined
        | {
              mainSoftwareId: number | undefined;
              organization: string | undefined;
              targetAudience: string | undefined;
              instanceUrl: string | undefined;
              isPublic: boolean | null;
          } => {
        if (readyState === undefined) {
            return undefined;
        }

        const { preFillData } = readyState;

        if (preFillData === undefined) {
            return {
                mainSoftwareId: undefined,
                organization: undefined,
                targetAudience: undefined,
                instanceUrl: undefined,
                isPublic: null
            };
        }

        switch (preFillData.type) {
            case "update":
                return {
                    mainSoftwareId: preFillData.mainSoftwareId,
                    organization: preFillData.organization,
                    targetAudience: preFillData.targetAudience,
                    instanceUrl: preFillData.instanceUrl,
                    isPublic: preFillData.isPublic
                };
            case "navigated from software form":
                return {
                    mainSoftwareId: preFillData.justRegisteredSoftwareId,
                    organization: undefined,
                    instanceUrl: undefined,
                    targetAudience: undefined,
                    isPublic: null
                };
        }
    }
);

const isSubmitting = createSelector(
    readyState,
    readyState => readyState?.isSubmitting ?? false
);

const allSoftwares = createSelector(
    readyState,
    readyState => readyState?.allSoftwares
);

const isLastStep = createSelector(readyState, readyState => readyState?.step === 2);

const isReady = createSelector(readyState, readyState => readyState !== undefined);

const main = createSelector(
    isReady,
    step,
    initializationData,
    allSoftwares,
    isSubmitting,
    isLastStep,
    (isReady, step, initializationData, allSoftwares, isSubmitting, isLastStep) => {
        if (!isReady)
            return {
                isReady: false as const
            };

        assert(step !== undefined);
        assert(initializationData !== undefined);
        assert(allSoftwares !== undefined);
        assert(isSubmitting !== undefined);
        assert(isLastStep !== undefined);

        return {
            isReady: true as const,
            step,
            initializationData,
            allSoftwares,
            isSubmitting,
            isLastStep
        };
    }
);

export const selectors = { main };
