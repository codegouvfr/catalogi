# Genericity: remove remaining "sill" references in code and DB schema (follow-up of #357)

## Contexte
Follow-up of codegouvfr/catalogi#357 (remove legacy SILL config). Audit result: no `SILL_*`
environment variables remain (`.env.sample` is generic; nothing in `deployment-examples/`,
`helm-charts/`, `nginx/`, `docker-compose.*`, `Dockerfile*`) and `web/index.html` was
already cleaned (#395). What remains are `sill` identifiers in code and DB schema.

## Remaining references
- web: `SillApi` port type, `createSillApi` adapter, `sillApi` injected dependency (bootstrap + thunks)
- api: module `readWriteSillData`, method `getAllSillSoftwareExternalIds` (`createPgSoftwareRepository.ts:723`)
- DB: column `instances.mainSoftwareSillId`, type `SILLIdentifier` + field `sill` (`kysely.database.ts:449,473`)
- UI config: key `theSillInAFewWordsParagraphLinks` (`uiConfigSchema.ts:89`), default link `https://code.gouv.fr/sill/readme`

## Tâches
- [ ] Rename web `SillApi`/`createSillApi`/`sillApi` → Catalogi* + all usages
- [ ] Rename api module `readWriteSillData` and `getAllSillSoftwareExternalIds`
- [ ] Migration renaming `instances.mainSoftwareSillId` and `sill`/`SILLIdentifier`
- [ ] Rename uiConfig key `theSillInAFewWordsParagraphLinks` (incl. stored config migration)
- [ ] Keep the "SILL" acronym in translations (product name, intentional)

## Critères d'acceptation
- [ ] No `sill` identifier left in code/config except intentional product-name strings
- [ ] typecheck + tests pass

## Labels proposés
- `genericity`
