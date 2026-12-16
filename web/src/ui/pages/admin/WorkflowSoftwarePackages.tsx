// SPDX-FileCopyrightText: 2021-2025 DINUM <floss@numerique.gouv.fr>
// SPDX-FileCopyrightText: 2024-2025 Université Grenoble Alpes
// SPDX-License-Identifier: MIT

import { fr } from "@codegouvfr/react-dsfr";
import { useTranslation } from "react-i18next";
import { tss } from "tss-react";

export function WorkflowSoftwarePackages() {
    const { t } = useTranslation();
    const { classes } = useStyles();

    return (
        <section className={classes.section}>
            <h2 className={fr.cx("fr-h4")}>{t("admin.workflow.title")}</h2>
            <p className={fr.cx("fr-text--sm")}>{t("admin.workflow.subtitle")}</p>
        </section>
    );
}

const useStyles = tss.withName({ WorkflowSoftwarePackages }).create(() => ({
    section: {
        marginBottom: fr.spacing("8v")
    }
}));
