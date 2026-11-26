// SPDX-FileCopyrightText: 2021-2026 DINUM <floss@numerique.gouv.fr>
// SPDX-FileCopyrightText: 2024-2026 Université Grenoble Alpes
// SPDX-License-Identifier: MIT

import type { SoftwareCatalogueStatusNames, Status } from "../adapters/dbApi/kysely/kysely.database";
import type { CodeMeta } from "../../tools/codemeta";

export type StatusWorkflowScriptInput = {
    codeMeta: CodeMeta;
    currentStatus: Status;
};

export type StatusWorkflowScriptOutput = {
    nextStatus: SoftwareCatalogueStatusNames;
    report: string;
};

export type StatusWorkflowScriptRunner = {
    listAvailableScripts: () => Promise<string[]>;
    run: (params: { scriptName: string; input: StatusWorkflowScriptInput }) => Promise<StatusWorkflowScriptOutput>;
};
