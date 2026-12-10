// SPDX-FileCopyrightText: 2021-2026 DINUM <floss@numerique.gouv.fr>
// SPDX-FileCopyrightText: 2024-2026 Université Grenoble Alpes
// SPDX-License-Identifier: MIT

import { useId, useRef, type ReactNode } from "react";
import { fr } from "@codegouvfr/react-dsfr";
import { Button } from "@codegouvfr/react-dsfr/Button";
import { Input } from "@codegouvfr/react-dsfr/Input";
import { attributeCardPictograms, isCardLinkUrl, type ApiTypes } from "api";
import { useTranslation } from "react-i18next";
import { tss } from "tss-react";
import { AttributeCardPictogram } from "ui/shared/AttributeCards";
import { GlyphGridSelect } from "ui/shared/GlyphGridSelect";

type Card = ApiTypes.AttributeCard;

const makeEmptyCard = (): Card => ({
    pictogram: attributeCardPictograms[0],
    title: "",
    content: "",
    links: []
});

const isBlank = (value: string) => value.trim() === "";

/** Every card has a title and a content, every link a label and a web or email address */
export const getAreAttributeCardsValid = (cards: Card[]) =>
    cards.every(
        card =>
            !isBlank(card.title) &&
            !isBlank(card.content) &&
            card.links.every(link => !isBlank(link.label) && isCardLinkUrl(link.url))
    );

/** Trimmed cards, or undefined when there is none to save */
export const getSubmittedAttributeCards = (value: unknown): Card[] | undefined => {
    if (!Array.isArray(value) || value.length === 0) return undefined;
    return (value as Card[]).map(card => ({
        pictogram: card.pictogram,
        title: card.title.trim(),
        // Optional: a blank subtitle is left out rather than saved empty
        ...(card.subtitle?.trim() ? { subtitle: card.subtitle.trim() } : {}),
        content: card.content.trim(),
        links: card.links.map(link => ({
            label: link.label.trim(),
            url: link.url.trim()
        }))
    }));
};

export const AttributeCardsField = (props: {
    label: ReactNode;
    hintText: ReactNode;
    cards: Card[];
    inputRef: (element: HTMLElement | null) => void;
    onChange: (cards: Card[]) => void;
    errorMessage: string | undefined;
}) => {
    const { label, hintText, cards, onChange, errorMessage } = props;
    const { t } = useTranslation();
    const { classes, cx } = useStyles();
    const addCardRef = useRef<HTMLButtonElement>(null);
    const addLinkRefs = useRef<(HTMLButtonElement | null)[]>([]);
    const id = useId();
    const messagesId = `${id}-messages`;

    // Once a submission failed, empty required fields are flagged too, not only blank ones
    const isSubmitFailed = errorMessage !== undefined;
    const getBlankError = (value: string) =>
        isBlank(value) && (isSubmitFailed || value !== "")
            ? t("app.required")
            : undefined;
    const getUrlError = (url: string) => {
        if (url === "") return isSubmitFailed ? t("app.required") : undefined;
        return isCardLinkUrl(url) ? undefined : t("softwareForm.cardsInvalidLinkUrl");
    };

    const updateCard = (index: number, patch: Partial<Card>) =>
        onChange(cards.map((card, i) => (i === index ? { ...card, ...patch } : card)));

    const updateLink = (
        cardIndex: number,
        linkIndex: number,
        patch: Partial<ApiTypes.AttributeCardLink>
    ) =>
        updateCard(cardIndex, {
            links: cards[cardIndex].links.map((link, i) =>
                i === linkIndex ? { ...link, ...patch } : link
            )
        });

    return (
        <fieldset
            ref={group =>
                props.inputRef(
                    group?.querySelector<HTMLElement>(
                        '[aria-invalid="true"], input:invalid, textarea:invalid'
                    ) ??
                        group?.querySelector("button") ??
                        null
                )
            }
            className={fr.cx(
                "fr-fieldset",
                // Only a missing list is the field's own error, the others sit on the faulty inputs
                isSubmitFailed && cards.length === 0 && "fr-fieldset--error"
            )}
            aria-describedby={isSubmitFailed ? messagesId : undefined}
        >
            <legend className={fr.cx("fr-fieldset__legend")}>
                {label}
                {hintText !== undefined && (
                    <span className={fr.cx("fr-hint-text")}>{hintText}</span>
                )}
            </legend>
            {cards.map((card, cardIndex) => {
                const titleError = getBlankError(card.title);
                const contentError = getBlankError(card.content);
                const urlHintId = `${id}-card-${cardIndex}-url-hint`;
                return (
                    <fieldset
                        key={cardIndex}
                        className={cx(fr.cx("fr-fieldset__element"), classes.card)}
                    >
                        <legend
                            className={cx(fr.cx("fr-text--bold"), classes.cardLegend)}
                        >
                            {t("softwareForm.cardsCardLegend", { index: cardIndex + 1 })}
                        </legend>
                        <GlyphGridSelect
                            className={classes.pictogramSelect}
                            label={t("softwareForm.cardsPictogram")}
                            value={card.pictogram}
                            options={attributeCardPictograms}
                            getLabel={pictogram =>
                                t(`softwareForm.cardsPictograms.${pictogram}`)
                            }
                            renderGlyph={pictogram => (
                                <AttributeCardPictogram
                                    pictogram={pictogram}
                                    fontSize="2.5rem"
                                />
                            )}
                            renderTriggerGlyph={pictogram => (
                                <AttributeCardPictogram
                                    pictogram={pictogram}
                                    fontSize="1.5rem"
                                />
                            )}
                            isTriggerLabelHidden
                            cellSize={56}
                            // Narrow enough for a 320px wide screen
                            columns={4}
                            selectedLook="outlined"
                            onChange={pictogram => updateCard(cardIndex, { pictogram })}
                        />
                        <Input
                            label={t("softwareForm.cardsTitle")}
                            state={titleError !== undefined ? "error" : "default"}
                            stateRelatedMessage={titleError}
                            nativeInputProps={{
                                value: card.title,
                                "aria-invalid": titleError !== undefined,
                                required: true,
                                onChange: e =>
                                    updateCard(cardIndex, { title: e.target.value })
                            }}
                        />
                        <Input
                            label={t("softwareForm.cardsSubtitle")}
                            hintText={t("softwareForm.cardsSubtitleHint")}
                            nativeInputProps={{
                                value: card.subtitle ?? "",
                                onChange: e =>
                                    updateCard(cardIndex, { subtitle: e.target.value })
                            }}
                        />
                        <Input
                            label={t("softwareForm.cardsContent")}
                            textArea
                            state={contentError !== undefined ? "error" : "default"}
                            stateRelatedMessage={contentError}
                            nativeTextAreaProps={{
                                value: card.content,
                                "aria-invalid": contentError !== undefined,
                                required: true,
                                rows: 4,
                                onChange: e =>
                                    updateCard(cardIndex, { content: e.target.value })
                            }}
                        />
                        <p
                            className={fr.cx(
                                "fr-text--bold",
                                card.links.length > 0 ? "fr-mb-1v" : "fr-mb-2w"
                            )}
                        >
                            {t("softwareForm.cardsLinks")}
                        </p>
                        {/* Once for all the links: a hint on the address alone would push its field below the label one */}
                        {card.links.length > 0 && (
                            <p
                                id={urlHintId}
                                className={fr.cx("fr-hint-text", "fr-mb-2w")}
                            >
                                {t("softwareForm.cardsLinkUrlHint")}
                            </p>
                        )}
                        {card.links.map((link, linkIndex) => {
                            const labelError = getBlankError(link.label);
                            const urlError = getUrlError(link.url);
                            return (
                                <div key={linkIndex} className={classes.link}>
                                    <Input
                                        label={t("softwareForm.cardsLinkLabel")}
                                        state={
                                            labelError !== undefined ? "error" : "default"
                                        }
                                        stateRelatedMessage={labelError}
                                        nativeInputProps={{
                                            value: link.label,
                                            "aria-invalid": labelError !== undefined,
                                            required: true,
                                            onChange: e =>
                                                updateLink(cardIndex, linkIndex, {
                                                    label: e.target.value
                                                })
                                        }}
                                    />
                                    <Input
                                        label={t("softwareForm.cardsLinkUrl")}
                                        state={
                                            urlError !== undefined ? "error" : "default"
                                        }
                                        stateRelatedMessage={urlError}
                                        nativeInputProps={{
                                            value: link.url,
                                            "aria-invalid": urlError !== undefined,
                                            required: true,
                                            "aria-describedby": urlHintId,
                                            onChange: e =>
                                                updateLink(cardIndex, linkIndex, {
                                                    url: e.target.value
                                                })
                                        }}
                                    />
                                    <Button
                                        type="button"
                                        className={classes.removeLink}
                                        priority="tertiary no outline"
                                        iconId="fr-icon-delete-line"
                                        title={t("softwareForm.cardsRemoveLink", {
                                            link: linkIndex + 1,
                                            card: cardIndex + 1
                                        })}
                                        onClick={() => {
                                            if (linkIndex === card.links.length - 1) {
                                                addLinkRefs.current[cardIndex]?.focus();
                                            }
                                            updateCard(cardIndex, {
                                                links: card.links.filter(
                                                    (_, i) => i !== linkIndex
                                                )
                                            });
                                        }}
                                    />
                                </div>
                            );
                        })}
                        <div className={classes.cardActions}>
                            <Button
                                type="button"
                                ref={button => {
                                    addLinkRefs.current[cardIndex] = button;
                                }}
                                priority="secondary"
                                size="small"
                                iconId="fr-icon-add-line"
                                onClick={() =>
                                    updateCard(cardIndex, {
                                        links: [...card.links, { label: "", url: "" }]
                                    })
                                }
                            >
                                {t("softwareForm.cardsAddLink")}
                            </Button>
                            <Button
                                type="button"
                                priority="tertiary"
                                size="small"
                                iconId="fr-icon-delete-line"
                                onClick={() => {
                                    if (cardIndex === cards.length - 1) {
                                        addCardRef.current?.focus();
                                    }
                                    onChange(cards.filter((_, i) => i !== cardIndex));
                                }}
                            >
                                {t("softwareForm.cardsRemoveCard", {
                                    index: cardIndex + 1
                                })}
                            </Button>
                        </div>
                    </fieldset>
                );
            })}
            <div className={fr.cx("fr-fieldset__element")}>
                <Button
                    type="button"
                    ref={addCardRef}
                    priority="secondary"
                    iconId="fr-icon-add-line"
                    onClick={() => onChange([...cards, makeEmptyCard()])}
                >
                    {t("softwareForm.cardsAddCard")}
                </Button>
            </div>
            {errorMessage !== undefined && (
                <div
                    id={messagesId}
                    className={fr.cx("fr-messages-group")}
                    aria-live="assertive"
                >
                    <p className={fr.cx("fr-message", "fr-message--error")}>
                        {errorMessage}
                    </p>
                </div>
            )}
        </fieldset>
    );
};

const useStyles = tss.withName({ AttributeCardsField }).create({
    card: {
        minWidth: 0,
        margin: 0,
        marginBottom: fr.spacing("4v"),
        padding: fr.spacing("6v"),
        border: `1px solid ${fr.colors.decisions.border.default.grey.default}`
    },
    cardLegend: {
        float: "left",
        width: "100%",
        marginBottom: fr.spacing("4v")
    },
    pictogramSelect: {
        // Below the floated legend
        clear: "both",
        // The pictogram and the chevron
        maxWidth: "8rem"
    },
    link: {
        display: "grid",
        gridTemplateColumns: "repeat(2, minmax(0, 1fr)) auto",
        alignItems: "start",
        columnGap: fr.spacing("4v"),
        [fr.breakpoints.down("md")]: {
            gridTemplateColumns: "minmax(0, 1fr)"
        }
    },
    removeLink: {
        marginTop: fr.spacing("8v"),
        [fr.breakpoints.down("md")]: {
            marginTop: 0,
            marginBottom: fr.spacing("4v")
        }
    },
    cardActions: {
        display: "flex",
        flexWrap: "wrap",
        gap: fr.spacing("4v")
    }
});
