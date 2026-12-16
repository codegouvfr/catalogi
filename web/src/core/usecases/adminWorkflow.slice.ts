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
    selectedScriptName: string | undefined;
    pageSize: number;
    page: number;
    isRefreshingExternalData: boolean;
    lastRefreshMessage: string | undefined;
    isChangingStatus: boolean;
    lastStatusChangeMessage: string | undefined;
};

export const pageSizeOptions = [10, 20, 50, 100] as const;
export const defaultPageSize = 20;
export const defaultPage = 1;

export const { reducer, actions } = createUsecaseActions({
    name,
    initialState: id<State>({
        isLoadingScripts: false,
        hasScriptsLoadFailed: false,
        scripts: [],
        isRunning: false,
        lastRunMessage: undefined,
        selectedScriptName: undefined,
        pageSize: defaultPageSize,
        page: defaultPage,
        isRefreshingExternalData: false,
        lastRefreshMessage: undefined,
        isChangingStatus: false,
        lastStatusChangeMessage: undefined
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
        scriptNameChanged: (
            state,
            action: { payload: { scriptName: string | undefined } }
        ) => {
            state.selectedScriptName = action.payload.scriptName;
        },
        pageSizeChanged: (state, action: { payload: { pageSize: number } }) => {
            state.pageSize = action.payload.pageSize;
        },
        pageChanged: (state, action: { payload: { page: number } }) => {
            state.page = action.payload.page;
        },
        runSucceeded: (
            state,
            action: { payload: { message: string; scriptName: string } }
        ) => {
            state.isRunning = false;
            state.lastRunMessage = action.payload.message;
            state.selectedScriptName = action.payload.scriptName;
        },
        runFailed: state => {
            state.isRunning = false;
        },
        refreshExternalDataStarted: state => {
            state.isRefreshingExternalData = true;
            state.lastRefreshMessage = undefined;
        },
        refreshExternalDataSucceeded: (
            state,
            action: { payload: { message: string } }
        ) => {
            state.isRefreshingExternalData = false;
            state.lastRefreshMessage = action.payload.message;
        },
        refreshExternalDataFailed: state => {
            state.isRefreshingExternalData = false;
        },
        statusChangeStarted: state => {
            state.isChangingStatus = true;
            state.lastStatusChangeMessage = undefined;
        },
        statusChangeSucceeded: (state, action: { payload: { message: string } }) => {
            state.isChangingStatus = false;
            state.lastStatusChangeMessage = action.payload.message;
        },
        statusChangeFailed: state => {
            state.isChangingStatus = false;
        },
        // The software catalog reloads on it: statuses may have changed.
        workflowRunCompleted: () => {},
        // The software catalog reloads on it: external data may have changed.
        externalDataRefreshed: () => {},
        // The software catalog reloads on it: statuses may have changed.
        statusChangeCompleted: () => {}
    }
});

const slice = (rootState: RootState) => rootState[name];

export const selectors = {
    main: createSelector(slice, state => state)
};

export const thunks = {
    setScriptName: (scriptName: string) => async dispatch => {
        dispatch(
            actions.scriptNameChanged({
                scriptName: scriptName === "" ? undefined : scriptName
            })
        );
    },
    setPageSize: (pageSize: number) => async dispatch => {
        dispatch(actions.pageSizeChanged({ pageSize }));
    },
    setPage: (page: number) => async dispatch => {
        dispatch(actions.pageChanged({ page }));
    },
    refreshExternalData:
        (softwareIds: number[]) =>
        async (dispatch, _, { sillApi }) => {
            dispatch(actions.refreshExternalDataStarted());
            try {
                const { message } = await sillApi.refreshExternalDataForSoftwarePackages({
                    softwareIds
                });
                dispatch(actions.refreshExternalDataSucceeded({ message }));
            } catch {
                dispatch(actions.refreshExternalDataFailed());
            } finally {
                dispatch(actions.externalDataRefreshed());
            }
        },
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
                dispatch(
                    actions.runSucceeded({ message, scriptName: params.scriptName })
                );
            } catch {
                dispatch(actions.runFailed());
            } finally {
                // Statuses may have changed, even partially on batch failure.
                dispatch(actions.workflowRunCompleted());
            }
        },
    changeStatuses:
        (params: TrpcRouterInput["changeSoftwareStatuses"]) =>
        async (dispatch, _, { sillApi }) => {
            dispatch(actions.statusChangeStarted());
            try {
                const { message } = await sillApi.changeSoftwareStatuses(params);
                dispatch(actions.statusChangeSucceeded({ message }));
            } catch {
                dispatch(actions.statusChangeFailed());
            } finally {
                // Statuses may have changed, even partially on batch failure.
                dispatch(actions.statusChangeCompleted());
            }
        }
} satisfies Thunks;
