# Healthcheck & métriques pour l'orchestrateur (API)

## User story
En tant qu'**administrateur système / SRE**, je veux que l'API expose un endpoint de santé et un endpoint de métriques Prometheus, afin que **Kubernetes/OKD et la supervision** puissent vérifier la disponibilité de l'API et surveiller son trafic HTTP.

## Contexte
- Issue de référence : codegouvfr/catalogi#310
- `/public/healthcheck` existe déjà (`api/src/rpc/start.ts:138`, renvoie 200) et est déjà sondé par les **livenessProbe** et **readinessProbe** du déploiement API (`helm-charts/catalogi/templates/api-deployment.yaml`), ainsi que par les healthchecks Docker des `docker-compose.*.yml`.
- Les jobs CLI (`job:import`, `job:update`, …) sont des processus one-shot : hors scope, pas de métriques HTTP (supervisés via le statut du CronJob).
- Métriques : **HTTP uniquement** (durée, code de réponse, route), pas de métriques métier.

## Solution proposée
- Ajouter un endpoint **`/metrics`** sur le serveur API, au format **Prometheus**, via `@opentelemetry/exporter-prometheus` (ou `prom-client`), exposant les métriques HTTP par défaut de l'API.
- Le `/public/healthcheck` existant suffit pour les sondes K8s/OKD — aucun changement de chemin nécessaire.
- Optionnel : `depends_on: condition: service_healthy` dans les `docker-compose.*.yml` pour l'orchestration locale.

## Critères d'acceptation
- [ ] `GET /metrics` répond au format Prometheus avec les métriques HTTP de l'API
- [ ] `/public/healthcheck` continue de répondre 200 (sondes K8s/OKD inchangées)
- [ ] Les jobs CLI ne sont pas concernés
- [ ] La dépendance `@opentelemetry/exporter-prometheus` (ou équivalent) est ajoutée à `api/package.json`
