// SPDX-FileCopyrightText: 2021-2025 DINUM <floss@numerique.gouv.fr>
// SPDX-FileCopyrightText: 2024-2025 Université Grenoble Alpes
// SPDX-License-Identifier: MIT

import Tooltip from "@mui/material/Tooltip";
import type { ApiTypes } from "api";
import { memo } from "react";
import { useTranslation } from "react-i18next";
import { useResolveLocalizedString } from "ui/i18n";
import { fr } from "@codegouvfr/react-dsfr";
import { tss } from "tss-react";
import { useFromNow } from "ui/datetimeUtils";
import { DetailUsersAndReferents } from "ui/shared/DetailUsersAndReferents";
import softwareLogoPlaceholder from "ui/assets/software_logo_placeholder.png";
import Markdown from "react-markdown";
import { useCoreState } from "../../../core";
import { CustomAttributesInCard } from "./CustomAttributeInCard";

import type { Link } from "type-route";

type BaseSoftwareProps = {
    image?: string;
    name: string;
    description: string;
    customAttributes?: ApiTypes.CustomAttributes;
    latestVersion?: {
        version?: string;
        releaseDate?: string;
    };
    softwareDetailsLink?: Link;
    declareFormLink?: Link;
    softwareUsersAndReferentsLink?: Link;
    searchHighlight?: {
        searchChars: string[];
        highlightedIndexes: number[];
    };
    userDeclaration?: {
        isUser: boolean;
        isReferent: boolean;
    };
};

type SoftwareWithCounts = BaseSoftwareProps & {
    userCount: number;
    referentCount: number;
    operatingSystems?: Partial<Record<string, boolean>>;
    runtimePlatforms?: string[];
};

type SoftwareFromList = BaseSoftwareProps &
    Pick<
        ApiTypes.SoftwareInList,
        | "userAndReferentCountByOrganization"
        | "operatingSystems"
        | "runtimePlatforms"
        | "status"
    >;

export type Props = {
    className?: string;
    software: SoftwareWithCounts | SoftwareFromList;
};

function isSoftwareFromList(
    software: SoftwareWithCounts | SoftwareFromList
): software is SoftwareFromList {
    return "userAndReferentCountByOrganization" in software;
}

export const SoftwareCatalogCard = memo(({ className, software }: Props) => {
    const {
        image,
        name: softwareName,
        customAttributes,
        latestVersion,
        description,
        softwareUsersAndReferentsLink,
        softwareDetailsLink,
        declareFormLink,
        searchHighlight,
        userDeclaration
    } = software;

    const userCount = isSoftwareFromList(software)
        ? Object.values(software.userAndReferentCountByOrganization)
              .map(({ userCount }) => userCount)
              .reduce((prev, curr) => prev + curr, 0)
        : software.userCount;

    const referentCount = isSoftwareFromList(software)
        ? Object.values(software.userAndReferentCountByOrganization)
              .map(({ referentCount }) => referentCount)
              .reduce((prev, curr) => prev + curr, 0)
        : software.referentCount;

    const operatingSystems = isSoftwareFromList(software)
        ? software.operatingSystems
        : software.operatingSystems;

    const isInstallableOnUserComputer =
        operatingSystems?.windows || operatingSystems?.linux || operatingSystems?.mac;
    const ui = useCoreState("uiConfig", "main");
    const { currentUser } = useCoreState("userAuthentication", "currentUser");

    // Admins see the full list: flag entries hidden from the catalog by shownStatuses.
    const isOutOfCatalog =
        currentUser?.role === "admin" &&
        isSoftwareFromList(software) &&
        ui?.uiConfig !== undefined &&
        !ui.uiConfig.catalog.shownStatuses.includes(software.status.name);

    const { t } = useTranslation();
    const { resolveLocalizedString } = useResolveLocalizedString();
    const { classes, cx } = useStyles({
        isSearchHighlighted:
            searchHighlight !== undefined ||
            !ui?.uiConfig.catalog.cardOptions.referentCount
    });
    const { fromNowText } = useFromNow({ dateTime: latestVersion?.releaseDate });

    return (
        <div className={cx(fr.cx("fr-card"), classes.root, className)}>
            <div className={classes.cardBody}>
                <a className={cx(classes.headerContainer)} {...softwareDetailsLink}>
                    {(image || ui?.uiConfig.catalog.defaultLogo) && (
                        <div className={classes.logoWrapper}>
                            <img
                                className={cx(classes.logo)}
                                src={image ?? softwareLogoPlaceholder}
                                alt={"software logo"}
                            />
                        </div>
                    )}

                    <div className={cx(classes.header)}>
                        <div className={cx(classes.titleContainer)}>
                            <h3 className={cx(classes.title)}>{softwareName}</h3>
                            <div className={cx(classes.titleActionsContainer)}>
                                {isOutOfCatalog && (
                                    <span className={cx(classes.outOfCatalogBadge)}>
                                        {t("softwareCatalogCard.outOfCatalog")}
                                    </span>
                                )}
                                {isInstallableOnUserComputer && (
                                    <Tooltip
                                        title={t("softwareCatalogCard.hasDesktopApp")}
                                        arrow
                                    >
                                        <i className={fr.cx("fr-icon-computer-line")} />
                                    </Tooltip>
                                )}
                                <CustomAttributesInCard
                                    customAttributes={customAttributes}
                                    attributeDefinitions={ui?.attributeDefinitions}
                                />
                            </div>
                        </div>
                        {userDeclaration?.isReferent ? (
                            <span
                                className={fr.cx(
                                    "fr-badge--no-icon",
                                    "fr-badge--blue-cumulus",
                                    "fr-badge",
                                    "fr-badge--sm",
                                    "fr-mb-1v"
                                )}
                            >
                                {t("softwareCatalogCard.youAreReferent")}
                            </span>
                        ) : userDeclaration?.isUser ? (
                            <span
                                className={fr.cx(
                                    "fr-badge--no-icon",
                                    "fr-badge--green-archipel",
                                    "fr-badge",
                                    "fr-badge--sm",
                                    "fr-mb-1v"
                                )}
                            >
                                {t("softwareCatalogCard.youAreUser")}
                            </span>
                        ) : null}
                        <div>
                            {latestVersion !== undefined && (
                                <p
                                    className={cx(
                                        fr.cx("fr-card__detail"),
                                        classes.softwareVersionContainer
                                    )}
                                >
                                    {latestVersion?.releaseDate &&
                                        t("softwareCatalogCard.latestVersion", {
                                            fromNowText
                                        })}
                                    {latestVersion?.version && (
                                        <span
                                            className={cx(
                                                fr.cx(
                                                    "fr-badge--no-icon",
                                                    "fr-badge--yellow-tournesol",
                                                    "fr-badge",
                                                    "fr-badge--sm"
                                                ),
                                                classes.badgeVersion
                                            )}
                                        >
                                            {latestVersion?.version}
                                        </span>
                                    )}
                                </p>
                            )}
                        </div>
                    </div>
                </a>

                <div className={cx(fr.cx("fr-card__desc"), classes.description)}>
                    {searchHighlight !== undefined && (
                        <p className={cx(fr.cx("fr-text--xs"), classes.searchHighlight)}>
                            {searchHighlight.searchChars.map((char, i) =>
                                searchHighlight.highlightedIndexes.includes(i) ? (
                                    <span key={i}>{char}</span>
                                ) : (
                                    char
                                )
                            )}{" "}
                        </p>
                    )}

                    <Markdown>{resolveLocalizedString(description)}</Markdown>
                </div>

                {ui?.uiConfig.catalog.cardOptions.referentCount && (
                    <DetailUsersAndReferents
                        seeUserAndReferent={
                            referentCount > 0 || userCount > 0
                                ? softwareUsersAndReferentsLink
                                : undefined
                        }
                        referentCount={referentCount}
                        userCount={userCount}
                        className={classes.detailUsersAndReferents}
                    />
                )}
            </div>
            <div className={classes.footer}>
                {ui?.uiConfig.catalog.cardOptions.userCase &&
                    !userDeclaration?.isReferent &&
                    !userDeclaration?.isUser && (
                        <a
                            className={cx(
                                fr.cx("fr-btn", "fr-btn--secondary", "fr-text--sm"),
                                classes.declareReferentOrUserButton
                            )}
                            {...declareFormLink}
                        >
                            {t("softwareCatalogCard.declareOneselfReferent")}
                        </a>
                    )}
                <div className={cx(classes.footerActionsContainer)}>
                    <a className={cx(classes.footerActionLink)} {...softwareDetailsLink}>
                        <i className={fr.cx("fr-icon-arrow-right-line")} />
                    </a>
                </div>
            </div>
        </div>
    );
});

const useStyles = tss
    .withName({ SoftwareCatalogCard })
    .withParams<{ isSearchHighlighted: boolean }>()
    .create(({ isSearchHighlighted }) => ({
        root: {
            backgroundColor: fr.colors.decisions.background.default.grey.default,
            "&&&": {
                ...fr.spacing("padding", {
                    topBottom: "7v",
                    rightLeft: "6v"
                }),
                [fr.breakpoints.down("md")]: {
                    ...fr.spacing("padding", {
                        topBottom: "5v",
                        rightLeft: "3v"
                    })
                }
            }
        },
        searchHighlight: {
            fontStyle: "italic",
            color: fr.colors.decisions.text.mention.grey.default,
            "& > span": {
                color: fr.colors.decisions.text.active.blueFrance.default,
                fontWeight: "bold"
            }
        },
        cardBody: {
            height: "100%",
            display: "flex",
            flexDirection: "column",
            marginBottom: fr.spacing("8v")
        },
        headerContainer: {
            display: "flex",
            alignItems: "center",
            marginBottom: fr.spacing("4v"),
            backgroundImage: "unset"
        },
        header: {
            width: "100%"
        },
        logoWrapper: {
            width: fr.spacing("14v"),
            aspectRatio: "auto 1/1",
            marginRight: fr.spacing("3v"),
            overflow: "hidden"
        },
        logo: {
            height: "100%"
        },
        titleContainer: {
            display: "flex",
            justifyContent: "space-between"
        },
        title: {
            margin: 0,
            color: fr.colors.decisions.text.title.grey.default,
            display: "-webkit-box",
            WebkitBoxOrient: "vertical",
            WebkitLineClamp: "1",
            whiteSpace: "pre-wrap",
            overflow: "hidden"
        },
        outOfCatalogBadge: {
            display: "inline-flex",
            alignItems: "center",
            justifyContent: "center",
            borderRadius: "50%",
            padding: fr.spacing("1v"),
            backgroundColor: fr.colors.decisions.background.flat.redMarianne.default,
            color: fr.colors.decisions.text.inverted.blueFrance.default,
            fontSize: "0.6rem",
            fontWeight: 700,
            lineHeight: 1.1,
            textAlign: "center",
            maxWidth: "4.5rem",
            maxHeight: "4.5rem"
        },
        titleActionsContainer: {
            display: "flex",
            alignItems: "center",
            gap: fr.spacing("2v"),
            "&>i": {
                color: fr.colors.decisions.text.title.blueFrance.default,
                "&::before": {
                    "--icon-size": fr.spacing("4v")
                }
            }
        },
        softwareVersionContainer: {
            [fr.breakpoints.down("md")]: {
                fontSize: fr.spacing("2v")
            }
        },
        badgeVersion: {
            ...fr.spacing("margin", { rightLeft: "1v" }),
            whiteSpace: "nowrap",
            overflow: "hidden",
            textOverflow: "ellipsis",
            maxWidth: "30%"
        },
        description: {
            marginTop: 0,
            marginBottom: fr.spacing("3v"),
            color: fr.colors.decisions.text.default.grey.default,
            overflow: "hidden",
            display: "-webkit-box",
            WebkitBoxOrient: "vertical",
            WebkitLineClamp: isSearchHighlighted ? "5" : "3",
            whiteSpace: "pre-wrap"
        },
        detailUsersAndReferents: {
            order: 4,
            marginTop: "auto"
        },
        footer: {
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            [fr.breakpoints.down("md")]: {
                flexDirection: "column",
                justifyContent: "flex-start",
                alignItems: "flex-start"
            }
        },
        declareReferentOrUserButton: {
            [fr.breakpoints.down("md")]: {
                width: "100%",
                justifyContent: "center"
            }
        },
        footerActionsContainer: {
            display: "flex",
            marginLeft: fr.spacing("4v"),
            flex: 1,
            justifyContent: "flex-end",
            color: fr.colors.decisions.text.title.blueFrance.default,
            [fr.breakpoints.down("md")]: {
                marginLeft: 0,
                marginTop: fr.spacing("3v"),
                gap: fr.spacing("4v"),
                alignSelf: "end"
            }
        },
        footerActionLink: {
            background: "none"
        }
    }));
