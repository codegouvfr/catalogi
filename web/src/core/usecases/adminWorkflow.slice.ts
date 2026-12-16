// SPDX-FileCopyrightText: 2021-2026 DINUM <floss@numerique.gouv.fr>
// SPDX-FileCopyrightText: 2024-2026 Université Grenoble Alpes
// SPDX-License-Identifier: MIT

import type { TrpcRouterInput } from "api";
import { createSelector, createUsecaseActions } from "redux-clean-architecture";
import type { State as RootState, Thunks } from "../bootstrap";
import { id } from "tsafe";

export const name = "adminWorkflow";

export type State = {
    isLoadingScripts: boolean;
    hasScriptsLoadFailed: boolean;
    scripts: string[];
    isRunning: boolean;
    lastRunMessage: string | undefined;
};

export const { reducer, actions } = createUsecaseActions({
    name,
    initialState: id<State>({
        isLoadingScripts: false,
        hasScriptsLoadFailed: false,
        scripts: [],
        isRunning: false,
        lastRunMessage: undefined
    }),
    reducers: {
        fetchScriptsStarted: state => {
            state.isLoadingScripts = true;
        },
        fetchScriptsSucceeded: (state, action: { payload: { scripts: string[] } }) => {
            state.isLoadingScripts = false;
            state.hasScriptsLoadFailed = false;
            state.scripts = action.payload.scripts;
        },
        fetchScriptsFailed: state => {
            state.isLoadingScripts = false;
            state.hasScriptsLoadFailed = true;
        },
        runStarted: state => {
            state.isRunning = true;
            state.lastRunMessage = undefined;
        },
        runSucceeded: (state, action: { payload: { message: string } }) => {
            state.isRunning = false;
            state.lastRunMessage = action.payload.message;
        },
        runFailed: state => {
            state.isRunning = false;
        },
        // The software catalog reloads on it: statuses may have changed.
        workflowRunCompleted: () => {}
    }
});

const slice = (rootState: RootState) => rootState[name];

export const selectors = {
    main: createSelector(slice, state => state)
};

export const thunks = {
    fetchScripts:
        () =>
        async (dispatch, _, { sillApi }) => {
            dispatch(actions.fetchScriptsStarted());
            try {
                const scripts = await sillApi.getStatusWorkflowScripts();
                dispatch(actions.fetchScriptsSucceeded({ scripts }));
            } catch {
                dispatch(actions.fetchScriptsFailed());
            }
        },
    runScript:
        (params: TrpcRouterInput["runStatusWorkflowScript"]) =>
        async (dispatch, _, { sillApi }) => {
            dispatch(actions.runStarted());
            try {
                const { message } = await sillApi.runStatusWorkflowScript(params);
                dispatch(actions.runSucceeded({ message }));
            } catch {
                dispatch(actions.runFailed());
            } finally {
                // Statuses may have changed, even partially on batch failure.
                dispatch(actions.workflowRunCompleted());
            }
        }
} satisfies Thunks;
