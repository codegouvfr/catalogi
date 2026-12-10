// SPDX-FileCopyrightText: 2021-2025 DINUM <floss@numerique.gouv.fr>
// SPDX-FileCopyrightText: 2024-2025 Université Grenoble Alpes
// SPDX-License-Identifier: MIT

import { useEffect, useState, type ChangeEvent } from "react";
import { fr } from "@codegouvfr/react-dsfr";
import { createModal } from "@codegouvfr/react-dsfr/Modal";
import { Input } from "@codegouvfr/react-dsfr/Input";
import { Select } from "@codegouvfr/react-dsfr/Select";
import { Checkbox } from "@codegouvfr/react-dsfr/Checkbox";
import { Button } from "@codegouvfr/react-dsfr/Button";
import { Evt } from "evt";
import { useRerenderOnStateChange } from "evt/hooks";
import { useTranslation } from "react-i18next";
import { tss } from "tss-react";
import { useCore, useCoreState } from "core";
import { useLang, useResolveLocalizedString } from "ui/i18n";
import {
    attributeDetailsSections,
    getDetailsSubsectionKey,
    type ApiTypes,
    type LocalizedString
} from "api";
import { AttributeOptionBadge } from "ui/shared/AttributeOptionBadge";
import { IconChoice, OptionIconSelect } from "./OptionIconSelect";
import {
    attributeCardIconValues,
    iconClassByValue,
    type AttributeCardIcon
} from "ui/shared/attributeIcons";

const modal = createModal({
    id: "attribute-definition-form",
    isOpenedByDefault: false
});

type Mode =
    { mode: "create" } | { mode: "edit"; definition: ApiTypes.AttributeDefinition };

const evtParams = Evt.create<Mode | undefined>(undefined);

evtParams.toStateless().attach(() => modal.open());

export function openAttributeDefinitionFormModal(params: Mode) {
    evtParams.state = params;
}

const NAME_REGEX = /^[a-zA-Z][a-zA-Z0-9]*$/;
const OPTION_VALUE_REGEX = /^[a-zA-Z][a-zA-Z0-9-]*$/;

const KIND_VALUES = [
    "boolean",
    "string",
    "number",
    "date",
    "url",
    "enum",
    "text",
    "cards"
] as const;

const SEVERITY_VALUES = ["success", "warning", "error", "info", "new"] as const;

type OptionFormState = {
    value: string;
    labelFr: string;
    labelEn: string;
    severity: "" | ApiTypes.AttributeOptionSeverity;
    icon: "" | ApiTypes.AttributeOptionIcon;
    isSaved: boolean;
};

const makeEmptyOption = (): OptionFormState => ({
    value: "",
    labelFr: "",
    labelEn: "",
    severity: "",
    icon: "",
    isSaved: false
});

type OptionErrors = { value?: string; labelFr?: boolean; labelEn?: boolean };

type FormErrors = {
    name?: string;
    kind?: string;
    label?: string;
    subsection?: string;
    options?: OptionErrors[];
};

export const sectionLabelKeys = {
    summary: "softwareDetails.section summary",
    usages: "softwareDetails.section usages",
    security: "softwareDetails.section security",
    deployment: "softwareDetails.section deployment",
    "similar-software": "softwareDetails.section similar software",
    sources: "softwareDetails.section sources"
} as const satisfies Record<ApiTypes.AttributeDetailsSection, string>;

type Subsection = {
    section: ApiTypes.AttributeDetailsSection;
    title: { fr: string; en: string };
};

const toSubsection = (
    section: ApiTypes.AttributeDetailsSection,
    title: LocalizedString
): Subsection => ({
    section,
    title: { fr: pickLang(title, "fr"), en: pickLang(title, "en") }
});

const subsectionKey = ({ section, title }: Subsection) =>
    getDetailsSubsectionKey(section, title);

/** Subsections already used by an attribute, in attribute order */
const getSubsections = (definitions: ApiTypes.AttributeDefinition[]): Subsection[] => [
    ...new Map(
        [...definitions]
            .sort((a, b) => a.displayOrder - b.displayOrder)
            .flatMap(({ detailsSection, detailsSubsection }) => {
                if (detailsSubsection === undefined) return [];
                const subsection = toSubsection(detailsSection, detailsSubsection);
                return [[subsectionKey(subsection), subsection] as const];
            })
    ).values()
];

type FormState = {
    name: string;
    kind: "" | ApiTypes.AttributeKind;
    labelFr: string;
    labelEn: string;
    descriptionFr: string;
    descriptionEn: string;
    displayInForm: boolean;
    editableByAdminOnly: boolean;
    displayInDetails: boolean;
    /** "presentation", an existing subsection key, or `new:<section>` */
    detailsPlacement: string;
    subsectionFr: string;
    subsectionEn: string;
    enableFiltering: boolean;
    required: boolean;
    displayInCardIcon: "" | AttributeCardIcon;
    options: OptionFormState[];
};

/**
 * Cards cannot sit in the presentation list: switching to them moves it to a new summary
 * subsection, and switching back undoes that while the admin has not named the subsection.
 */
function getPlacementForKind(
    form: Pick<FormState, "kind" | "detailsPlacement" | "subsectionFr" | "subsectionEn">,
    kind: ApiTypes.AttributeKind
): string {
    if (kind === "cards" && form.detailsPlacement === "presentation") {
        return "new:summary";
    }
    const isUntouchedCardsPlacement =
        form.kind === "cards" &&
        form.detailsPlacement === "new:summary" &&
        form.subsectionFr.trim() === "" &&
        form.subsectionEn.trim() === "";
    if (kind !== "cards" && isUntouchedCardsPlacement) return "presentation";
    return form.detailsPlacement;
}

function pickLang(value: LocalizedString | undefined, lang: "fr" | "en"): string {
    if (value === undefined) return "";
    if (typeof value === "string") return lang === "fr" ? value : "";
    return value[lang] ?? "";
}

function makeInitialState(params: Mode | undefined): FormState {
    if (params?.mode === "edit") {
        const def = params.definition;
        return {
            name: def.name,
            kind: def.kind,
            labelFr: pickLang(def.label, "fr"),
            labelEn: pickLang(def.label, "en"),
            descriptionFr: pickLang(def.description, "fr"),
            descriptionEn: pickLang(def.description, "en"),
            displayInForm: def.displayInForm,
            editableByAdminOnly: def.editableByAdminOnly,
            displayInDetails: def.displayInDetails,
            detailsPlacement:
                def.detailsSubsection === undefined
                    ? "presentation"
                    : subsectionKey(
                          toSubsection(def.detailsSection, def.detailsSubsection)
                      ),
            subsectionFr: "",
            subsectionEn: "",
            enableFiltering: def.enableFiltering,
            required: def.required,
            displayInCardIcon: def.displayInCardIcon ?? "",
            options: (def.options ?? []).map(option => ({
                value: option.value,
                labelFr: pickLang(option.label, "fr"),
                labelEn: pickLang(option.label, "en"),
                severity: option.severity ?? "",
                icon: option.icon ?? "",
                isSaved: true
            }))
        };
    }
    return {
        name: "",
        kind: "",
        labelFr: "",
        labelEn: "",
        descriptionFr: "",
        descriptionEn: "",
        displayInForm: true,
        editableByAdminOnly: false,
        displayInDetails: true,
        detailsPlacement: "presentation",
        subsectionFr: "",
        subsectionEn: "",
        enableFiltering: false,
        required: false,
        displayInCardIcon: "",
        options: [makeEmptyOption()]
    };
}

export function AttributeDefinitionFormModal() {
    const { t } = useTranslation();
    const { classes, cx } = useStyles();
    const { adminAttributes } = useCore().functions;
    const { isSaving, definitions } = useCoreState("adminAttributes", "main");
    const subsections = getSubsections(definitions);
    const { resolveLocalizedString } = useResolveLocalizedString();
    // Shows both titles when two subsections share one in the current language
    const subsectionLabel = (subsection: Subsection) => {
        const label = resolveLocalizedString(subsection.title);
        const isAmbiguous = subsections.some(
            other =>
                other !== subsection &&
                other.section === subsection.section &&
                resolveLocalizedString(other.title) === label
        );
        return isAmbiguous ? `${subsection.title.fr} / ${subsection.title.en}` : label;
    };
    const { lang } = useLang();
    const previewLabel = (option: OptionFormState) =>
        lang === "fr" ? option.labelFr : option.labelEn;

    useRerenderOnStateChange(evtParams);
    const params = evtParams.state;

    const isEdit = params?.mode === "edit";

    const [form, setForm] = useState<FormState>(() => makeInitialState(params));
    const [errors, setErrors] = useState<FormErrors>({});

    useEffect(() => {
        setForm(makeInitialState(params));
        setErrors({});
    }, [params]);

    const update = <K extends keyof FormState>(key: K, value: FormState[K]) =>
        setForm(prev => ({ ...prev, [key]: value }));

    const updateOption = <K extends keyof OptionFormState>(
        index: number,
        key: K,
        value: OptionFormState[K]
    ) =>
        setForm(prev => ({
            ...prev,
            options: prev.options.map((option, i) =>
                i === index ? { ...option, [key]: value } : option
            )
        }));

    const isEnum = form.kind === "enum";
    // Cards fill a subsection of their own, with nothing to filter on nor show on the catalog card
    const isCards = form.kind === "cards";

    const submit = async () => {
        const newErrors: FormErrors = {};
        if (!isEdit && !NAME_REGEX.test(form.name)) {
            newErrors.name = t("admin.form.errors.invalidName");
        }
        if (form.kind === "") {
            newErrors.kind = t("admin.form.errors.kindRequired");
        }
        if (!form.labelFr.trim() || !form.labelEn.trim()) {
            newErrors.label = t("admin.form.errors.labelRequired");
        }
        const newSubsectionSection = attributeDetailsSections.find(
            section => form.detailsPlacement === `new:${section}`
        );
        const newSubsectionTitle = {
            fr: form.subsectionFr.trim(),
            en: form.subsectionEn.trim()
        };
        const subsection: Subsection | undefined =
            newSubsectionSection !== undefined
                ? { section: newSubsectionSection, title: newSubsectionTitle }
                : subsections.find(
                      subsection => subsectionKey(subsection) === form.detailsPlacement
                  );
        if (
            newSubsectionSection !== undefined &&
            (!newSubsectionTitle.fr || !newSubsectionTitle.en)
        ) {
            newErrors.subsection = t("admin.form.errors.subsectionRequired");
        }
        if (isEnum) {
            const optionErrors = form.options.map((option, index): OptionErrors => ({
                value: !OPTION_VALUE_REGEX.test(option.value)
                    ? t("admin.form.errors.invalidOptionValue")
                    : form.options.findIndex(({ value }) => value === option.value) !==
                        index
                      ? t("admin.form.errors.duplicateOptionValue")
                      : undefined,
                labelFr: !option.labelFr.trim(),
                labelEn: !option.labelEn.trim()
            }));
            if (optionErrors.some(e => e.value || e.labelFr || e.labelEn)) {
                newErrors.options = optionErrors;
            }
        }
        setErrors(newErrors);
        if (Object.keys(newErrors).length > 0 || form.kind === "") return;

        const trimDescFr = form.descriptionFr.trim();
        const trimDescEn = form.descriptionEn.trim();
        const description =
            trimDescFr || trimDescEn
                ? {
                      ...(trimDescFr && { fr: trimDescFr }),
                      ...(trimDescEn && { en: trimDescEn })
                  }
                : undefined;

        const shared = {
            label: { fr: form.labelFr.trim(), en: form.labelEn.trim() },
            description,
            displayInForm: form.displayInForm,
            editableByAdminOnly: form.editableByAdminOnly,
            displayInDetails: form.displayInDetails,
            detailsSection: subsection?.section ?? "summary",
            enableFiltering: isCards ? false : form.enableFiltering,
            required: form.required,
            displayInCardIcon:
                isCards || form.displayInCardIcon === ""
                    ? undefined
                    : form.displayInCardIcon,
            options: isEnum
                ? form.options.map(option => ({
                      value: option.value,
                      label: { fr: option.labelFr.trim(), en: option.labelEn.trim() },
                      severity: option.severity === "" ? undefined : option.severity,
                      icon: option.icon === "" ? undefined : option.icon
                  }))
                : undefined
        };
        const detailsSubsection = subsection?.title;

        try {
            if (isEdit) {
                await adminAttributes.update({
                    name: form.name,
                    ...shared,
                    description: description ?? null,
                    detailsSubsection: detailsSubsection ?? null,
                    displayInCardIcon: shared.displayInCardIcon ?? null
                });
            } else {
                await adminAttributes.create({
                    name: form.name,
                    kind: form.kind,
                    ...shared,
                    detailsSubsection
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
            title={isEdit ? t("admin.form.editTitle") : t("admin.form.createTitle")}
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
            <h3 className={fr.cx("fr-h6")}>{t("admin.form.sectionIdentifier")}</h3>
            <Input
                label={t("admin.form.name")}
                hintText={
                    isEdit
                        ? t("admin.form.nameHint")
                        : `${t("admin.form.nameHint")} — ${t("admin.form.lockedAfterCreate")}`
                }
                disabled={isEdit}
                state={errors.name ? "error" : "default"}
                stateRelatedMessage={errors.name}
                nativeInputProps={{
                    value: form.name,
                    onChange: e => update("name", e.target.value),
                    placeholder: t("admin.form.namePlaceholder")
                }}
            />
            <Select
                label={t("admin.form.kind")}
                hint={isEdit ? undefined : t("admin.form.lockedAfterCreate")}
                disabled={isEdit}
                state={errors.kind ? "error" : "default"}
                stateRelatedMessage={errors.kind}
                nativeSelectProps={{
                    value: form.kind,
                    onChange: e => {
                        const kind = e.target.value as ApiTypes.AttributeKind;
                        setForm(prev => ({
                            ...prev,
                            kind,
                            detailsPlacement: getPlacementForKind(prev, kind)
                        }));
                    }
                }}
            >
                <option value="" disabled>
                    {t("admin.form.kindPlaceholder")}
                </option>
                {KIND_VALUES.map(k => (
                    <option key={k} value={k}>
                        {k}
                    </option>
                ))}
            </Select>
            {isEnum && (
                <fieldset className={fr.cx("fr-fieldset")}>
                    <legend className={fr.cx("fr-fieldset__legend")}>
                        {t("admin.form.options")}
                        <span className={fr.cx("fr-hint-text")}>
                            {t("admin.form.optionsHint")}
                        </span>
                    </legend>
                    {form.options.map((option, index) => {
                        const optionErrors = errors.options?.[index];
                        return (
                            <fieldset
                                key={index}
                                className={cx(
                                    fr.cx("fr-fieldset__element"),
                                    classes.option
                                )}
                            >
                                <legend className={fr.cx("fr-sr-only")}>
                                    {t("admin.form.optionLegend", { index: index + 1 })}
                                </legend>
                                <Input
                                    label={t("admin.form.optionValue")}
                                    disabled={option.isSaved}
                                    state={optionErrors?.value ? "error" : "default"}
                                    stateRelatedMessage={optionErrors?.value}
                                    nativeInputProps={{
                                        value: option.value,
                                        onChange: e =>
                                            updateOption(index, "value", e.target.value)
                                    }}
                                />
                                <Input
                                    label={t("admin.form.labelFr")}
                                    state={optionErrors?.labelFr ? "error" : "default"}
                                    stateRelatedMessage={t("app.required")}
                                    nativeInputProps={{
                                        value: option.labelFr,
                                        onChange: e =>
                                            updateOption(index, "labelFr", e.target.value)
                                    }}
                                />
                                <Input
                                    label={t("admin.form.labelEn")}
                                    state={optionErrors?.labelEn ? "error" : "default"}
                                    stateRelatedMessage={t("app.required")}
                                    nativeInputProps={{
                                        value: option.labelEn,
                                        onChange: e =>
                                            updateOption(index, "labelEn", e.target.value)
                                    }}
                                />
                                <Button
                                    type="button"
                                    className={classes.removeOption}
                                    priority="tertiary no outline"
                                    iconId="fr-icon-delete-line"
                                    title={`${t("admin.form.removeOption")} ${option.value || index + 1}`}
                                    disabled={form.options.length === 1}
                                    onClick={() => {
                                        update(
                                            "options",
                                            form.options.filter((_, i) => i !== index)
                                        );
                                        setErrors(prev => ({
                                            ...prev,
                                            options: prev.options?.filter(
                                                (_, i) => i !== index
                                            )
                                        }));
                                    }}
                                />
                                <Select
                                    label={t("admin.form.optionSeverity")}
                                    nativeSelectProps={{
                                        value: option.severity,
                                        onChange: e =>
                                            updateOption(
                                                index,
                                                "severity",
                                                e.target
                                                    .value as OptionFormState["severity"]
                                            )
                                    }}
                                >
                                    <option value="">
                                        {t("admin.form.severityNone")}
                                    </option>
                                    {SEVERITY_VALUES.map(severity => (
                                        <option key={severity} value={severity}>
                                            {t(`admin.form.severities.${severity}`)}
                                        </option>
                                    ))}
                                </Select>
                                <OptionIconSelect
                                    value={option.icon}
                                    onChange={icon => updateOption(index, "icon", icon)}
                                />
                                {previewLabel(option).trim() !== "" && (
                                    <p
                                        className={cx(
                                            fr.cx("fr-text--sm"),
                                            classes.optionPreview
                                        )}
                                    >
                                        {t("admin.form.optionPreview")}
                                        <AttributeOptionBadge
                                            label={previewLabel(option)}
                                            severity={option.severity || undefined}
                                            icon={option.icon || undefined}
                                        />
                                    </p>
                                )}
                            </fieldset>
                        );
                    })}
                    <div className={fr.cx("fr-fieldset__element")}>
                        <Button
                            type="button"
                            priority="secondary"
                            size="small"
                            iconId="fr-icon-add-line"
                            onClick={() =>
                                update("options", [...form.options, makeEmptyOption()])
                            }
                        >
                            {t("admin.form.addOption")}
                        </Button>
                    </div>
                </fieldset>
            )}

            <h3 className={fr.cx("fr-h6", "fr-mt-4w")}>
                {t("admin.form.sectionDisplay")}
            </h3>
            <Input
                label={t("admin.form.labelFr")}
                state={errors.label ? "error" : "default"}
                stateRelatedMessage={errors.label}
                nativeInputProps={{
                    value: form.labelFr,
                    onChange: e => update("labelFr", e.target.value)
                }}
            />
            <Input
                label={t("admin.form.labelEn")}
                nativeInputProps={{
                    value: form.labelEn,
                    onChange: e => update("labelEn", e.target.value)
                }}
            />
            <Input
                label={t("admin.form.descriptionFr")}
                textArea
                nativeTextAreaProps={{
                    value: form.descriptionFr,
                    onChange: e => update("descriptionFr", e.target.value)
                }}
            />
            <Input
                label={t("admin.form.descriptionEn")}
                textArea
                nativeTextAreaProps={{
                    value: form.descriptionEn,
                    onChange: e => update("descriptionEn", e.target.value)
                }}
            />
            <Select
                label={t("admin.form.detailsPlacement")}
                hint={isCards ? t("admin.form.cardsPlacementHint") : undefined}
                nativeSelectProps={{
                    value: form.detailsPlacement,
                    onChange: e => update("detailsPlacement", e.target.value)
                }}
            >
                {attributeDetailsSections.map(section => {
                    // Only the selected option, shown in the closed select, repeats the section
                    const placementOption = (value: string, label: string) => (
                        <option key={value} value={value}>
                            {value === form.detailsPlacement
                                ? `${t(sectionLabelKeys[section])} › ${label}`
                                : label}
                        </option>
                    );
                    return (
                        <optgroup key={section} label={t(sectionLabelKeys[section])}>
                            {section === "summary" &&
                                !isCards &&
                                placementOption(
                                    "presentation",
                                    t("previewTab.presentation")
                                )}
                            {subsections
                                .filter(subsection => subsection.section === section)
                                .map(subsection =>
                                    placementOption(
                                        subsectionKey(subsection),
                                        subsectionLabel(subsection)
                                    )
                                )}
                            {placementOption(
                                `new:${section}`,
                                t("admin.form.newSubsection")
                            )}
                        </optgroup>
                    );
                })}
            </Select>
            {form.detailsPlacement.startsWith("new:") && (
                <>
                    <Input
                        label={t("admin.form.detailsSubsectionFr")}
                        state={errors.subsection ? "error" : "default"}
                        stateRelatedMessage={errors.subsection}
                        nativeInputProps={{
                            value: form.subsectionFr,
                            onChange: e => update("subsectionFr", e.target.value)
                        }}
                    />
                    <Input
                        label={t("admin.form.detailsSubsectionEn")}
                        nativeInputProps={{
                            value: form.subsectionEn,
                            onChange: e => update("subsectionEn", e.target.value)
                        }}
                    />
                </>
            )}
            {!isCards && (
                <fieldset className={fr.cx("fr-fieldset")}>
                    <legend className={fr.cx("fr-fieldset__legend")}>
                        {t("admin.form.displayInCardIcon")}
                    </legend>
                    <div
                        className={`${fr.cx("fr-fieldset__content")} ${classes.iconRow}`}
                    >
                        <IconChoice
                            selected={form.displayInCardIcon === ""}
                            label={t("admin.form.iconNone")}
                            onClick={() => update("displayInCardIcon", "")}
                        >
                            <span aria-hidden="true">—</span>
                        </IconChoice>
                        {attributeCardIconValues.map(v => (
                            <IconChoice
                                key={v}
                                selected={form.displayInCardIcon === v}
                                label={t(`admin.form.optionIcons.${v}`)}
                                onClick={() => update("displayInCardIcon", v)}
                            >
                                <i
                                    className={fr.cx(iconClassByValue[v])}
                                    aria-hidden="true"
                                />
                            </IconChoice>
                        ))}
                    </div>
                </fieldset>
            )}

            <h3 className={fr.cx("fr-h6", "fr-mt-4w")}>
                {t("admin.form.sectionBehavior")}
            </h3>
            <Checkbox
                options={[
                    {
                        label: t("admin.form.displayInForm"),
                        nativeInputProps: {
                            checked: form.displayInForm,
                            onChange: e => update("displayInForm", e.target.checked)
                        }
                    },
                    {
                        label: t("admin.form.editableByAdminOnly"),
                        nativeInputProps: {
                            checked: form.editableByAdminOnly,
                            onChange: e => update("editableByAdminOnly", e.target.checked)
                        }
                    },
                    {
                        label: t("admin.form.displayInDetails"),
                        nativeInputProps: {
                            checked: form.displayInDetails,
                            onChange: e => update("displayInDetails", e.target.checked)
                        }
                    },
                    ...(isCards
                        ? []
                        : [
                              {
                                  label: t("admin.form.enableFiltering"),
                                  nativeInputProps: {
                                      checked: form.enableFiltering,
                                      onChange: (e: ChangeEvent<HTMLInputElement>) =>
                                          update("enableFiltering", e.target.checked)
                                  }
                              }
                          ]),
                    {
                        label: t("admin.form.required"),
                        nativeInputProps: {
                            checked: form.required,
                            onChange: e => update("required", e.target.checked)
                        }
                    }
                ]}
            />
        </modal.Component>
    );
}

const useStyles = tss.withName({ AttributeDefinitionFormModal }).create(() => ({
    option: {
        border: 0,
        minWidth: 0,
        display: "grid",
        gridTemplateColumns: "repeat(3, minmax(0, 1fr)) auto",
        alignItems: "start",
        columnGap: fr.spacing("4v"),
        [fr.breakpoints.down("md")]: {
            gridTemplateColumns: "repeat(2, minmax(0, 1fr))"
        }
    },
    removeOption: {
        marginTop: fr.spacing("8v")
    },
    optionPreview: {
        gridColumn: "3 / -1",
        alignSelf: "end",
        minHeight: "2.5rem",
        display: "flex",
        alignItems: "center",
        gap: fr.spacing("2v"),
        [fr.breakpoints.down("md")]: {
            gridColumn: "1 / -1"
        }
    },
    iconRow: {
        display: "flex",
        flexWrap: "wrap",
        gap: fr.spacing("2v")
    }
}));
