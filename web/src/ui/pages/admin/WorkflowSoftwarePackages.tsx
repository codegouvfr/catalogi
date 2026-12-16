// SPDX-FileCopyrightText: 2021-2025 DINUM <floss@numerique.gouv.fr>
// SPDX-FileCopyrightText: 2024-2025 Université Grenoble Alpes
// SPDX-License-Identifier: MIT

import { useEffect, useMemo, useState } from "react";
import { fr } from "@codegouvfr/react-dsfr";
import { Alert } from "@codegouvfr/react-dsfr/Alert";
import { Button } from "@codegouvfr/react-dsfr/Button";
import { Input } from "@codegouvfr/react-dsfr/Input";
import { useTranslation } from "react-i18next";
import { tss } from "tss-react";
import { softwareCatalogueStatusNames } from "api";
import { useCore, useCoreState } from "core";
import { SelectNext } from "ui/shared/SelectNext";
import { LoadingFallback } from "ui/shared/LoadingFallback";
import { WorkflowSoftwareTable } from "./WorkflowSoftwareTable";

export function WorkflowSoftwarePackages() {
    const { t } = useTranslation();
    const { classes, cx } = useStyles();

    const { adminWorkflow } = useCore().functions;
    const {
        isLoadingScripts,
        hasScriptsLoadFailed,
        scripts,
        isRunning,
        lastRunMessage,
        selectedScriptName,
        pageSize,
        page,
        isRefreshingExternalData,
        lastRefreshMessage,
        isChangingStatus,
        lastStatusChangeMessage
    } = useCoreState("adminWorkflow", "main");
    const { softwares } = useCoreState("softwareCatalog", "main");

    const [status, setStatus] = useState<string | undefined>(undefined);
    const [manualStatus, setManualStatus] = useState<string | undefined>(undefined);
    const [search, setSearch] = useState("");
    const [selectedWorkflowSoftwareIds, setSelectedWorkflowSoftwareIds] = useState<
        Set<number>
    >(new Set());

    useEffect(() => {
        adminWorkflow.fetchScripts();
    }, []);

    // The selected script lives in the store: it survives tab switches.
    // It is only applied when still available.
    const effectiveScriptName =
        selectedScriptName !== undefined && scripts.includes(selectedScriptName)
            ? selectedScriptName
            : undefined;

    const isRunnable =
        effectiveScriptName !== undefined &&
        selectedWorkflowSoftwareIds.size > 0 &&
        !isRunning;

    const filteredSoftwares = useMemo(() => {
        const searchLower = search.trim().toLowerCase();
        return softwares.filter(software => {
            if (status !== undefined && software.status.name !== status) {
                return false;
            }
            if (searchLower === "") {
                return true;
            }
            return [software.name, software.description, ...software.keywords].some(
                value => value.toLowerCase().includes(searchLower)
            );
        });
    }, [softwares, status, search]);

    // Whether every filtered software (not just the current page) is selected.
    const allFilteredSelected =
        filteredSoftwares.length > 0 &&
        filteredSoftwares.every(software => selectedWorkflowSoftwareIds.has(software.id));

    return (
        <section className={classes.section}>
            <div className={classes.header}>
                <h2 className={fr.cx("fr-h4")}>{t("admin.workflow.title")}</h2>
                <p className={fr.cx("fr-text--sm")}>{t("admin.workflow.subtitle")}</p>
            </div>

            <div className={classes.searchRow}>
                <Input
                    className={classes.searchInput}
                    label={t("app.search")}
                    iconId="fr-icon-search-line"
                    nativeInputProps={{
                        type: "search",
                        value: search,
                        onChange: event => setSearch(event.target.value)
                    }}
                />
                <SelectNext
                    className={classes.filterSelect}
                    label={t("softwareCatalogSearch.statusLabel")}
                    nativeSelectProps={{
                        value: status ?? "",
                        onChange: event => setStatus(event.target.value || undefined)
                    }}
                    options={[
                        {
                            label: t("app.allMasculine"),
                            value: ""
                        },
                        ...softwareCatalogueStatusNames.map(statusName => ({
                            value: statusName,
                            label: t(`softwareStatusNames.${statusName}`)
                        }))
                    ]}
                />
                <p className={cx(fr.cx("fr-text--sm"), classes.resultsCount)}>
                    {t("admin.workflow.resultsCount", {
                        count: filteredSoftwares.length
                    })}
                </p>
            </div>

            <div>
                <p className={classes.actionSubtitle}>
                    {t("admin.workflow.automaticActionLabel")}
                </p>
                <div className={classes.filters}>
                    <Button
                        priority="tertiary"
                        iconId={
                            allFilteredSelected
                                ? "fr-icon-checkbox-circle-line"
                                : "fr-icon-checkbox-line"
                        }
                        disabled={filteredSoftwares.length === 0}
                        onClick={() =>
                            setSelectedWorkflowSoftwareIds(
                                allFilteredSelected
                                    ? new Set()
                                    : new Set(
                                          filteredSoftwares.map(software => software.id)
                                      )
                            )
                        }
                    >
                        {allFilteredSelected
                            ? t("admin.workflow.deselectAll", {
                                  count: filteredSoftwares.length
                              })
                            : t("admin.workflow.selectAll", {
                                  count: filteredSoftwares.length
                              })}
                    </Button>

                    {isLoadingScripts ? (
                        <LoadingFallback />
                    ) : hasScriptsLoadFailed ? (
                        <p className={fr.cx("fr-text--sm", "fr-error-text")}>
                            {t("admin.workflow.scriptsLoadFailed")}
                        </p>
                    ) : scripts.length === 0 ? (
                        <p className={fr.cx("fr-text--sm")}>
                            {t("admin.workflow.noScripts")}
                        </p>
                    ) : (
                        <SelectNext
                            className={classes.filterSelect}
                            label={t("admin.workflow.scriptLabel")}
                            nativeSelectProps={{
                                value: effectiveScriptName ?? "",
                                onChange: event =>
                                    adminWorkflow.setScriptName(event.target.value)
                            }}
                            options={scripts.map(name => ({
                                value: name,
                                label: name
                            }))}
                        />
                    )}

                    <Button
                        priority="primary"
                        iconId={
                            isRunnable ? "fr-icon-play-line" : "fr-icon-pause-circle-line"
                        }
                        disabled={!isRunnable}
                        onClick={async () => {
                            await adminWorkflow.runScript({
                                scriptName: effectiveScriptName!,
                                softwareIds: [...selectedWorkflowSoftwareIds]
                            });
                            // The batch ran: drop the selection.
                            setSelectedWorkflowSoftwareIds(new Set());
                        }}
                    >
                        {isRunning
                            ? t("admin.workflow.running")
                            : t("admin.workflow.runButton", {
                                  count: selectedWorkflowSoftwareIds.size
                              })}
                    </Button>
                </div>
            </div>

            <div>
                <p className={classes.actionSubtitle}>
                    {t("admin.workflow.manualActionLabel")}
                </p>
                <div className={classes.filters}>
                    <SelectNext
                        className={classes.filterSelect}
                        label={t("softwareCatalogSearch.statusLabel")}
                        nativeSelectProps={{
                            value: manualStatus ?? "",
                            onChange: event =>
                                setManualStatus(event.target.value || undefined)
                        }}
                        options={[
                            {
                                label: t("admin.workflow.manualActionPlaceholder"),
                                value: ""
                            },
                            ...softwareCatalogueStatusNames.map(statusName => ({
                                value: statusName,
                                label: t(`softwareStatusNames.${statusName}`)
                            }))
                        ]}
                    />
                    <Button
                        priority="secondary"
                        iconId="fr-icon-edit-line"
                        disabled={
                            manualStatus === undefined ||
                            selectedWorkflowSoftwareIds.size === 0 ||
                            isChangingStatus
                        }
                        onClick={async () => {
                            await adminWorkflow.changeStatuses({
                                statusName:
                                    manualStatus as (typeof softwareCatalogueStatusNames)[number],
                                softwareIds: [...selectedWorkflowSoftwareIds]
                            });
                            // The batch ran: drop the selection.
                            setSelectedWorkflowSoftwareIds(new Set());
                        }}
                    >
                        {t("admin.workflow.applyStatus", {
                            count: selectedWorkflowSoftwareIds.size
                        })}
                    </Button>
                    <Button
                        priority="secondary"
                        iconId="fr-icon-refresh-line"
                        disabled={
                            selectedWorkflowSoftwareIds.size === 0 ||
                            isRefreshingExternalData
                        }
                        onClick={() =>
                            adminWorkflow.refreshExternalData([
                                ...selectedWorkflowSoftwareIds
                            ])
                        }
                    >
                        {t("admin.workflow.refreshAll", {
                            count: selectedWorkflowSoftwareIds.size
                        })}
                    </Button>
                </div>
            </div>

            {lastRunMessage !== undefined && (
                <Alert
                    className={fr.cx("fr-mt-2v")}
                    small
                    severity="success"
                    title={t("admin.workflow.runAccepted")}
                    description={lastRunMessage}
                />
            )}

            {lastRefreshMessage !== undefined && (
                <Alert
                    className={fr.cx("fr-mt-2v")}
                    small
                    severity="info"
                    title={t("admin.workflow.refreshAccepted")}
                    description={lastRefreshMessage}
                />
            )}

            {lastStatusChangeMessage !== undefined && (
                <Alert
                    className={fr.cx("fr-mt-2v")}
                    small
                    severity="success"
                    title={t("admin.workflow.statusChangeAccepted")}
                    description={lastStatusChangeMessage}
                />
            )}

            <hr className={classes.separator} />

            <WorkflowSoftwareTable
                softwares={filteredSoftwares}
                selectedSoftwareIds={selectedWorkflowSoftwareIds}
                onSelectedSoftwareIdsChange={setSelectedWorkflowSoftwareIds}
                pageSize={pageSize}
                onPageSizeChange={size => adminWorkflow.setPageSize(size)}
                page={page}
                onPageChange={p => adminWorkflow.setPage(p)}
                isRefreshingExternalData={isRefreshingExternalData}
                onUpdateExternalData={softwareId =>
                    adminWorkflow.refreshExternalData([softwareId])
                }
            />
        </section>
    );
}

const useStyles = tss.withName({ WorkflowSoftwarePackages }).create(() => ({
    section: {
        marginBottom: fr.spacing("8v")
    },
    header: {
        marginBottom: fr.spacing("4v")
    },
    filters: {
        display: "flex",
        alignItems: "flex-end",
        gap: fr.spacing("4v"),
        flexWrap: "wrap",
        marginBottom: fr.spacing("4v")
    },
    filterSelect: {
        maxWidth: "20rem",
        // Align the selects' input with the Run button on the same row.
        "&.fr-select-group": {
            marginBottom: 0
        }
    },
    searchRow: {
        display: "flex",
        alignItems: "flex-end",
        gap: fr.spacing("4v"),
        marginBottom: fr.spacing("4v"),
        flexWrap: "wrap"
    },
    searchInput: {
        maxWidth: "24rem",
        // Same bottom margin as the selects: align with the results count text.
        "&.fr-input-group": {
            marginBottom: 0
        }
    },
    resultsCount: {
        marginBottom: 0,
        // Vertically center the text on the search input height.
        lineHeight: "2.5rem"
    },
    actionSubtitle: {
        fontWeight: "bold",
        marginBottom: fr.spacing("2v")
    },
    separator: {
        marginTop: fr.spacing("4v"),
        marginBottom: fr.spacing("4v")
    }
}));
