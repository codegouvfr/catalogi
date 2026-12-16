// SPDX-FileCopyrightText: 2021-2025 DINUM <floss@numerique.gouv.fr>
// SPDX-FileCopyrightText: 2024-2025 Université Grenoble Alpes
// SPDX-License-Identifier: MIT

import { convertSourceConfigToRequestInit } from "../../../../tools/sourceConfig";
import { Source } from "../../../usecases/readWriteCatalogiData";
import { formatDateToYYYMMDD } from "../../../utils";
import { Zenodo } from "./type";

const ZENODO_API_API_TIMEOUT = 60 * 1000;

export const makeZenodoApi = (source?: Source) => {
    const timeOutBreak = source?.configuration?.rateLimitRetryDuration ?? ZENODO_API_API_TIMEOUT;
    const auth = source?.configuration?.auth;
    const config = source?.configuration ? convertSourceConfigToRequestInit(source.configuration) : {};

    const getRecord = async (zenodoRecordId: number): Promise<Zenodo.Record | undefined> => {
        const url = `https://zenodo.org/api/records/${zenodoRecordId}`;

        const res = await fetch(url, config).catch(err => {
            console.error(err);
            throw new Error(err);
        });

        if (res.status === 404) {
            console.debug(`Could not find records : ${zenodoRecordId}`);
            return undefined;
        }

        if (res.status === 429) {
            await new Promise(resolve => setTimeout(resolve, timeOutBreak));
            return getRecord(zenodoRecordId);
        }

        return res.json();
    };
    const getRecordByDOI = async (zenodoDOI: string): Promise<Zenodo.Record | undefined> => {
        const url = `https://zenodo.org/doi/${zenodoDOI}`;

        const res = await fetch(url, config).catch(err => {
            console.error(err);
            throw new Error(err);
        });

        if (res.status === 404) {
            console.debug(`Could not find records : ${zenodoDOI}`);
            return undefined;
        }

        if (res.status === 429) {
            await new Promise(resolve => setTimeout(resolve, timeOutBreak));
            return getRecordByDOI(zenodoDOI);
        }

        if (url !== res.url) {
            const urlParsed = res.url.split("/");
            return getRecord(Number(urlParsed[urlParsed.length - 1]));
        }

        return undefined;
    };

    const getRecordByName = async (name: string, type: string): Promise<Zenodo.Response<Zenodo.Record>> => {
        const url = `https://zenodo.org/api/records?q=title:${name} AND type:${type}`;

        const res = await fetch(url, config).catch(err => {
            console.error(err);
            throw new Error(err);
        });

        if (res.status === 404) {
            throw new Error(`Could find endpoint`);
        }

        if (res.status === 429) {
            await new Promise(resolve => setTimeout(resolve, timeOutBreak));
            return getRecordByName(name, type);
        }

        return res.json();
    };

    const getAllSoftware = async (params: { page?: number; date: Date }): Promise<Zenodo.Response<Zenodo.Record>> => {
        const { page = 1 } = params;
        const size = auth ? 100 : 25;
        const formatedDate: string = formatDateToYYYMMDD(params.date);

        const url = `https://zenodo.org/api/records?q=type:software AND created:[${formatedDate} TO *]&size=${size}&page=${page}&sort=-mostrecent&all_versions=false`;

        const res = await fetch(encodeURI(url), config).catch(err => {
            console.error(err);
            throw new Error(err);
        });

        if (res.status === 404) {
            throw new Error(`Could find endpoint`);
        }

        if (res.status === 429 || res.status === 504) {
            await new Promise(resolve => setTimeout(resolve, timeOutBreak));
            return getAllSoftware(params);
        }

        if (res.status !== 200) {
            throw new Error(res.status.toString());
        }

        return res.json();
    };

    const getCommunities = async (zenodoRecordId: number): Promise<Zenodo.Response<Zenodo.Community> | undefined> => {
        const url = `https://zenodo.org/api/records/${zenodoRecordId}/communities`;

        const res = await fetch(url, config).catch(err => {
            console.error(err);
            throw new Error(err);
        });

        if (res.status === 404) {
            console.debug(`Could not find commuties for record : ${zenodoRecordId}`);
            return undefined;
        }

        if (res.status === 429) {
            await new Promise(resolve => setTimeout(resolve, timeOutBreak));
            return getCommunities(zenodoRecordId);
        }

        return res.json();
    };

    return {
        records: {
            get: getRecord,
            getByDOI: getRecordByDOI,
            getByNameAndType: getRecordByName,
            getCommunities: getCommunities,
            getAllSoftware: getAllSoftware
        }
    };
};
