// SPDX-FileCopyrightText: 2021-2026 DINUM <floss@numerique.gouv.fr>
// SPDX-FileCopyrightText: 2024-2026 Université Grenoble Alpes
// SPDX-License-Identifier: MIT

import DOMPurify from "dompurify";
import Markdown from "react-markdown";

type Props = {
    className?: string;
    text: string;
};

type Format = "html" | "markdown" | "text";

const htmlTagPattern = /<\/?[a-z][a-z0-9]*(\s[^>]*)?\/?>/i;
const markdownPattern = /(^|\s)(\*\*|__|\[[^\]]+\]\([^)]+\)|#{1,6}\s|[-*+]\s)/m;

const detectFormat = (text: string): Format => {
    if (htmlTagPattern.test(text)) return "html";
    if (markdownPattern.test(text)) return "markdown";
    return "text";
};

/**
 * Renders a software description that may be plain text, Markdown, or HTML
 * (e.g. HAL abstracts contain raw HTML tags and entities).
 * HTML is sanitized with DOMPurify before rendering.
 */
export const RichDescription = (props: Props) => {
    const { className, text } = props;

    const format = detectFormat(text);

    if (format === "html") {
        const sanitized = DOMPurify.sanitize(text);
        return (
            <div className={className} dangerouslySetInnerHTML={{ __html: sanitized }} />
        );
    }

    if (format === "markdown") {
        return <Markdown className={className}>{text}</Markdown>;
    }

    return <p className={className}>{text}</p>;
};
