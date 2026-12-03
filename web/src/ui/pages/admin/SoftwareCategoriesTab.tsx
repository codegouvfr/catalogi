// SPDX-FileCopyrightText: 2021-2026 DINUM <floss@numerique.gouv.fr>
// SPDX-FileCopyrightText: 2024-2026 Université Grenoble Alpes
// SPDX-License-Identifier: MIT

import { useEffect } from "react";
import { fr } from "@codegouvfr/react-dsfr";
import { Button } from "@codegouvfr/react-dsfr/Button";
import { tss } from "tss-react";
import { useTranslation } from "react-i18next";
import type { ApiTypes } from "api";
import { useCore, useCoreState } from "core";
import { useResolveLocalizedString } from "ui/i18n";
import { LoadingFallback } from "ui/shared/LoadingFallback";
import {
    flattenSoftwareCategoryTree,
    type SoftwareCategoryTreeRow
} from "./softwareCategoryTree";
import { openSoftwareCategoryFormModal } from "./SoftwareCategoryFormModal";
import { openSoftwareCategoryRemovalModal } from "./SoftwareCategoryRemovalModal";

export function SoftwareCategoriesTab() {
    const { t } = useTranslation();
    const { classes } = useStyles();
    const { adminSoftwareCategories } = useCore().functions;
    const { isLoading, categories } = useCoreState("adminSoftwareCategories", "main");

    useEffect(() => {
        adminSoftwareCategories.fetch();
    }, []);

    const rows = flattenSoftwareCategoryTree(categories);

    return (
        <section>
            <div className={classes.sectionHeader}>
                <div>
                    <h2 className={fr.cx("fr-h4")}>
                        {t("admin.softwareCategories.title")}
                    </h2>
                    <p className={fr.cx("fr-text--sm", "fr-mb-0")}>
                        {t("admin.softwareCategories.subtitle")}
                    </p>
                </div>
                <Button
                    priority="primary"
                    iconId="fr-icon-add-line"
                    onClick={() =>
                        openSoftwareCategoryFormModal({
                            mode: "create",
                            parentId: undefined
                        })
                    }
                >
                    {t("admin.softwareCategories.add")}
                </Button>
            </div>

            {isLoading && categories.length === 0 ? (
                <LoadingFallback />
            ) : rows.length === 0 ? (
                <p className={fr.cx("fr-text--sm")}>
                    {t("admin.softwareCategories.empty")}
                </p>
            ) : (
                <div className="fr-table fr-table--bordered">
                    <div className="fr-table__wrapper">
                        <div className="fr-table__container">
                            <div className="fr-table__content">
                                <table>
                                    <thead>
                                        <tr>
                                            <th scope="col">
                                                {t(
                                                    "admin.softwareCategories.columnLabel"
                                                )}
                                            </th>
                                            <th
                                                scope="col"
                                                className={classes.cellCentered}
                                            >
                                                {t(
                                                    "admin.softwareCategories.columnSoftwareCount"
                                                )}
                                            </th>
                                            <th
                                                scope="col"
                                                className={classes.cellCentered}
                                            >
                                                {t(
                                                    "admin.softwareCategories.columnActions"
                                                )}
                                            </th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {rows.map(row => (
                                            <SoftwareCategoryRow
                                                key={row.category.id}
                                                row={row}
                                            />
                                        ))}
                                    </tbody>
                                </table>
                            </div>
                        </div>
                    </div>
                </div>
            )}
        </section>
    );
}

function SoftwareCategoryRow(props: {
    row: SoftwareCategoryTreeRow<ApiTypes.AdminSoftwareCategory>;
}) {
    const { category, depth, siblings, hasChildren } = props.row;
    const { t } = useTranslation();
    const { classes, cx } = useStyles();
    const { adminSoftwareCategories } = useCore().functions;
    const { isSaving } = useCoreState("adminSoftwareCategories", "main");
    const { resolveLocalizedString } = useResolveLocalizedString();

    const label = resolveLocalizedString(category.label);
    const index = siblings.findIndex(({ id }) => id === category.id);

    const move = (offset: -1 | 1) => {
        const ids = siblings.map(({ id }) => id);
        [ids[index], ids[index + offset]] = [ids[index + offset], ids[index]];
        adminSoftwareCategories
            .reorder({ parentId: category.parentId, ids })
            .catch(() => {
                /* sillApi.errorHandler already alerted the user */
            });
    };

    return (
        <tr>
            <td className={cx(fr.cx("fr-cell--multiline"), classes.labelCell)}>
                <div style={{ paddingLeft: `${depth * 1.5}rem` }}>
                    <div className={hasChildren ? classes.parentLabel : undefined}>
                        {label}
                    </div>
                    <code className={cx(fr.cx("fr-text--xs"), classes.slug)}>
                        {category.slug}
                    </code>
                </div>
            </td>
            <td className={classes.cellCentered}>
                {hasChildren ? "—" : category.softwareCount}
            </td>
            <td className={classes.cellCentered}>
                <span className={classes.actions}>
                    <Button
                        priority="tertiary no outline"
                        size="small"
                        iconId="fr-icon-arrow-up-line"
                        title={t("admin.softwareCategories.moveUp", { label })}
                        disabled={isSaving || index === 0}
                        onClick={() => move(-1)}
                    />
                    <Button
                        priority="tertiary no outline"
                        size="small"
                        iconId="fr-icon-arrow-down-line"
                        title={t("admin.softwareCategories.moveDown", { label })}
                        disabled={isSaving || index === siblings.length - 1}
                        onClick={() => move(1)}
                    />
                    <Button
                        priority="tertiary no outline"
                        size="small"
                        iconId="fr-icon-add-line"
                        title={
                            category.softwareCount > 0
                                ? t("admin.softwareCategories.addChildDisabled")
                                : t("admin.softwareCategories.addChild", { label })
                        }
                        // Softwares only belong to categories without subcategories.
                        disabled={category.softwareCount > 0}
                        onClick={() =>
                            openSoftwareCategoryFormModal({
                                mode: "create",
                                parentId: category.id
                            })
                        }
                    />
                    <Button
                        priority="tertiary no outline"
                        size="small"
                        iconId="fr-icon-edit-line"
                        title={t("admin.softwareCategories.edit", { label })}
                        onClick={() =>
                            openSoftwareCategoryFormModal({ mode: "edit", category })
                        }
                    />
                    <Button
                        priority="tertiary no outline"
                        size="small"
                        iconId="fr-icon-delete-line"
                        title={
                            hasChildren
                                ? t("admin.softwareCategories.removeDisabled")
                                : t("admin.softwareCategories.remove", { label })
                        }
                        disabled={hasChildren}
                        onClick={() => openSoftwareCategoryRemovalModal(category)}
                    />
                </span>
            </td>
        </tr>
    );
}

const useStyles = tss.withName({ SoftwareCategoriesTab }).create(() => ({
    sectionHeader: {
        display: "flex",
        justifyContent: "space-between",
        alignItems: "flex-start",
        gap: fr.spacing("4v"),
        marginBottom: fr.spacing("4v"),
        flexWrap: "wrap"
    },
    cellCentered: {
        textAlign: "center"
    },
    labelCell: {
        minWidth: "20rem"
    },
    parentLabel: {
        fontWeight: "bold"
    },
    slug: {
        opacity: 0.6,
        wordBreak: "break-all"
    },
    actions: {
        display: "inline-flex",
        alignItems: "center",
        gap: fr.spacing("1v")
    }
}));
