// SPDX-FileCopyrightText: 2021-2026 DINUM <floss@numerique.gouv.fr>
// SPDX-FileCopyrightText: 2024-2026 Université Grenoble Alpes
// SPDX-License-Identifier: MIT

import { Kysely } from "kysely";
import { beforeEach, describe, expect, it } from "vitest";
import { createKyselyPgDbApi } from "../adapters/dbApi/kysely/createPgDbApi";
import { Database } from "../adapters/dbApi/kysely/kysely.database";
import { createPgDialect } from "../adapters/dbApi/kysely/kysely.dialect";
import type { DbApiV2 } from "../ports/DbApiV2";
import { createSoftwareFormData, resetDB, testPgUrl, testSource } from "../../tools/test.helpers";
import { makeCreateSofware } from "./createSoftware";
import { makeUpdateSoftware } from "./updateSoftware";
import {
    InvalidSoftwareCategoryError,
    makeSoftwareCategories,
    SoftwareCategoriesUseCases,
    SoftwareCategoryNotFoundError,
    SoftwareCategorySlugTakenError
} from "./softwareCategories";

describe("Software categories", () => {
    let db: Kysely<Database>;
    let dbApi: DbApiV2;
    let softwareCategories: SoftwareCategoriesUseCases;
    let userId: number;

    const createCategory = (slug: string, parentId?: number) =>
        softwareCategories.create({ slug, parentId, label: { fr: slug } });

    const createSoftware = async (name: string, categoryIds: number[]) =>
        makeCreateSofware({ dbApi, withUserInput: true })({
            formData: createSoftwareFormData({
                name,
                externalIdForSource: undefined,
                sourceSlug: testSource.slug,
                similarSoftwareExternalDataItems: [],
                categoryIds
            }),
            userId
        });

    const getCategory = async (slug: string) =>
        (await softwareCategories.getAllForAdmin()).find(category => category.slug === slug);

    beforeEach(async () => {
        db = new Kysely<Database>({ dialect: createPgDialect(testPgUrl) });
        await resetDB(db);
        dbApi = createKyselyPgDbApi(db);
        softwareCategories = makeSoftwareCategories({ dbApi });
        userId = await dbApi.user.add({
            email: "admin@example.com",
            organization: null,
            about: undefined,
            isPublic: false,
            sub: null,
            role: "admin"
        });
    });

    it("adds a new category after its siblings", async () => {
        const workstationId = await createCategory("poste-de-travail");
        await createCategory("bureautique", workstationId);

        await createCategory("navigateur", workstationId);

        expect(await getCategory("navigateur")).toEqual({
            id: expect.any(Number),
            slug: "navigateur",
            parentId: workstationId,
            label: { fr: "navigateur" },
            description: undefined,
            displayOrder: 1,
            softwareCount: 0
        });
    });

    it("rejects a slug already used by another category", async () => {
        await createCategory("bureautique");

        await expect(createCategory("bureautique")).rejects.toThrow(SoftwareCategorySlugTakenError);
    });

    it("rejects a parent that already has softwares", async () => {
        const officeId = await createCategory("bureautique");
        await createSoftware("LibreOffice", [officeId]);

        await expect(createCategory("traitement-de-texte", officeId)).rejects.toThrow(InvalidSoftwareCategoryError);
    });

    it("rejects a slug taken meanwhile by another request", async () => {
        await createCategory("bureautique");

        await expect(
            dbApi.softwareCategory.add({ slug: "bureautique", label: { fr: "Bureautique" }, displayOrder: 1 })
        ).rejects.toThrow(SoftwareCategorySlugTakenError);
    });

    it("rejects moving a category under a category that has softwares", async () => {
        const officeId = await createCategory("bureautique");
        const browserId = await createCategory("navigateur");
        await createSoftware("LibreOffice", [officeId]);

        await expect(
            softwareCategories.update({ id: browserId, slug: "navigateur", parentId: officeId, label: { fr: "x" } })
        ).rejects.toThrow(InvalidSoftwareCategoryError);
    });

    it("rejects moving a category under one of its subcategories", async () => {
        const workstationId = await createCategory("poste-de-travail");
        const officeId = await createCategory("bureautique", workstationId);

        await expect(
            softwareCategories.update({ id: workstationId, slug: "poste-de-travail", parentId: officeId, label: {} })
        ).rejects.toThrow(InvalidSoftwareCategoryError);
    });

    it("refuses to delete a category with subcategories, and unlinks the softwares of a deleted one", async () => {
        const workstationId = await createCategory("poste-de-travail");
        const officeId = await createCategory("bureautique", workstationId);
        const softwareId = await createSoftware("LibreOffice", [officeId]);

        await expect(softwareCategories.remove({ id: workstationId })).rejects.toThrow(InvalidSoftwareCategoryError);
        await softwareCategories.remove({ id: officeId });

        expect((await dbApi.software.getDetails(softwareId))?.categoryIds).toEqual([]);
    });

    it("merges a category into another, keeping one link per software", async () => {
        const officeId = await createCategory("office-productivity");
        const suiteId = await createCategory("bureautique");
        const libreOfficeId = await createSoftware("LibreOffice", [officeId, suiteId]);
        const onlyOfficeId = await createSoftware("OnlyOffice", [officeId]);

        await softwareCategories.merge({ sourceId: officeId, targetId: suiteId });

        expect(await getCategory("office-productivity")).toBeUndefined();
        expect((await getCategory("bureautique"))?.softwareCount).toBe(2);
        expect((await dbApi.software.getDetails(libreOfficeId))?.categoryIds).toEqual([suiteId]);
        expect((await dbApi.software.getDetails(onlyOfficeId))?.categoryIds).toEqual([suiteId]);
    });

    it("only merges a category without subcategories into another one", async () => {
        const workstationId = await createCategory("poste-de-travail");
        const officeId = await createCategory("bureautique", workstationId);

        await expect(softwareCategories.merge({ sourceId: workstationId, targetId: officeId })).rejects.toThrow(
            InvalidSoftwareCategoryError
        );
        await expect(softwareCategories.merge({ sourceId: officeId, targetId: officeId })).rejects.toThrow(
            InvalidSoftwareCategoryError
        );
    });

    it("reports an unknown category", async () => {
        await expect(softwareCategories.remove({ id: 404 })).rejects.toThrow(SoftwareCategoryNotFoundError);
    });

    it("reorders the subcategories of a parent only when given all of them", async () => {
        const workstationId = await createCategory("poste-de-travail");
        const officeId = await createCategory("bureautique", workstationId);
        const browserId = await createCategory("navigateur", workstationId);

        await expect(softwareCategories.reorder({ parentId: workstationId, ids: [browserId] })).rejects.toThrow(
            InvalidSoftwareCategoryError
        );
        await softwareCategories.reorder({ parentId: workstationId, ids: [browserId, officeId] });

        expect((await getCategory("navigateur"))?.displayOrder).toBe(0);
        expect((await getCategory("bureautique"))?.displayOrder).toBe(1);
    });

    it("only puts softwares in categories without subcategories", async () => {
        const workstationId = await createCategory("poste-de-travail");
        const officeId = await createCategory("bureautique", workstationId);
        const browserId = await createCategory("navigateur", workstationId);

        await expect(createSoftware("LibreOffice", [workstationId])).rejects.toThrow(InvalidSoftwareCategoryError);

        const softwareId = await createSoftware("LibreOffice", [officeId]);
        const details = await dbApi.software.getDetails(softwareId);
        await makeUpdateSoftware(dbApi)({
            softwareId,
            userId,
            isAdmin: true,
            formData: createSoftwareFormData({
                name: "LibreOffice",
                externalIdForSource: undefined,
                sourceSlug: testSource.slug,
                similarSoftwareExternalDataItems: [],
                categoryIds: [browserId, ...(details?.categoryIds ?? [])]
            })
        });

        expect((await dbApi.software.getDetails(softwareId))?.categoryIds).toEqual([officeId, browserId]);
    });
});
