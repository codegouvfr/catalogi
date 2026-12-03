// SPDX-FileCopyrightText: 2021-2026 DINUM <floss@numerique.gouv.fr>
// SPDX-FileCopyrightText: 2024-2026 Université Grenoble Alpes
// SPDX-License-Identifier: MIT

import type { ApiTypes, TrpcRouterInput } from "api";
import { createSelector, createUsecaseActions } from "redux-clean-architecture";
import type { State as RootState, Thunks } from "../bootstrap";
import { id } from "tsafe";

export const name = "adminSoftwareCategories";

export type State = {
    isLoading: boolean;
    isSaving: boolean;
    categories: ApiTypes.AdminSoftwareCategory[];
};

export const { reducer, actions } = createUsecaseActions({
    name,
    initialState: id<State>({
        isLoading: false,
        isSaving: false,
        categories: []
    }),
    reducers: {
        fetchStarted: state => {
            state.isLoading = true;
        },
        fetchSucceeded: (
            state,
            action: { payload: { categories: ApiTypes.AdminSoftwareCategory[] } }
        ) => {
            state.isLoading = false;
            state.categories = action.payload.categories;
        },
        fetchFailed: state => {
            state.isLoading = false;
        },
        saveStarted: state => {
            state.isSaving = true;
        },
        saveSettled: state => {
            state.isSaving = false;
        },
        // The ui config and the software catalog reload on it.
        categoriesChanged: () => {}
    }
});

const slice = (rootState: RootState) => rootState[name];

export const selectors = {
    main: createSelector(slice, state => state)
};

type Dispatch = Parameters<ReturnType<(typeof thunks)["fetch"]>>[0];
type SillApi = Parameters<ReturnType<(typeof thunks)["fetch"]>>[2]["sillApi"];

async function refetch(dispatch: Dispatch, sillApi: SillApi) {
    try {
        const categories = await sillApi.getAdminSoftwareCategories();
        dispatch(actions.fetchSucceeded({ categories }));
    } catch {
        dispatch(actions.fetchFailed());
    }
}

async function save(dispatch: Dispatch, sillApi: SillApi, run: () => Promise<unknown>) {
    dispatch(actions.saveStarted());
    try {
        await run();
    } finally {
        await refetch(dispatch, sillApi);
        dispatch(actions.saveSettled());
    }
    dispatch(actions.categoriesChanged());
}

export const thunks = {
    fetch:
        () =>
        async (dispatch, _, { sillApi }) => {
            dispatch(actions.fetchStarted());
            await refetch(dispatch, sillApi);
        },
    create:
        (params: TrpcRouterInput["createSoftwareCategory"]) =>
        async (dispatch, _, { sillApi }) =>
            save(dispatch, sillApi, () => sillApi.createSoftwareCategory(params)),
    update:
        (params: TrpcRouterInput["updateSoftwareCategory"]) =>
        async (dispatch, _, { sillApi }) =>
            save(dispatch, sillApi, () => sillApi.updateSoftwareCategory(params)),
    remove:
        (params: TrpcRouterInput["deleteSoftwareCategory"]) =>
        async (dispatch, _, { sillApi }) =>
            save(dispatch, sillApi, () => sillApi.deleteSoftwareCategory(params)),
    merge:
        (params: TrpcRouterInput["mergeSoftwareCategory"]) =>
        async (dispatch, _, { sillApi }) =>
            save(dispatch, sillApi, () => sillApi.mergeSoftwareCategory(params)),
    reorder:
        (params: TrpcRouterInput["reorderSoftwareCategories"]) =>
        async (dispatch, _, { sillApi }) =>
            save(dispatch, sillApi, () => sillApi.reorderSoftwareCategories(params))
} satisfies Thunks;
