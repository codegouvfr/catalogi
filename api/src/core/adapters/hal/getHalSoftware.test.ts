// SPDX-FileCopyrightText: 2021-2025 DINUM <floss@numerique.gouv.fr>
// SPDX-FileCopyrightText: 2024-2025 Université Grenoble Alpes
// SPDX-License-Identifier: MIT

import { afterEach, describe, it, expect, vi } from "vitest";
import { expectToEqual } from "../../../tools/test.helpers";
import { Source } from "../../usecases/readWriteSillData";
import { getHalSoftwareExternal } from "./getHalSoftwareExternalData";
import { getHalSoftwareOptions } from "./getHalSoftwareOptions";

describe("HAL", () => {
    const halSource: Source = {
        slug: "hal-science",
        kind: "HAL",
        url: "https://hal.science",
        category: "HAL",
        description: undefined,
        configuration: undefined,
        lastImport: undefined,
        isLookupSource: false,
        isActive: true
    };
    afterEach(() => {
        vi.restoreAllMocks();
    });

    const halResult = (doc: unknown) => Response.json({ response: { numFound: 1, docs: [doc] } });

    describe("getHalSoftwareExternal", () => {
        it("gets data from Hal and converts it to ExternalSoftware", async () => {
            const uri = "https://inria.hal.science/hal-01715545v1";
            vi.spyOn(globalThis, "fetch").mockImplementation(async input => {
                const url = new URL(String(input));
                if (url.href === `${uri}/codemeta`) {
                    return Response.json({
                        license: ["MIT License"],
                        author: [{ author: { givenName: "Morane", familyName: "Gruenpeter" } }],
                        identifier: [
                            { "@type": "hal", value: "hal-01715545", propertyID: uri },
                            {
                                "@type": "swhid",
                                value: "swh:1:dir:0123456789abcdef0123456789abcdef01234567",
                                propertyID: "https://archive.softwareheritage.org/"
                            }
                        ]
                    });
                }
                if (url.pathname === "/ref/domain/" && url.searchParams.get("q") === "code_s:info") {
                    return halResult({ en_domain_s: "Computer Science [cs]" });
                }
                expect(url.pathname).toBe("/search/");
                expect(url.searchParams.get("q")).toBe("docid:1715545");
                return halResult({
                    docid: "1715545",
                    docType_s: "SOFTWARE",
                    en_title_s: ["Battleship exercise"],
                    openAccess_bool: true,
                    uri_s: uri,
                    softCodeRepository_s: ["https://github.com/moranegg/Battleship"],
                    domainAllCode_s: ["info"],
                    label_xml: "<TEI/>"
                });
            });

            const result = await getHalSoftwareExternal({
                externalId: "1715545",
                source: halSource
            });

            expect(result).toBeDefined();
            expect(result!.variant).toBe("external");
            expect(result!.externalId).toBe("1715545");
            expect(result!.sourceSlug).toBe(halSource.slug);
            expect(result!.name).toEqual({
                "en": "Battleship exercise",
                "fr": "Battleship exercise"
            });
            expect(result!.description).toEqual({ "en": "-", "fr": undefined });
            expect(result!.isLibreSoftware).toBe(true);
            expect(result!.license).toBe("MIT License");
            expect(result!.codeRepositoryUrl).toBe("https://github.com/moranegg/Battleship");
            expect(result!.url).toBe("https://inria.hal.science/hal-01715545v1");
            expect(result!.authors).toHaveLength(1);
            expect(result!.authors[0].name).toBe("Morane Gruenpeter");
            expect(result!.applicationCategories).toEqual(["Computer Science [cs]"]);
            expect(result!.providers).toEqual([]);
            expect(result!.identifiers.length).toBeGreaterThanOrEqual(2);
        });
    });

    describe("getHalSoftwareOption", () => {
        it("gets data from Hal and converts it to ExternalSoftwareOption, and returns the provided language", async () => {
            vi.spyOn(globalThis, "fetch").mockImplementation(async input => {
                const url = new URL(String(input));
                expect(url.searchParams.get("q")).toBe("multisensi");
                expect(url.searchParams.get("fq")).toBe("docType_s:SOFTWARE");
                return halResult({
                    docid: "2801278",
                    en_title_s: ["multisensi"],
                    fr_title_s: ["multisensi : Analyse de sensibilité multivariée"],
                    en_abstract_s: ["Functions to perform sensitivity analysis on a model with multivariate output."],
                    openAccess_bool: true
                });
            });
            const enOptions = await getHalSoftwareOptions({
                queryString: "multisensi",
                language: "en",
                source: halSource
            });
            expectToEqual(enOptions, [
                {
                    externalId: "2801278",
                    name: "multisensi",
                    description: "Functions to perform sensitivity analysis on a model with multivariate output.",
                    isLibreSoftware: true,
                    sourceSlug: halSource.slug
                }
            ]);

            const frOptions = await getHalSoftwareOptions({
                queryString: "multisensi",
                language: "fr",
                source: halSource
            });
            expectToEqual(frOptions, [
                {
                    externalId: "2801278",
                    name: "multisensi : Analyse de sensibilité multivariée",
                    description: "Functions to perform sensitivity analysis on a model with multivariate output.",
                    isLibreSoftware: true,
                    sourceSlug: halSource.slug
                }
            ]);
        });
    });
});
