// SPDX-FileCopyrightText: 2021-2026 DINUM <floss@numerique.gouv.fr>
// SPDX-FileCopyrightText: 2024-2026 Université Grenoble Alpes
// SPDX-License-Identifier: MIT

import type { ComponentType } from "react";
import { fr } from "@codegouvfr/react-dsfr";
import type { PictoProps } from "@codegouvfr/react-dsfr/picto/utils/PictoWrapper";
import Coding from "@codegouvfr/react-dsfr/picto/Coding";
import Community from "@codegouvfr/react-dsfr/picto/Community";
import Conclusion from "@codegouvfr/react-dsfr/picto/Conclusion";
import Contract from "@codegouvfr/react-dsfr/picto/Contract";
import Document from "@codegouvfr/react-dsfr/picto/Document";
import DocumentSearch from "@codegouvfr/react-dsfr/picto/DocumentSearch";
import HumanCooperation from "@codegouvfr/react-dsfr/picto/HumanCooperation";
import Information from "@codegouvfr/react-dsfr/picto/Information";
import Search from "@codegouvfr/react-dsfr/picto/Search";
import SignDocument from "@codegouvfr/react-dsfr/picto/SignDocument";
import Success from "@codegouvfr/react-dsfr/picto/Success";
import System from "@codegouvfr/react-dsfr/picto/System";
import Warning from "@codegouvfr/react-dsfr/picto/Warning";
import { isCardLinkUrl, isHttpUrl, type ApiTypes } from "api";
import { useTranslation } from "react-i18next";
import { tss } from "tss-react";

const pictogramComponentByValue: Record<
    ApiTypes.AttributeCardPictogram,
    ComponentType<PictoProps>
> = {
    search: Search,
    "document-search": DocumentSearch,
    document: Document,
    contract: Contract,
    "sign-document": SignDocument,
    conclusion: Conclusion,
    coding: Coding,
    system: System,
    community: Community,
    "human-cooperation": HumanCooperation,
    information: Information,
    success: Success,
    warning: Warning
};

export const AttributeCards = (props: { cards: ApiTypes.AttributeCard[] }) => {
    const { cards } = props;
    const { classes, cx } = useStyles();

    return (
        <ul className={classes.list}>
            {cards.map((card, index) => (
                <li key={index} className={classes.card}>
                    <AttributeCardPictogram pictogram={card.pictogram} />
                    <div>
                        <h4 className={cx(fr.cx("fr-h6"), classes.title)}>
                            {card.title}
                        </h4>
                        {card.subtitle !== undefined && card.subtitle !== "" && (
                            <p className={cx(fr.cx("fr-text--sm"), classes.subtitle)}>
                                {card.subtitle}
                            </p>
                        )}
                        {card.content !== "" && (
                            <p className={classes.content}>{card.content}</p>
                        )}
                        {card.links.length > 0 && (
                            <ul className={classes.links}>
                                {card.links.map((link, linkIndex) => (
                                    <li key={linkIndex}>
                                        <AttributeCardLink {...link} />
                                    </li>
                                ))}
                            </ul>
                        )}
                    </div>
                </li>
            ))}
        </ul>
    );
};

export const AttributeCardPictogram = (props: {
    pictogram: ApiTypes.AttributeCardPictogram;
    fontSize?: string;
}) => {
    const { pictogram, fontSize = "3.5rem" } = props;
    const Pictogram = pictogramComponentByValue[pictogram];
    // Stored values outside the list render without pictogram rather than crash
    if (Pictogram === undefined) return <span />;
    return <Pictogram fontSize={fontSize} />;
};

const AttributeCardLink = (props: ApiTypes.AttributeCardLink) => {
    const { label, url } = props;
    const { t } = useTranslation();

    // The value is free text: anything but a web page or an email address stays inert
    if (!isCardLinkUrl(url)) return <span>{label}</span>;

    if (isHttpUrl(url)) {
        // DSFR adds the external link icon to links opening a new window
        return (
            <a
                className={fr.cx("fr-link")}
                href={url}
                target="_blank"
                rel="noopener noreferrer"
                title={`${label} - ${t("softwareDetails.new window")}`}
            >
                {label}
            </a>
        );
    }

    return (
        <a
            className={fr.cx("fr-link", "fr-icon-mail-line", "fr-link--icon-right")}
            href={url}
        >
            {label}
        </a>
    );
};

const useStyles = tss.withName({ AttributeCards }).create({
    list: {
        listStyle: "none",
        margin: 0,
        padding: 0,
        display: "flex",
        flexDirection: "column",
        gap: fr.spacing("6v")
    },
    card: {
        display: "grid",
        gridTemplateColumns: "auto minmax(0, 1fr)",
        columnGap: fr.spacing("6v"),
        alignItems: "start",
        margin: 0,
        padding: fr.spacing("8v"),
        border: `1px solid ${fr.colors.decisions.border.default.grey.default}`,
        borderBottom: `${fr.spacing("1v")} solid ${fr.colors.decisions.border.plain.grey.default}`,
        [fr.breakpoints.down("md")]: {
            gridTemplateColumns: "minmax(0, 1fr)",
            rowGap: fr.spacing("4v"),
            padding: fr.spacing("6v")
        }
    },
    title: {
        marginBottom: fr.spacing("2v")
    },
    subtitle: {
        marginTop: `-${fr.spacing("1v")}`,
        marginBottom: fr.spacing("2v"),
        color: fr.colors.decisions.text.mention.grey.default
    },
    content: {
        whiteSpace: "pre-line",
        marginBottom: 0
    },
    links: {
        listStyle: "none",
        margin: 0,
        marginTop: fr.spacing("4v"),
        padding: 0,
        display: "flex",
        flexWrap: "wrap",
        columnGap: fr.spacing("6v"),
        rowGap: fr.spacing("2v"),
        "& > li": {
            padding: 0
        }
    }
});
