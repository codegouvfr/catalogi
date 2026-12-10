// SPDX-FileCopyrightText: 2021-2026 DINUM <floss@numerique.gouv.fr>
// SPDX-FileCopyrightText: 2024-2026 Université Grenoble Alpes
// SPDX-License-Identifier: MIT

import { z } from "zod";
import { isCardLinkUrl } from "../../tools/isHttpUrl";
import {
    attributeCardPictograms,
    type AttributeDefinition,
    type CustomAttributes
} from "./readWriteSillData/attributeTypes";

const nonBlankString = z.string().refine(value => value.trim() !== "");

const zAttributeCards = z
    .array(
        z
            .object({
                pictogram: z.enum(attributeCardPictograms),
                title: nonBlankString,
                subtitle: nonBlankString.optional(),
                content: nonBlankString,
                links: z.array(z.object({ label: nonBlankString, url: z.string().refine(isCardLinkUrl) }).strict())
            })
            .strict()
    )
    .min(1);

/** Names of the enum, text and cards attributes whose value does not match their definition */
export const getInvalidCustomAttributeNames = ({
    attributeDefinitions,
    customAttributes,
    isAdmin
}: {
    attributeDefinitions: AttributeDefinition[];
    customAttributes: CustomAttributes;
    isAdmin: boolean;
}): string[] =>
    attributeDefinitions
        .filter(({ name, kind, options, required, displayInForm, editableByAdminOnly }) => {
            const value = customAttributes[name];
            if (value === undefined || value === null) {
                // Only require a list when the caller can actually fill it in.
                return kind === "cards" && required && displayInForm && (isAdmin || !editableByAdminOnly);
            }

            switch (kind) {
                case "enum":
                    return !options?.some(option => option.value === value);
                case "text":
                    return typeof value !== "string";
                case "cards":
                    return !zAttributeCards.safeParse(value).success;
                default:
                    return false;
            }
        })
        .map(({ name }) => name);
