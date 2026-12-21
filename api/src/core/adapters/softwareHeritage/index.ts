// SPDX-FileCopyrightText: 2021-2026 DINUM <floss@numerique.gouv.fr>
// SPDX-FileCopyrightText: 2024-2026 Université Grenoble Alpes
// SPDX-License-Identifier: MIT

import { SourceGateway } from "../../ports/SourceGateway";
import { checkHttpConnection, userAgentHeaders } from "../checkHttpConnection";
import { getSoftwareHeritageExternalData } from "./getExternalData";
import { findSoftwareHeritageByRepositoryUrl } from "./findByRepositoryUrl";

export type SoftwareHeritageGateway = SourceGateway & {
    softwareExtra: NonNullable<SourceGateway["softwareExtra"]>;
};

export const softwareHeritageSourceGateway: SoftwareHeritageGateway = {
    sourceType: "softwareheritage",
    checkConnection: ({ signal }) =>
        checkHttpConnection({
            url: "https://archive.softwareheritage.org/api/1/ping/",
            headers: userAgentHeaders,
            signal
        }),
    softwareExtra: {
        getSoftwareExternal: getSoftwareHeritageExternalData,
        findByRepositoryUrl: findSoftwareHeritageByRepositoryUrl
    }
};
