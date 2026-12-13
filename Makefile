.PHONY: install dev test e2e typecheck scan

install:
	pnpm --dir apps/api install

dev:
	pnpm --dir apps/api run dev

test:
	pnpm --dir apps/api run test

e2e:
	pnpm --dir apps/api run test:e2e

typecheck:
	pnpm --dir apps/api run typecheck

scan:
	gitleaks git --config security/gitleaks/gitleaks.toml --redact
	gitleaks dir --config security/gitleaks/gitleaks.toml --redact
	semgrep scan --error --config security/semgrep/rules.yml --config p/default .
	trivy fs --config security/trivy/trivy.yaml .
	checkov -d infrastructure/terraform --config-file security/checkov/checkov.yaml
