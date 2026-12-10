// SPDX-FileCopyrightText: 2021-2026 DINUM <floss@numerique.gouv.fr>
// SPDX-FileCopyrightText: 2024-2026 Université Grenoble Alpes
// SPDX-License-Identifier: MIT

import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { fr } from "@codegouvfr/react-dsfr";
import { tss } from "tss-react";

/** Select look, opening a grid of glyph buttons: a native select can't show icons */
export function GlyphGridSelect<Value extends string>(props: {
    label: ReactNode;
    value: Value;
    options: readonly Value[];
    getLabel: (value: Value) => string;
    /** Decorative: the label names the choice */
    renderGlyph: (value: Value) => ReactNode;
    /** Glyph next to the selected label, the grid one by default */
    renderTriggerGlyph?: (value: Value) => ReactNode;
    /** The glyph speaks for itself: the selected label is left to screen readers */
    isTriggerLabelHidden?: boolean;
    /** Side of a grid button, in px */
    cellSize?: number;
    columns?: number;
    /** Pictograms are blue themselves, a filled button would hide them */
    selectedLook?: "filled" | "outlined";
    className?: string;
    onChange: (value: Value) => void;
}) {
    const {
        label,
        value,
        options,
        getLabel,
        renderGlyph,
        renderTriggerGlyph = renderGlyph,
        isTriggerLabelHidden = false,
        cellSize = 40,
        columns = 5,
        selectedLook = "filled",
        className,
        onChange
    } = props;
    const labelId = useId();
    const buttonId = useId();
    const panelId = useId();
    const rootRef = useRef<HTMLDivElement>(null);
    const triggerRef = useRef<HTMLButtonElement>(null);
    const [isOpen, setIsOpen] = useState(false);

    useEffect(() => {
        if (!isOpen) return;
        // Window capture runs before DSFR's Escape handler, which would close a surrounding modal
        const onKeyDown = (event: KeyboardEvent) => {
            if (event.key !== "Escape") return;
            event.stopPropagation();
            setIsOpen(false);
            triggerRef.current?.focus();
        };
        // Clicked buttons don't take focus in Safari, so blur can't detect outside clicks
        const onPointerDown = (event: PointerEvent) => {
            if (!rootRef.current?.contains(event.target as Node)) setIsOpen(false);
        };
        window.addEventListener("keydown", onKeyDown, true);
        document.addEventListener("pointerdown", onPointerDown);
        return () => {
            window.removeEventListener("keydown", onKeyDown, true);
            document.removeEventListener("pointerdown", onPointerDown);
        };
    }, [isOpen]);
    const { classes, cx } = useStyles();

    return (
        <div
            ref={rootRef}
            className={cx(fr.cx("fr-select-group"), classes.root, className)}
            onBlur={event => {
                // Tabbing out; outside clicks are handled above
                const { relatedTarget } = event;
                if (
                    relatedTarget !== null &&
                    !event.currentTarget.contains(relatedTarget)
                ) {
                    setIsOpen(false);
                }
            }}
        >
            <label id={labelId} className={fr.cx("fr-label")} htmlFor={buttonId}>
                {label}
            </label>
            <button
                ref={triggerRef}
                id={buttonId}
                type="button"
                aria-labelledby={`${labelId} ${buttonId}`}
                aria-expanded={isOpen}
                aria-controls={panelId}
                className={cx(fr.cx("fr-select"), classes.trigger)}
                onClick={() => setIsOpen(!isOpen)}
            >
                {renderTriggerGlyph(value)}
                <span className={isTriggerLabelHidden ? fr.cx("fr-sr-only") : undefined}>
                    {getLabel(value)}
                </span>
            </button>
            {isOpen && (
                <div
                    id={panelId}
                    role="group"
                    aria-labelledby={labelId}
                    className={classes.panel}
                    style={{
                        width: columns * cellSize + (columns + 1) * 8,
                        gridTemplateColumns: `repeat(auto-fit, ${cellSize}px)`
                    }}
                >
                    {options.map(option => (
                        <IconChoice
                            key={option}
                            selected={option === value}
                            label={getLabel(option)}
                            size={cellSize}
                            selectedLook={selectedLook}
                            onClick={() => {
                                onChange(option);
                                setIsOpen(false);
                                triggerRef.current?.focus();
                            }}
                        >
                            {renderGlyph(option)}
                        </IconChoice>
                    ))}
                </div>
            )}
        </div>
    );
}

export function IconChoice(props: {
    selected: boolean;
    label: string;
    onClick: () => void;
    children: ReactNode;
    /** Side of the button, in px */
    size?: number;
    selectedLook?: "filled" | "outlined";
}) {
    const {
        selected,
        label,
        onClick,
        children,
        size = 40,
        selectedLook = "filled"
    } = props;
    const { classes, cx } = useStyles();
    const isFilled = selected && selectedLook === "filled";
    return (
        <button
            type="button"
            title={label}
            aria-label={label}
            aria-pressed={selected}
            onClick={onClick}
            style={{ width: size, height: size }}
            className={cx(
                fr.cx("fr-btn", "fr-btn--sm", !isFilled && "fr-btn--tertiary"),
                classes.iconButton,
                selected && selectedLook === "outlined" && classes.outlinedSelected
            )}
        >
            {children}
        </button>
    );
}

const useStyles = tss.withName({ GlyphGridSelect }).create({
    root: {
        position: "relative"
    },
    trigger: {
        display: "flex",
        alignItems: "center",
        gap: fr.spacing("2v"),
        textAlign: "left"
    },
    panel: {
        position: "absolute",
        top: "100%",
        left: 0,
        zIndex: 1,
        maxWidth: "calc(100vw - 6rem)",
        display: "grid",
        gap: fr.spacing("2v"),
        padding: fr.spacing("2v"),
        backgroundColor: fr.colors.decisions.background.overlap.grey.default,
        boxShadow: "var(--overlap-shadow)"
    },
    iconButton: {
        padding: 0,
        justifyContent: "center"
    },
    outlinedSelected: {
        boxShadow: `inset 0 0 0 2px ${fr.colors.decisions.border.active.blueFrance.default}`
    }
});
