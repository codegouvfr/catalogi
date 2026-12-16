// SPDX-FileCopyrightText: 2021-2025 DINUM <floss@numerique.gouv.fr>
// SPDX-FileCopyrightText: 2024-2025 Université Grenoble Alpes
// SPDX-License-Identifier: MIT

import { useEffect, useState } from "react";
import { fr } from "@codegouvfr/react-dsfr";
import { Button } from "@codegouvfr/react-dsfr/Button";
import { useTranslation } from "react-i18next";
import { tss } from "tss-react";
import { softwareCatalogueStatusNames } from "api";
import { useCore, useCoreState } from "core";
import { SelectNext } from "ui/shared/SelectNext";
import { LoadingFallback } from "ui/shared/LoadingFallback";

export function WorkflowSoftwarePackages() {
    const { t } = useTranslation();
    const { classes } = useStyles();

    const { adminWorkflow } = useCore().functions;
    const { isLoadingScripts, hasScriptsLoadFailed, scripts, isRunning, lastRunMessage } =
        useCoreState("adminWorkflow", "main");

    const [status, setStatus] = useState<string | undefined>(undefined);
    const [scriptName, setScriptName] = useState<string | undefined>(undefined);
    const [selectedWorkflowSoftwareIds, setSelectedWorkflowSoftwareIds] = useState<
        Set<number>
    >(new Set());

    useEffect(() => {
        adminWorkflow.fetchScripts();
    }, []);

    return (
        <section className={classes.section}>
            <div className={classes.header}>
                <h2 className={fr.cx("fr-h4")}>{t("admin.workflow.title")}</h2>
                <p className={fr.cx("fr-text--sm")}>{t("admin.workflow.subtitle")}</p>
            </div>

            <div className={classes.filters}>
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
                            value: scriptName ?? "",
                            onChange: event =>
                                setScriptName(event.target.value || undefined)
                        }}
                        options={scripts.map(name => ({
                            value: name,
                            label: name
                        }))}
                    />
                )}

                <Button
                    priority="primary"
                    iconId="fr-icon-play-line"
                    disabled={
                        scriptName === undefined ||
                        selectedWorkflowSoftwareIds.size === 0 ||
                        isRunning
                    }
                    onClick={() =>
                        adminWorkflow.runScript({
                            scriptName: scriptName!,
                            softwareIds: [...selectedWorkflowSoftwareIds]
                        })
                    }
                >
                    {isRunning
                        ? t("admin.workflow.running")
                        : t("admin.workflow.runButton", {
                              count: selectedWorkflowSoftwareIds.size
                          })}
                </Button>
            </div>

            {lastRunMessage !== undefined && (
                <p className={fr.cx("fr-text--sm", "fr-mt-2v")}>{lastRunMessage}</p>
            )}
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
        flexWrap: "wrap"
    },
    filterSelect: {
        maxWidth: "20rem"
    }
}));
