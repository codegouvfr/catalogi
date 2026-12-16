// SPDX-FileCopyrightText: 2021-2026 DINUM <floss@numerique.gouv.fr>
// SPDX-FileCopyrightText: 2024-2026 Université Grenoble Alpes
// SPDX-License-Identifier: MIT

import { useEffect, useRef } from "react";
import { fr } from "@codegouvfr/react-dsfr";
import { Badge } from "@codegouvfr/react-dsfr/Badge";
import { Button } from "@codegouvfr/react-dsfr/Button";
import { Checkbox } from "@codegouvfr/react-dsfr/Checkbox";
import { useTranslation } from "react-i18next";
import { tss } from "tss-react";
import type { State as SoftwareCatalogState } from "core/usecases/softwareCatalog";
import { pageSizeOptions } from "core/usecases/adminWorkflow.slice";
import { SelectNext } from "ui/shared/SelectNext";
import { getFormattedDate } from "ui/datetimeUtils";
import { useLang } from "ui/i18n";
import { routes } from "ui/routes";

const statusSeverity: Record<string, "success" | "warning" | "error" | "info"> = {
    published: "success",
    submitted: "warning",
    "waiting for change": "warning",
    draft: "info",
    rejected: "error",
    archived: "error"
};

type Props = {
    /** The softwares to display (already filtered by the parent) */
    softwares: SoftwareCatalogState.Software[];
    selectedSoftwareIds: Set<number>;
    onSelectedSoftwareIdsChange: (selectedSoftwareIds: Set<number>) => void;
    pageSize: number;
    onPageSizeChange: (pageSize: number) => void;
    page: number;
    onPageChange: (page: number) => void;
    isRefreshingExternalData: boolean;
    onUpdateExternalData: (softwareId: number) => void;
};

export function WorkflowSoftwareTable(props: Props) {
    const {
        softwares,
        selectedSoftwareIds,
        onSelectedSoftwareIdsChange,
        pageSize,
        onPageSizeChange,
        page,
        onPageChange,
        isRefreshingExternalData,
        onUpdateExternalData
    } = props;

    const { t } = useTranslation();
    const { lang } = useLang();
    const { classes, cx } = useStyles();

    // The list changed (new filter/search) or the page size changed:
    // go back to the first page.
    const onPageChangeRef = useRef(onPageChange);
    onPageChangeRef.current = onPageChange;
    useEffect(() => {
        onPageChangeRef.current(1);
    }, [softwares, pageSize]);

    const pageCount = Math.max(1, Math.ceil(softwares.length / pageSize));
    const currentPage = Math.min(page, pageCount);
    const pageSoftwares = softwares.slice(
        (currentPage - 1) * pageSize,
        currentPage * pageSize
    );

    const pageIds = pageSoftwares.map(software => software.id);
    const allPageSelected =
        pageIds.length > 0 && pageIds.every(id => selectedSoftwareIds.has(id));

    const toggleSoftware = (id: number) => {
        const next = new Set(selectedSoftwareIds);
        if (next.has(id)) {
            next.delete(id);
        } else {
            next.add(id);
        }
        onSelectedSoftwareIdsChange(next);
    };

    const togglePage = () => {
        const next = new Set(selectedSoftwareIds);
        if (pageIds.every(id => next.has(id))) {
            pageIds.forEach(id => next.delete(id));
        } else {
            pageIds.forEach(id => next.add(id));
        }
        onSelectedSoftwareIdsChange(next);
    };

    return (
        <>
            <div className="fr-table fr-table--bordered">
                <div className="fr-table__wrapper">
                    <div className="fr-table__container">
                        <div className="fr-table__content">
                            <table>
                                <thead>
                                    <tr>
                                        <th scope="col" className={classes.cellCentered}>
                                            <Checkbox
                                                small
                                                className={fr.cx("fr-mb-0")}
                                                options={[
                                                    {
                                                        label: (
                                                            <span className="fr-sr-only">
                                                                {t(
                                                                    "admin.workflow.selectAllOnPage"
                                                                )}
                                                            </span>
                                                        ),
                                                        nativeInputProps: {
                                                            checked: allPageSelected,
                                                            onChange: togglePage
                                                        }
                                                    }
                                                ]}
                                            />
                                        </th>
                                        <th scope="col">
                                            {t("admin.workflow.columnSoftware")}
                                        </th>
                                        <th scope="col">
                                            {t("softwareCatalogSearch.statusLabel")}
                                        </th>
                                        <th scope="col">
                                            {t("admin.workflow.columnLastFetch")}
                                        </th>
                                        <th scope="col" className={classes.cellCentered}>
                                            {t("admin.customAttributes.columnActions")}
                                        </th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {pageSoftwares.map(software => (
                                        <tr key={software.id}>
                                            <td className={classes.cellCentered}>
                                                <Checkbox
                                                    small
                                                    className={fr.cx("fr-mb-0")}
                                                    options={[
                                                        {
                                                            label: (
                                                                <span className="fr-sr-only">
                                                                    {t(
                                                                        "admin.workflow.selectSoftware",
                                                                        {
                                                                            name: software.name
                                                                        }
                                                                    )}
                                                                </span>
                                                            ),
                                                            nativeInputProps: {
                                                                checked:
                                                                    selectedSoftwareIds.has(
                                                                        software.id
                                                                    ),
                                                                onChange: () =>
                                                                    toggleSoftware(
                                                                        software.id
                                                                    )
                                                            }
                                                        }
                                                    ]}
                                                />
                                            </td>
                                            <td
                                                className={cx(
                                                    fr.cx("fr-cell--multiline"),
                                                    classes.nameCell
                                                )}
                                            >
                                                <a
                                                    {...routes.softwareDetails({
                                                        id: software.id
                                                    }).link}
                                                    className={fr.cx("fr-link")}
                                                >
                                                    {software.name}
                                                </a>
                                            </td>
                                            <td>
                                                <Badge
                                                    small
                                                    severity={
                                                        statusSeverity[
                                                            software.status.name
                                                        ] ?? "info"
                                                    }
                                                >
                                                    {t(
                                                        `softwareStatusNames.${software.status.name}`
                                                    )}
                                                </Badge>
                                            </td>
                                            <td>
                                                {software.lastFetch !== undefined
                                                    ? getFormattedDate({
                                                          time: new Date(
                                                              software.lastFetch
                                                          ).getTime(),
                                                          lang
                                                      })
                                                    : t("admin.workflow.neverFetched")}
                                            </td>
                                            <td className={classes.cellCentered}>
                                                <Button
                                                    priority="tertiary no outline"
                                                    size="small"
                                                    iconId="fr-icon-refresh-line"
                                                    disabled={isRefreshingExternalData}
                                                    onClick={() =>
                                                        onUpdateExternalData(software.id)
                                                    }
                                                >
                                                    {t(
                                                        "admin.workflow.refreshExternalData"
                                                    )}
                                                </Button>
                                            </td>
                                        </tr>
                                    ))}
                                    {pageSoftwares.length === 0 && (
                                        <tr>
                                            <td colSpan={5}>
                                                {t(
                                                    "softwareCatalogControlled.noSoftwareFound"
                                                )}
                                            </td>
                                        </tr>
                                    )}
                                </tbody>
                            </table>
                        </div>
                    </div>
                </div>
            </div>

            <div className={classes.pagination}>
                <Button
                    priority="tertiary"
                    iconId="fr-icon-arrow-left-line"
                    disabled={currentPage <= 1}
                    onClick={() => onPageChange(currentPage - 1)}
                >
                    {t("app.previous")}
                </Button>
                <span className={fr.cx("fr-text--sm", "fr-mb-0")}>
                    {t("admin.workflow.pageOf", {
                        page: currentPage,
                        total: pageCount
                    })}
                </span>
                <Button
                    priority="tertiary"
                    iconId="fr-icon-arrow-right-line"
                    iconPosition="right"
                    disabled={currentPage >= pageCount}
                    onClick={() => onPageChange(currentPage + 1)}
                >
                    {t("app.next")}
                </Button>
                <SelectNext
                    className={classes.pageSizeSelect}
                    label={t("admin.workflow.pageSizeLabel")}
                    nativeSelectProps={{
                        value: String(pageSize),
                        onChange: event => onPageSizeChange(Number(event.target.value))
                    }}
                    options={pageSizeOptions.map(size => ({
                        value: String(size),
                        label: String(size)
                    }))}
                />
            </div>
        </>
    );
}

const useStyles = tss.withName({ WorkflowSoftwareTable }).create(() => ({
    cellCentered: {
        textAlign: "center",
        width: "3rem",
        verticalAlign: "middle",
        "& .fr-checkbox-group": {
            display: "inline-block"
        },
        // The sr-only label has no height: give it the height of the sm box
        // so the absolutely positioned ::before stays inside the cell.
        "& .fr-checkbox-group--sm input[type=checkbox] + label": {
            minHeight: "1rem",
            "&::before": {
                marginTop: 0
            }
        }
    },
    nameCell: {
        minWidth: "16rem"
    },
    pagination: {
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        gap: fr.spacing("4v"),
        marginTop: fr.spacing("4v"),
        flexWrap: "wrap"
    },
    pageSizeSelect: {
        maxWidth: "8rem"
    }
}));
