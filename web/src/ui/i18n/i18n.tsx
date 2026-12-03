// SPDX-FileCopyrightText: 2021-2025 DINUM <floss@numerique.gouv.fr>
// SPDX-FileCopyrightText: 2024-2025 Université Grenoble Alpes
// SPDX-License-Identifier: MIT

import { createI18nApi, declareComponentKeys } from "i18nifty";
import type { Language } from "api";
import { assert } from "tsafe/assert";
import type { Equals } from "tsafe";
import { statefulObservableToStatefulEvt } from "powerhooks/tools/StatefulObservable/statefulObservableToStatefulEvt";
import { z } from "zod";
import { createUnionSchema } from "ui/tools/zod/createUnionSchema";

export const languages = ["fr", "en"] as const satisfies Language[];
export { declareComponentKeys };

export const fallbackLanguage = "en";

export type LocalizedString = Parameters<typeof resolveLocalizedString>[0];

const {
    useTranslation,
    resolveLocalizedString,
    useLang,
    $lang,
    useResolveLocalizedString
} = createI18nApi<typeof import("ui/App").i18n>()(
    { languages, fallbackLanguage },
    {
        en: {
            App: {
                yes: "Yes",
                no: "No",
                "not applicable": "Not applicable",
                previous: "Previous",
                next: "Next",
                "add software": "Add Software",
                "update software": "Update Software",
                "add software or service": "Add Software or Service",
                "add instance": "Add Instance",
                "update instance": "Update Instance",
                required: "This field is required",
                "invalid url": 'Invalid URL. It must start with "http"',
                "invalid version": "The value must be numeric (e.g., 2.0.1)",
                all: "All",
                allFeminine: "All",
                loading: "Loading...",
                "no result": "No results",
                search: "Search",
                validate: "Validate",
                "not provided": "Not provided"
            }
        },
        fr: {
            /* spell-checker: disable */
            App: {
                yes: "Oui",
                no: "Non",
                "not applicable": "Non applicable",
                previous: "Précédent",
                next: "Suivant",
                "add software": "Ajouter un logiciel",
                "update software": "Mettre à jour un logiciel",
                "add software or service": "Ajouter un logiciel ou un service",
                "add instance": "Ajouter une instance",
                "update instance": "Modifier une instance",
                required: "Ce champ est requis",
                "invalid url": 'URL invalide. Elle doit commencer par "http"',
                "invalid version": "La valeur doit être numérique (Exemple : 2.0.1)",
                all: "Tous",
                allFeminine: "Toutes",
                loading: "Chargement...",
                "no result": "Aucun Résultat",
                search: "Rechercher",
                validate: "Valider",
                "not provided": "Non Renseigné"
            }
        }
    }
);

export { useTranslation, resolveLocalizedString, useLang, useResolveLocalizedString };

export const evtLang = statefulObservableToStatefulEvt({
    statefulObservable: $lang
});

export const zLocalizedString = z.union([
    z.string(),
    z.record(createUnionSchema(languages), z.string())
]);

{
    type Got = ReturnType<(typeof zLocalizedString)["parse"]>;
    type Expected = LocalizedString;

    assert<Equals<Got, Expected>>();
}
