// SPDX-FileCopyrightText: 2021-2026 DINUM <floss@numerique.gouv.fr>
// SPDX-FileCopyrightText: 2024-2026 Université Grenoble Alpes
// SPDX-License-Identifier: MIT

import { useEffect, useState } from "react";
import { createModal } from "@codegouvfr/react-dsfr/Modal";
import { Select } from "@codegouvfr/react-dsfr/Select";
import { Evt } from "evt";
import { useRerenderOnStateChange } from "evt/hooks";
import { useTranslation } from "react-i18next";
import { useCore, useCoreState } from "core";
import { useResolveLocalizedString } from "ui/i18n";
import type { ApiTypes } from "api";
import { flattenSoftwareCategoryTree } from "./softwareCategoryTree";

const modal = createModal({
    id: "software-category-removal",
    isOpenedByDefault: false
});

// Wrapped so that opening the modal twice for the same category still changes the state.
const evtParams = Evt.create<{ category: ApiTypes.AdminSoftwareCategory } | undefined>(
    undefined
);

evtParams.toStateless().attach(() => modal.open());

/** Deletes a category without subcategories, after moving its softwares to another one if asked */
export function openSoftwareCategoryRemovalModal(
    category: ApiTypes.AdminSoftwareCategory
) {
    evtParams.state = { category };
}

export function SoftwareCategoryRemovalModal() {
    const { t } = useTranslation();
    const { adminSoftwareCategories } = useCore().functions;
    const { isSaving, categories } = useCoreState("adminSoftwareCategories", "main");
    const { resolveLocalizedString } = useResolveLocalizedString();

    useRerenderOnStateChange(evtParams);
    const params = evtParams.state;
    const category = params?.category;

    const [targetId, setTargetId] = useState("");

    useEffect(() => setTargetId(""), [params]);

    if (category === undefined) return <modal.Component title="">{null}</modal.Component>;

    const label = resolveLocalizedString(category.label);

    // Softwares only belong to categories without subcategories.
    const targets = flattenSoftwareCategoryTree(categories).filter(
        row => !row.hasChildren && row.category.id !== category.id
    );

    const submit = async () => {
        try {
            if (targetId === "") {
                await adminSoftwareCategories.remove({ id: category.id });
            } else {
                await adminSoftwareCategories.merge({
                    sourceId: category.id,
                    targetId: Number(targetId)
                });
            }
            modal.close();
        } catch {
            /* keep modal open; sillApi.errorHandler already alerted the user */
        }
    };

    return (
        <modal.Component
            title={t("admin.softwareCategories.removal.title", { label })}
            buttons={[
                {
                    doClosesModal: true,
                    children: t("admin.form.cancel")
                },
                {
                    doClosesModal: false,
                    onClick: submit,
                    nativeButtonProps: { disabled: isSaving },
                    children:
                        targetId === ""
                            ? t("admin.softwareCategories.removal.delete")
                            : t("admin.softwareCategories.removal.merge")
                }
            ]}
        >
            {category.softwareCount === 0 ? (
                <p>{t("admin.softwareCategories.removal.noSoftware")}</p>
            ) : (
                <Select
                    label={t("admin.softwareCategories.removal.target", {
                        count: category.softwareCount
                    })}
                    hint={t("admin.softwareCategories.removal.targetHint")}
                    nativeSelectProps={{
                        value: targetId,
                        onChange: e => setTargetId(e.target.value)
                    }}
                >
                    <option value="">
                        {t("admin.softwareCategories.removal.noTarget")}
                    </option>
                    {targets.map(({ category: target, depth }) => (
                        <option key={target.id} value={`${target.id}`}>
                            {`${"  ".repeat(depth)}${resolveLocalizedString(target.label)}`}
                        </option>
                    ))}
                </Select>
            )}
        </modal.Component>
    );
}
