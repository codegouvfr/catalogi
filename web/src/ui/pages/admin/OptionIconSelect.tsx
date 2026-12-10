// SPDX-FileCopyrightText: 2021-2025 DINUM <floss@numerique.gouv.fr>
// SPDX-FileCopyrightText: 2024-2025 Université Grenoble Alpes
// SPDX-License-Identifier: MIT

import { fr } from "@codegouvfr/react-dsfr";
import { attributeOptionIcons, type ApiTypes } from "api";
import { useTranslation } from "react-i18next";
import { optionIconClassByValue } from "ui/shared/attributeIcons";
import { GlyphGridSelect } from "ui/shared/GlyphGridSelect";

export { IconChoice } from "ui/shared/GlyphGridSelect";

type OptionIcon = "" | ApiTypes.AttributeOptionIcon;

const optionIcons = ["", ...attributeOptionIcons] as const;

export const OptionIconSelect = (props: {
    value: OptionIcon;
    onChange: (value: OptionIcon) => void;
}) => {
    const { value, onChange } = props;
    const { t } = useTranslation();

    const iconGlyph = (icon: OptionIcon) =>
        icon === "" ? (
            <span aria-hidden="true">—</span>
        ) : (
            <i aria-hidden="true" className={fr.cx(optionIconClassByValue[icon])} />
        );

    return (
        <GlyphGridSelect
            label={t("admin.form.optionIcon")}
            value={value}
            options={optionIcons}
            getLabel={icon =>
                icon === ""
                    ? t("admin.form.iconNone")
                    : t(`admin.form.optionIcons.${icon}`)
            }
            renderGlyph={iconGlyph}
            renderTriggerGlyph={icon => (icon === "" ? null : iconGlyph(icon))}
            onChange={onChange}
        />
    );
};
