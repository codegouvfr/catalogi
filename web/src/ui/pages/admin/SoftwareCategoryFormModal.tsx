// SPDX-FileCopyrightText: 2021-2026 DINUM <floss@numerique.gouv.fr>
// SPDX-FileCopyrightText: 2024-2026 Université Grenoble Alpes
// SPDX-License-Identifier: MIT

import { useEffect, useState } from "react";
import { fr } from "@codegouvfr/react-dsfr";
import { createModal } from "@codegouvfr/react-dsfr/Modal";
import { Input } from "@codegouvfr/react-dsfr/Input";
import { Select } from "@codegouvfr/react-dsfr/Select";
import { Evt } from "evt";
import { useRerenderOnStateChange } from "evt/hooks";
import { useTranslation } from "react-i18next";
import { useCore, useCoreState } from "core";
import { useResolveLocalizedString } from "ui/i18n";
import { slugRegex, toSlug, type ApiTypes, type LocalizedString } from "api";
import {
    flattenSoftwareCategoryTree,
    getSelfAndDescendantIds
} from "./softwareCategoryTree";

const modal = createModal({
    id: "software-category-form",
    isOpenedByDefault: false
});

type Mode =
    | { mode: "create"; parentId: number | undefined }
    | { mode: "edit"; category: ApiTypes.AdminSoftwareCategory };

const evtParams = Evt.create<Mode | undefined>(undefined);

evtParams.toStateless().attach(() => modal.open());

export function openSoftwareCategoryFormModal(params: Mode) {
    evtParams.state = params;
}

type FormState = {
    labelFr: string;
    labelEn: string;
    slug: string;
    /** Until edited by hand, the slug follows the label */
    isSlugEdited: boolean;
    parentId: string;
    descriptionFr: string;
    descriptionEn: string;
};

type FormErrors = { label?: string; slug?: string };

const pickLang = (value: LocalizedString | undefined, lang: "fr" | "en"): string => {
    if (value === undefined) return "";
    if (typeof value === "string") return lang === "fr" ? value : "";
    return value[lang] ?? "";
};

const makeInitialState = (params: Mode | undefined): FormState => {
    if (params?.mode === "edit") {
        const { category } = params;
        return {
            labelFr: pickLang(category.label, "fr"),
            labelEn: pickLang(category.label, "en"),
            slug: category.slug,
            isSlugEdited: true,
            parentId: category.parentId === undefined ? "" : `${category.parentId}`,
            descriptionFr: pickLang(category.description, "fr"),
            descriptionEn: pickLang(category.description, "en")
        };
    }
    return {
        labelFr: "",
        labelEn: "",
        slug: "",
        isSlugEdited: false,
        parentId: params?.parentId === undefined ? "" : `${params.parentId}`,
        descriptionFr: "",
        descriptionEn: ""
    };
};

const toLocalizedString = (texts: { fr: string; en: string }) => {
    const fr = texts.fr.trim();
    const en = texts.en.trim();
    return fr || en ? { ...(fr && { fr }), ...(en && { en }) } : undefined;
};

export function SoftwareCategoryFormModal() {
    const { t } = useTranslation();
    const { adminSoftwareCategories } = useCore().functions;
    const { isSaving, categories } = useCoreState("adminSoftwareCategories", "main");
    const { resolveLocalizedString } = useResolveLocalizedString();

    useRerenderOnStateChange(evtParams);
    const params = evtParams.state;
    const editedCategory = params?.mode === "edit" ? params.category : undefined;

    const [form, setForm] = useState<FormState>(() => makeInitialState(params));
    const [errors, setErrors] = useState<FormErrors>({});

    useEffect(() => {
        setForm(makeInitialState(params));
        setErrors({});
    }, [params]);

    const update = <K extends keyof FormState>(key: K, value: FormState[K]) =>
        setForm(prev => ({ ...prev, [key]: value }));

    const updateLabel = (lang: "fr" | "en", value: string) =>
        setForm(prev => {
            const next = { ...prev, [lang === "fr" ? "labelFr" : "labelEn"]: value };
            return prev.isSlugEdited
                ? next
                : { ...next, slug: toSlug(next.labelFr || next.labelEn) };
        });

    // A category cannot move under itself or its subcategories.
    const excludedParentIds =
        editedCategory === undefined
            ? []
            : getSelfAndDescendantIds(categories, editedCategory.id);

    const submit = async () => {
        const label = toLocalizedString({ fr: form.labelFr, en: form.labelEn });
        const newErrors: FormErrors = {
            ...(label === undefined && {
                label: t("admin.softwareCategories.form.errors.labelRequired")
            }),
            ...(!slugRegex.test(form.slug) && {
                slug: t("admin.softwareCategories.form.errors.invalidSlug")
            })
        };
        setErrors(newErrors);
        if (label === undefined || Object.keys(newErrors).length > 0) return;

        const fields = {
            slug: form.slug,
            parentId: form.parentId === "" ? undefined : Number(form.parentId),
            label,
            description: toLocalizedString({
                fr: form.descriptionFr,
                en: form.descriptionEn
            })
        };

        try {
            if (editedCategory === undefined) {
                await adminSoftwareCategories.create(fields);
            } else {
                await adminSoftwareCategories.update({
                    id: editedCategory.id,
                    ...fields
                });
            }
            modal.close();
        } catch {
            /* keep modal open; sillApi.errorHandler already alerted the user */
        }
    };

    return (
        <modal.Component
            size="large"
            title={
                editedCategory === undefined
                    ? t("admin.softwareCategories.form.createTitle")
                    : t("admin.softwareCategories.form.editTitle")
            }
            buttons={[
                {
                    doClosesModal: true,
                    children: t("admin.form.cancel")
                },
                {
                    doClosesModal: false,
                    onClick: submit,
                    nativeButtonProps: { disabled: isSaving },
                    children: t("admin.form.save")
                }
            ]}
        >
            <div className={fr.cx("fr-grid-row", "fr-grid-row--gutters")}>
                <div className={fr.cx("fr-col-12", "fr-col-md-6")}>
                    <Input
                        label={t("admin.softwareCategories.form.labelFr")}
                        state={errors.label ? "error" : "default"}
                        stateRelatedMessage={errors.label}
                        nativeInputProps={{
                            value: form.labelFr,
                            onChange: e => updateLabel("fr", e.target.value)
                        }}
                    />
                </div>
                <div className={fr.cx("fr-col-12", "fr-col-md-6")}>
                    <Input
                        label={t("admin.softwareCategories.form.labelEn")}
                        nativeInputProps={{
                            value: form.labelEn,
                            onChange: e => updateLabel("en", e.target.value)
                        }}
                    />
                </div>
            </div>
            <Input
                label={t("admin.softwareCategories.form.slug")}
                hintText={t("admin.softwareCategories.form.slugHint")}
                state={errors.slug ? "error" : "default"}
                stateRelatedMessage={errors.slug}
                nativeInputProps={{
                    value: form.slug,
                    onChange: e =>
                        setForm(prev => ({
                            ...prev,
                            slug: e.target.value,
                            isSlugEdited: true
                        }))
                }}
            />
            <Select
                label={t("admin.softwareCategories.form.parent")}
                hint={t("admin.softwareCategories.form.parentHint")}
                nativeSelectProps={{
                    value: form.parentId,
                    onChange: e => update("parentId", e.target.value)
                }}
            >
                <option value="">{t("admin.softwareCategories.form.noParent")}</option>
                {flattenSoftwareCategoryTree(categories)
                    .filter(({ category }) => !excludedParentIds.includes(category.id))
                    .map(({ category, depth }) => (
                        <option
                            key={category.id}
                            value={`${category.id}`}
                            // Softwares only belong to categories without subcategories.
                            disabled={category.softwareCount > 0}
                        >
                            {`${"  ".repeat(depth)}${resolveLocalizedString(category.label)}${
                                category.softwareCount > 0
                                    ? ` (${t("admin.softwareCategories.form.parentHasSoftwares")})`
                                    : ""
                            }`}
                        </option>
                    ))}
            </Select>
            <div className={fr.cx("fr-grid-row", "fr-grid-row--gutters")}>
                <div className={fr.cx("fr-col-12", "fr-col-md-6")}>
                    <Input
                        label={t("admin.softwareCategories.form.descriptionFr")}
                        textArea
                        nativeTextAreaProps={{
                            value: form.descriptionFr,
                            onChange: e => update("descriptionFr", e.target.value)
                        }}
                    />
                </div>
                <div className={fr.cx("fr-col-12", "fr-col-md-6")}>
                    <Input
                        label={t("admin.softwareCategories.form.descriptionEn")}
                        textArea
                        nativeTextAreaProps={{
                            value: form.descriptionEn,
                            onChange: e => update("descriptionEn", e.target.value)
                        }}
                    />
                </div>
            </div>
        </modal.Component>
    );
}
