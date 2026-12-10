// SPDX-FileCopyrightText: 2021-2025 DINUM <floss@numerique.gouv.fr>
// SPDX-FileCopyrightText: 2024-2025 Université Grenoble Alpes
// SPDX-License-Identifier: MIT

import type { LocalizedString } from "../../ports/GetSoftwareExternalData";

export type AttributeKind = "boolean" | "string" | "number" | "date" | "url" | "enum" | "text" | "cards";

export type AttributeOptionSeverity = "success" | "warning" | "error" | "info" | "new";

export const attributeCardIcons = ["computer", "france", "question", "thumbs-up", "chat", "star"] as const;

export type AttributeCardIcon = (typeof attributeCardIcons)[number];

export const attributeOptionIcons = ["check", "eye", "warning", ...attributeCardIcons] as const;

export type AttributeOptionIcon = (typeof attributeOptionIcons)[number];

export type AttributeOption = {
    value: string;
    label: LocalizedString;
    severity?: AttributeOptionSeverity;
    icon?: AttributeOptionIcon;
};

/** Sections without content of their own, like security, only show when one of their attributes is filled in */
export const attributeDetailsSections = [
    "summary",
    "usages",
    "security",
    "deployment",
    "similar-software",
    "sources"
] as const;

export type AttributeDetailsSection = (typeof attributeDetailsSections)[number];

/** Identifies a dedicated subsection, whatever the shape of its stored title */
export const getDetailsSubsectionKey = (section: AttributeDetailsSection, title: LocalizedString) =>
    JSON.stringify(typeof title === "string" ? [section, title, ""] : [section, title.fr ?? "", title.en ?? ""]);

export type AttributeDefinition = {
    name: string;
    kind: AttributeKind;
    label: LocalizedString;
    description?: LocalizedString;
    options?: AttributeOption[];
    displayInForm: boolean;
    editableByAdminOnly: boolean;
    displayInDetails: boolean;
    /** Section of the details page; outside the summary presentation, a subsection title is required */
    detailsSection: AttributeDetailsSection;
    detailsSubsection?: LocalizedString;
    displayInCardIcon: AttributeCardIcon | undefined;
    enableFiltering: boolean;
    required: boolean;
    displayOrder: number;
    createdAt: Date;
    updatedAt: Date;
};

/**
 * DSFR pictograms a card of a `cards` attribute can show.
 * Add freely, but never remove one without migrating the stored cards that use it:
 * the public catalog API validates its whole output and would fail on them.
 */
export const attributeCardPictograms = [
    "search",
    "document-search",
    "document",
    "contract",
    "sign-document",
    "conclusion",
    "coding",
    "system",
    "community",
    "human-cooperation",
    "information",
    "success",
    "warning"
] as const;

export type AttributeCardPictogram = (typeof attributeCardPictograms)[number];

/** `http(s):` opens the page, `mailto:` writes to the contact */
export type AttributeCardLink = { label: string; url: string };

/** One card of a `cards` attribute; its texts are the software's, not translated */
export type AttributeCard = {
    pictogram: AttributeCardPictogram;
    title: string;
    subtitle?: string;
    content: string;
    links: AttributeCardLink[];
};

export type AttributeValue = boolean | string | number | Date | null | AttributeCard[];

export type CustomAttributes = Record<string, AttributeValue>;
