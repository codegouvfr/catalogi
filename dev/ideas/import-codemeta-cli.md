# Entrypoint CLI d'import de fichiers CodeMeta (JSON)

## User story
En tant qu'**administrateur**, je veux lancer une commande avec **un ou plusieurs chemins** (fichiers `.json` et/ou dossiers), afin que **tous les fichiers `.json` CodeMeta** soient importés ou mis à jour dans le catalogue, **sans bloquer sur les erreurs**, avec un **rapport de fin** listant les échecs.

## Contexte
- Issue de référence : codegouvfr/catalogi#644
- Fichiers au format **CodeMeta** (schema.org `SoftwareSourceCode`) ; champs polymorphes (`string | string[] | undefined`).
- Mécanisme identique aux autres imports : lookup par **`identifier` (prioritaire), puis `name`** → update si existant, import sinon.
- Données dans la source **UserInput** — pas de nouvelle source.
- Modèle : `api/src/entrypoints/import.ts` + script `job:*` dans `api/package.json`.

## Interface CLI
```
pnpm job:import-codemeta [options] <fichier|dossier...>
  -r, --recursive     parcours récursif des dossiers (défaut : premier niveau)
      --dry-run       simule sans écrire en base
      --report <file> écrit le rapport dans un fichier JSON (désactivé par défaut)
```

## Comportement
- Arguments positionnels multiples : fichiers et dossiers mélangés.
- Dossiers : `.json` au premier niveau, récursif avec `-r`.
- Fichiers non-`.json` ignorés silencieusement.
- **Non bloquant** : try/catch par fichier, un échec n'empêche pas la suite.
- **Rapport de fin** : liste des échecs (fichier + raison), puis bilan (importés / mis à jour / en échec). Console toujours, fichier JSON en option via `--report`.
- **Exit code 0** tant que le processus ne crash pas.

## Mapping CodeMeta → modèle interne (champs polymorphes normalisés)
`name` → nom, `description` → description, `license` → licence, `codeRepository` → URL du dépôt, etc.

## Critères d'acceptation
- [ ] Import/update de tous les `.json` passés en positionnel, lookup `identifier` puis `name`
- [ ] `-r` récursif, `--dry-run` sans écriture, `--report <file>` optionnel
- [ ] Fichier invalide listé en échec sans stopper les autres
- [ ] Rapport de fin : liste des échecs + bilan, exit 0 en cas d'échecs partiels
