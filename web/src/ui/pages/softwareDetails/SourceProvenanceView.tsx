// SPDX-FileCopyrightText: 2021-2025 DINUM <floss@numerique.gouv.fr>
// SPDX-FileCopyrightText: 2024-2025 Université Grenoble Alpes
// SPDX-License-Identifier: MIT

import { memo, useMemo, type ReactNode } from "react";
import { fr } from "@codegouvfr/react-dsfr";
import { Badge } from "@codegouvfr/react-dsfr/Badge";
import { tss } from "tss-react";
import { useTranslation } from "react-i18next";
import { useLang, useResolveLocalizedString, type LocalizedString } from "ui/i18n";
import { getFormattedDate } from "ui/datetimeUtils";
import { USER_INPUT_SOURCE_SLUG, type ApiTypes } from "api";

export type SourceFieldKey = keyof Omit<
    ApiTypes.SoftwareSourceData,
    | "sourceSlug"
    | "priority"
    | "isSourceActive"
    | "kind"
    | "sourceUrl"
    | "externalId"
    | "lastDataFetchAt"
>;

export type Props = {
    dataBySource: ApiTypes.SoftwareSourceData[];
    /** If set, renders the popover variant scoped to this single field. */
    field?: SourceFieldKey;
    className?: string;
};

export const makeRenderValue =
    (resolveLocalizedString: (v: LocalizedString) => string) =>
    (value: unknown): string => {
        if (value === undefined || value === null) return "";
        if (typeof value === "string") return value;
        if (typeof value === "boolean") return value ? "true" : "false";
        if (Array.isArray(value)) {
            return value
                .map(item =>
                    typeof item === "string"
                        ? item
                        : ((item as { name?: string })?.name ?? JSON.stringify(item))
                )
                .filter(Boolean)
                .join(", ");
        }
        if (typeof value === "object") {
            const asVersion = value as { version?: string; releaseDate?: string };
            if ("version" in asVersion || "releaseDate" in asVersion) {
                return [asVersion.version, asVersion.releaseDate]
                    .filter(Boolean)
                    .join(" — ");
            }
            // Treat as LocalizedString. resolveLocalizedString asserts that at
            // least one entry is a non-empty string, so filter first.
            const localized = Object.fromEntries(
                Object.entries(value as Record<string, unknown>).filter(
                    ([, v]) => typeof v === "string" && v.length > 0
                )
            ) as LocalizedString;
            if (Object.keys(localized).length === 0) return "";
            return resolveLocalizedString(localized);
        }
        return String(value);
    };

// A compile error fires if this list drifts from `SourceFieldKey`.
const FIELD_KEYS = [
    "name",
    "description",
    "image",
    "url",
    "codeRepositoryUrl",
    "softwareHelp",
    "license",
    "latestVersion",
    "keywords",
    "programmingLanguages",
    "applicationCategories",
    "authors",
    "identifiers",
    "referencePublications",
    "providers",
    "operatingSystems",
    "runtimePlatforms",
    "isLibreSoftware"
] as const satisfies readonly SourceFieldKey[];

export const IdentifiersValue = (props: { identifiers: ApiTypes.Identifier[] }) => {
    const { identifiers } = props;
    const { t } = useTranslation();
    const { classes } = useStyles();

    return (
        <div>
            <ul className={classes.identifierList}>
                {identifiers.map((identifier, index) => {
                    const label =
                        identifier.subjectOf?.additionalType ??
                        identifier.subjectOf?.name ??
                        identifier.additionalType ??
                        t("sourceProvenance.identifierFallbackLabel");
                    const url =
                        identifier.url === undefined ? undefined : String(identifier.url);
                    return (
                        <li key={index} className={classes.identifierItem}>
                            <strong>{label}</strong>
                            {" · "}
                            <code>{identifier.value}</code>
                            {url !== undefined && (
                                <>
                                    {" · "}
                                    <a href={url} target="_blank" rel="noreferrer">
                                        {url}
                                    </a>
                                </>
                            )}
                        </li>
                    );
                })}
            </ul>
            <details>
                <summary className={fr.cx("fr-text--sm")}>
                    {t("sourceProvenance.rawJson")}
                </summary>
                <pre className={classes.rawJsonPre}>
                    {JSON.stringify(identifiers, null, 2)}
                </pre>
            </details>
        </div>
    );
};

export const PublicationsValue = (props: {
    publications: ApiTypes.ScholarlyArticle[];
}) => {
    const { publications } = props;
    const { t } = useTranslation();
    const { classes } = useStyles();

    return (
        <div>
            <ul className={classes.identifierList}>
                {publications.map((publication, index) => {
                    const articleId = publication.identifiers[0];
                    const url =
                        articleId?.url === undefined ? undefined : String(articleId.url);
                    return (
                        <li key={index} className={classes.identifierItem}>
                            {publication.headline !== undefined &&
                                publication.headline !== "" && (
                                    <em>{publication.headline}</em>
                                )}
                            {articleId !== undefined && (
                                <>
                                    {publication.headline ? " · " : ""}
                                    <code>{articleId.value}</code>
                                </>
                            )}
                            {url !== undefined && (
                                <>
                                    {" · "}
                                    <a href={url} target="_blank" rel="noreferrer">
                                        {url}
                                    </a>
                                </>
                            )}
                        </li>
                    );
                })}
            </ul>
            <details>
                <summary className={fr.cx("fr-text--sm")}>
                    {t("sourceProvenance.rawJson")}
                </summary>
                <pre className={classes.rawJsonPre}>
                    {JSON.stringify(publications, null, 2)}
                </pre>
            </details>
        </div>
    );
};

const renderFieldValue = (
    key: SourceFieldKey,
    source: ApiTypes.SoftwareSourceData,
    renderValue: (value: unknown) => string
): ReactNode => {
    if (key === "identifiers") {
        return <IdentifiersValue identifiers={source.identifiers ?? []} />;
    }
    if (key === "referencePublications") {
        return <PublicationsValue publications={source.referencePublications ?? []} />;
    }
    return renderValue(source[key]);
};

/** True when `value` is a meaningful contribution (non-empty string/array/object). */
export const hasMeaningfulValue = (value: unknown): boolean => {
    if (value === undefined || value === null) return false;
    if (Array.isArray(value)) return value.length > 0;
    if (typeof value === "object") {
        // Catch empty LocalizedString-like objects ({}, {fr: ""}, {fr: null})
        // and version objects with no usable fields.
        return Object.values(value as object).some(
            x =>
                x !== null &&
                x !== undefined &&
                x !== "" &&
                (!Array.isArray(x) || x.length > 0)
        );
    }
    if (typeof value === "string") return value.length > 0;
    return true;
};

const isFieldPopulated = (
    source: ApiTypes.SoftwareSourceData,
    field: SourceFieldKey
): boolean => hasMeaningfulValue(source[field]);

export const SourceProvenanceView = memo((props: Props) => {
    const { dataBySource, field, className } = props;
    const { classes, cx } = useStyles();
    const { t } = useTranslation();
    const { lang } = useLang();
    const { resolveLocalizedString } = useResolveLocalizedString();
    const renderValue = useMemo(
        () => makeRenderValue(resolveLocalizedString),
        [resolveLocalizedString]
    );

    const renderFetchInfo = (
        source: ApiTypes.SoftwareSourceData
    ): { text: string; title?: string } | null => {
        if (!source.lastDataFetchAt) {
            return source.kind === USER_INPUT_SOURCE_SLUG
                ? null
                : { text: t("sourceProvenance.neverFetched") };
        }
        const when = getFormattedDate({
            time: source.lastDataFetchAt,
            lang,
            doAlwaysShowYear: true,
            showTime: false
        });
        const whenWithTime = getFormattedDate({
            time: source.lastDataFetchAt,
            lang,
            doAlwaysShowYear: true,
            showTime: true
        });
        return {
            text:
                source.kind === USER_INPUT_SOURCE_SLUG
                    ? t("sourceProvenance.lastEditedAt", { when })
                    : t("sourceProvenance.lastFetchedAt", { when }),
            title: whenWithTime
        };
    };

    const getSourceLabel = (source: ApiTypes.SoftwareSourceData): string =>
        t(`sourceProvenance.sourceLabel_${source.kind}`, {
            defaultValue: source.sourceSlug
        });

    // Popover variant: one row per source for the single requested field.
    if (field) {
        const rows = dataBySource.filter(source => isFieldPopulated(source, field));

        if (rows.length === 0) {
            return (
                <div className={cx(classes.popoverRoot, className)}>
                    <p className={fr.cx("fr-text--sm")}>{t("sourceProvenance.noData")}</p>
                </div>
            );
        }

        return (
            <div className={cx(classes.popoverRoot, className)}>
                <h6 className={classes.popoverTitle}>
                    {t("sourceProvenance.popoverTitle", { field })}
                </h6>
                <ul className={classes.popoverList}>
                    {rows.map(source => (
                        <li key={source.sourceSlug} className={classes.popoverRow}>
                            <div className={classes.popoverRowHeader}>
                                <strong>{getSourceLabel(source)}</strong>
                            </div>
                            <div className={classes.popoverValue}>
                                {renderFieldValue(field, source, renderValue)}
                            </div>
                        </li>
                    ))}
                </ul>
            </div>
        );
    }

    // Modal variant: a comparison table — rows = fields, columns = sources.
    if (dataBySource.length === 0) {
        return (
            <div className={cx(classes.modalRoot, className)}>
                <p>{t("sourceProvenance.noData")}</p>
            </div>
        );
    }

    return (
        <div className={cx(classes.modalRoot, className)}>
            <div className={classes.tableScroll}>
                <table className={classes.compareTable}>
                    <thead>
                        <tr>
                            <th className={cx(classes.headCell, classes.firstColHead)}>
                                {t("sourceProvenance.fieldColumnHeader")}
                            </th>
                            {dataBySource.map(source => {
                                const fetchInfo = renderFetchInfo(source);
                                return (
                                    <th
                                        key={source.sourceSlug}
                                        className={classes.headCell}
                                    >
                                        {getSourceLabel(source)}
                                        {!source.isSourceActive && (
                                            <Badge small className={fr.cx("fr-ml-1w")}>
                                                {t("sourceProvenance.inactiveSource")}
                                            </Badge>
                                        )}
                                        {fetchInfo && (
                                            <div
                                                className={classes.timestamp}
                                                title={fetchInfo.title}
                                            >
                                                {fetchInfo.text}
                                            </div>
                                        )}
                                    </th>
                                );
                            })}
                        </tr>
                    </thead>
                    <tbody>
                        {FIELD_KEYS.map(key => (
                            <tr key={key}>
                                <th
                                    scope="row"
                                    className={cx(classes.bodyCell, classes.firstCol)}
                                >
                                    {key}
                                </th>
                                {dataBySource.map(source => (
                                    <td
                                        key={source.sourceSlug}
                                        className={classes.bodyCell}
                                    >
                                        {isFieldPopulated(source, key) ? (
                                            renderFieldValue(key, source, renderValue)
                                        ) : (
                                            <span className={classes.empty}>—</span>
                                        )}
                                    </td>
                                ))}
                            </tr>
                        ))}
                    </tbody>
                </table>
            </div>
        </div>
    );
});

const BORDER = `1px solid ${fr.colors.decisions.border.default.grey.default}`;

const useStyles = tss.withName({ SourceProvenanceView }).create({
    modalRoot: {
        display: "flex",
        flexDirection: "column",
        flex: "1 1 auto",
        minHeight: 0
    },
    tableScroll: {
        overflow: "auto",
        flex: "1 1 auto",
        minHeight: 0,
        maxWidth: "100%",
        scrollbarWidth: "thin",
        scrollbarGutter: "stable"
    },
    compareTable: {
        borderCollapse: "separate",
        borderSpacing: 0,
        width: "max-content",
        minWidth: "100%",
        fontSize: "0.9rem",
        lineHeight: 1.35,
        // A bit of breathing room so the user clearly sees they reached
        // the last row. `padding-bottom` on the scroll container is
        // ignored by browsers when content overflows; `margin-bottom`
        // on a child element is included in the scroll height.
        marginBottom: fr.spacing("4v")
    },
    headCell: {
        position: "sticky",
        top: 0,
        zIndex: 2,
        background: fr.colors.decisions.background.alt.blueFrance.default,
        textAlign: "left",
        verticalAlign: "top",
        padding: `${fr.spacing("2v")} ${fr.spacing("3v")}`,
        borderBottom: BORDER,
        borderRight: BORDER,
        fontWeight: 700,
        maxWidth: 320,
        minWidth: 200,
        wordBreak: "break-word"
    },
    firstColHead: {
        left: 0,
        zIndex: 3,
        maxWidth: 200,
        minWidth: 160
    },
    bodyCell: {
        padding: `${fr.spacing("2v")} ${fr.spacing("3v")}`,
        verticalAlign: "top",
        borderBottom: BORDER,
        borderRight: BORDER,
        maxWidth: 320,
        minWidth: 200,
        background: fr.colors.decisions.background.default.grey.default,
        wordBreak: "break-word",
        overflowWrap: "anywhere"
    },
    firstCol: {
        position: "sticky",
        left: 0,
        zIndex: 1,
        textAlign: "left",
        fontWeight: 700,
        maxWidth: 200,
        minWidth: 160
    },
    timestamp: {
        display: "block",
        color: fr.colors.decisions.text.mention.grey.default,
        fontSize: "0.75rem",
        fontWeight: "normal",
        marginTop: fr.spacing("1v")
    },
    empty: {
        color: fr.colors.decisions.text.mention.grey.default
    },
    popoverRoot: {
        padding: fr.spacing("3v"),
        minWidth: 320,
        maxWidth: 480
    },
    popoverTitle: {
        marginTop: 0,
        marginBottom: fr.spacing("2v")
    },
    popoverList: {
        listStyle: "none",
        margin: 0,
        padding: 0
    },
    popoverRow: {
        padding: fr.spacing("2v"),
        borderBottom: `1px solid ${fr.colors.decisions.border.default.grey.default}`,
        "&:last-child": {
            borderBottom: "none"
        }
    },
    popoverRowHeader: {
        display: "flex",
        alignItems: "center",
        gap: fr.spacing("2v")
    },
    popoverValue: {
        padding: `${fr.spacing("1v")} 0`,
        fontSize: "0.9rem",
        wordBreak: "break-word"
    },
    identifierList: {
        listStyle: "none",
        margin: 0,
        padding: 0
    },
    identifierItem: {
        padding: `${fr.spacing("1v")} 0`,
        wordBreak: "break-word",
        overflowWrap: "anywhere"
    },
    rawJsonPre: {
        marginTop: fr.spacing("1v"),
        padding: fr.spacing("2v"),
        maxHeight: 240,
        overflow: "auto",
        fontSize: "0.75rem",
        background: fr.colors.decisions.background.alt.grey.default,
        borderRadius: 4
    }
});
