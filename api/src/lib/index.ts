// SPDX-FileCopyrightText: 2021-2025 DINUM <floss@numerique.gouv.fr>
// SPDX-FileCopyrightText: 2024-2025 Université Grenoble Alpes
// SPDX-License-Identifier: MIT

import type { TrpcRouter } from "../rpc/router";
export type { TrpcRouter };

import type { inferRouterInputs, inferRouterOutputs } from "@trpc/server";
export type TrpcRouterInput = inferRouterInputs<TrpcRouter>;
export type TrpcRouterOutput = inferRouterOutputs<TrpcRouter>;

export { type Language, type LocalizedString, languages } from "../core/ports/GetSoftwareExternalData";
export {
    USER_INPUT_SOURCE_SLUG,
    DROPPED_STATUS,
    type ExternalDataOriginKind
} from "../core/adapters/dbApi/kysely/kysely.database";
export type { SoftwareData, SoftwareDetail, SoftwareSourceData } from "../core/usecases/readWriteSillData/types";

import type * as ApiTypes from "./ApiTypes";

export type { ApiTypes };

export type { Os, RuntimePlatform } from "../core/types";
export { osValues } from "../core/types";
export {
    attributeDetailsSections,
    attributeOptionIcons,
    getDetailsSubsectionKey
} from "../core/usecases/readWriteSillData/attributeTypes";
export { maxSourceSettingMs } from "../core/usecases/sourceConfiguration";
export { uiConfigSchema } from "../core/uiConfigSchema";
export { isHttpUrl } from "../tools/isHttpUrl";
export { toSlug, slugRegex } from "../tools/toSlug";
