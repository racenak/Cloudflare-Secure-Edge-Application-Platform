# ZAP baseline

`rules.tsv` is the ZAP baseline rules file used by
`.github/workflows/deploy-staging.yml` after the staging Worker deploy. It
starts empty (comments only) so alerts are reviewed before any are ignored;
warnings are non-blocking via `-I`, while FAIL-level alerts still fail the
workflow through `fail_action: true`. Reports are uploaded as the
`zap-staging-baseline` workflow artifact and no GitHub issue is opened.

Run locally against staging only:

```bash
docker run --rm -v "$PWD/security/zap:/zap/wrk:rw" \
  ghcr.io/zaproxy/zaproxy:stable \
  zap-baseline.py -t https://YOUR_STAGING_URL \
  -c rules.tsv -I -J report_json.json -r report_html.html -w report_md.md
```

Rules use tab-separated `plugin-id<TAB>LEVEL<TAB>description` where LEVEL is
`IGNORE`, `INFO`, `WARN`, or `FAIL`. Only add rules after reviewing the alert
against the JSON API and recording the reason. Do not run active scans against
production or third-party systems.
