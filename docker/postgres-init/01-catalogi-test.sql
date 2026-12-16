// SPDX-FileCopyrightText: 2021-2026 DINUM <floss@numerique.gouv.fr>
// SPDX-FileCopyrightText: 2024-2026 Université Grenoble Alpes
// SPDX-License-Identifier: MIT

-- Dedicated database for the api e2e tests (see TEST_DATABASE_URL in api/src/tools/test.helpers.ts).
-- Only executed on first init of the postgres container (empty docker-data volume).
CREATE DATABASE catalogi_test;
