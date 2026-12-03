// SPDX-FileCopyrightText: 2021-2026 DINUM <floss@numerique.gouv.fr>
// SPDX-FileCopyrightText: 2024-2026 Université Grenoble Alpes
// SPDX-License-Identifier: MIT

import { useId } from "react";
import type { ApiTypes } from "api";
import { fr } from "@codegouvfr/react-dsfr";
import { tss } from "tss-react";
import MenuItem from "@mui/material/MenuItem";
import SelectMui from "@mui/material/Select";
import { InputBase } from "@mui/material";
import Checkbox from "@mui/material/Checkbox";
import ListItemText from "@mui/material/ListItemText";
import ListSubheader from "@mui/material/ListSubheader";
import { useResolveLocalizedString } from "ui/i18n";

type Props = {
    label: string;
    hintText: string;
    categories: ApiTypes.SoftwareCategory[];
    value: number[];
    onChange: (categoryIds: number[]) => void;
    disabled: boolean;
};

type LeafCategory = {
    category: ApiTypes.SoftwareCategory;
    ancestors: ApiTypes.SoftwareCategory[];
};

/** Softwares only belong to categories without subcategories: list those in tree order. */
const getLeafCategories = (
    categories: ApiTypes.SoftwareCategory[],
    ancestors: ApiTypes.SoftwareCategory[] = []
): LeafCategory[] =>
    categories
        .filter(category => category.parentId === ancestors.at(-1)?.id)
        .flatMap(category =>
            categories.some(({ parentId }) => parentId === category.id)
                ? getLeafCategories(categories, [...ancestors, category])
                : [{ category, ancestors }]
        );

export function SoftwareCategoriesSelect(props: Props) {
    const { label, hintText, categories, value, onChange, disabled } = props;

    const { classes, cx } = useStyles();
    const { resolveLocalizedString } = useResolveLocalizedString();
    const labelId = useId();

    const leafCategories = getLeafCategories(categories);

    const getGroupLabel = ({ ancestors }: LeafCategory) =>
        ancestors.map(({ label }) => resolveLocalizedString(label)).join(" › ");

    return (
        <div className={cx(fr.cx("fr-select-group"), classes.root)}>
            <label className={fr.cx("fr-label")} id={labelId}>
                {label}
                <span className={fr.cx("fr-hint-text")}>{hintText}</span>
            </label>
            <SelectMui
                multiple
                displayEmpty
                disabled={disabled}
                labelId={labelId}
                value={value}
                onChange={event => {
                    const categoryIds = event.target.value;
                    if (typeof categoryIds === "string") return;
                    onChange(categoryIds);
                }}
                className={cx(fr.cx("fr-select"), classes.select)}
                input={<InputBase />}
                renderValue={categoryIds =>
                    leafCategories
                        .filter(({ category }) => categoryIds.includes(category.id))
                        .map(({ category }) => resolveLocalizedString(category.label))
                        .join(", ")
                }
            >
                {leafCategories.flatMap((leafCategory, index) => {
                    const { category } = leafCategory;
                    const groupLabel = getGroupLabel(leafCategory);
                    const isFirstOfGroup =
                        groupLabel !== "" &&
                        (index === 0 ||
                            getGroupLabel(leafCategories[index - 1]) !== groupLabel);
                    return [
                        ...(isFirstOfGroup
                            ? [
                                  <ListSubheader key={`group-${category.id}`}>
                                      {groupLabel}
                                  </ListSubheader>
                              ]
                            : []),
                        <MenuItem key={category.id} value={category.id}>
                            <Checkbox checked={value.includes(category.id)} />
                            <ListItemText
                                primary={resolveLocalizedString(category.label)}
                            />
                        </MenuItem>
                    ];
                })}
            </SelectMui>
        </div>
    );
}

const useStyles = tss.withName({ SoftwareCategoriesSelect }).create({
    root: {
        marginTop: fr.spacing("4v")
    },
    select: {
        marginTop: fr.spacing("2v"),
        "& > .MuiInputBase-input": {
            padding: 0
        }
    }
});
