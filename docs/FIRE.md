# Fires in the Legal Amazon

`/fogo` shows INPE thermal detections over the last 72 hours, a chronological replay, municipality totals and shareable views. Portuguese and English are available. This is separate from the annual PRODES deforestation leaderboard.

## Observations

Source: [INPE Programa Queimadas](https://data.inpe.br/queimadas/portal/pages/secao_downloads/dados-abertos/). Four daily Brazil CSVs are merged with the last six ten-minute batches, clipped to the existing Legal Amazon boundary. Overlap is deduplicated by satellite, UTC acquisition time and coordinates rounded to four decimals. Enriched daily records take precedence over anonymous ten-minute records. Distinct satellites and acquisition times remain distinct detections.

One fire can produce many detections. The points are not burned-area estimates. Clouds, canopy and time between satellite passes affect detection. See the [INPE FAQ](https://data.inpe.br/queimadas/faq/). Counts cover the **Legal Amazon**, not just the Amazon biome used in many news reports. All satellites are used for monitoring; this count must not be compared to historical reference-satellite statistics.

The browser retrieves INPE's public CSV files directly using CORS, without a key or a Prenúncio backend. A module Web Worker parses, clips and deduplicates the observations without blocking map interaction. While viewing the present, the page refreshes every five minutes when visible. Acquisition time and download time are distinct. On failure, a previously loaded in-memory result is labelled as a saved snapshot; a first-load failure shows an unavailable message and is retried. No bundled snapshot is presented as current data. Partial daily coverage is recorded. The ten-minute publication schedule does not guarantee that each location has been observed within ten minutes.

## Archived experiment: prenuncio-fire-week-1

The seven-day forecast was removed from the public interface on 4 December 2026, and its daily schedule was paused. The implementation and evaluation below are retained for reproducibility.

Target: the number of AQUA afternoon (`AQUA_M-T`) satellite detections in the next seven UTC days, in each 0.1° cell whose centre is inside the Legal Amazon. There are 41,131 candidate cells, approximately 11 km across. They include forest, pasture and other land cover. Predictions are **relative rankings, not calibrated probabilities**, and do not simulate fire spread.

Inputs: latitude, longitude, annual season, past 1/7/28/90-day detections, a 28-day window one year earlier, neighbouring 7/28-day activity, and distance to recent activity. All observation dates precede the forecast origin. Inputs are public INPE reference-satellite records. No contemporary weather forecast is used, so abrupt weather changes remain a limitation.

LightGBM Poisson regression uses 31 leaves, 180 rounds, learning rate 0.05, minimum 100 samples per leaf and L2 regularization 5. All positive training cells are kept; 1,800 zero cells per week are sampled and reweighted by their sampling probability. Seed 43. Training labels end by December 2022. A fixed persistence baseline combines neighbourhood activity over 7/28 days and the previous-year window.

The model was selected against persistence on 2023. Parameters were not changed after inspecting the 2024 and 2025 results. Dates are seven days apart, with non-overlapping target windows. The score is the mean weekly fraction of reference-satellite detections in the top 5% of candidate cells.

| Year | Weeks | Model | Persistence |
|---|---:|---:|---:|
| 2023, selection | 52 | 52.5% | 42.8% |
| 2024, test | 52 | 56.2% | 47.0% |
| 2025, test | 51 | 51.7% | 42.9% |

The live weights were then fitted on all weekly targets complete before 4 December 2026. The last such training window ends 29 November 2026. The forecast uses observations through 3 December. The initial experimental map showed the top 1%, 5% and 10% bands. This test measures satellite activity, not the old twelve-month DETER burn-scar target: the scores cannot be compared directly.

Weekly results are in `docs/fire-week-evaluation.json`. Reproduce with `.venv/bin/python -I pipeline/fire_week.py` after downloading the reference-satellite history and 2026 monthly data. `node scripts/update_fires.mjs` refreshes the static observation snapshot. `node test/fire-data.mjs` checks the ingestion contracts.

## Operation

The fire map runs in the browser. The former Cloud Run refresh implementation and hosted `/api/fires` endpoint have been removed from the repository. No cloud job, service account, GPU or storage bucket is required to serve current observations. The archived local training experiment remains available for reproducibility.

## Research context, 3 December 2026

[Agência Brasil](https://agenciabrasil.ebc.com.br/meio-ambiente/noticia/2026-12/queimadas-amazonia-tem-o-pior-mes-de-novembro-em-22-anos) reports the highest Amazon-biome November fire count since 2004. [INPE](https://data.inpe.br/queimadas/portal/pages/secao_downloads/dados-abertos/) also publishes hourly grouped fire events, currently marked provisional. The first release uses directly attributed satellite detections rather than treating those provisional event boundaries as confirmed perimeters.

Built by the OpenAI Codex assistant, including data ingestion, model implementation, evaluation, UI, infrastructure and tests. No external model-improvement or operational-impact claim was measured. Initial training and evaluation ran locally; the current observation map requires no hosted inference. No GPU was started. Cloud usage costs should be read from billing after execution; no unmeasured dollar estimate is reported as actual cost.
