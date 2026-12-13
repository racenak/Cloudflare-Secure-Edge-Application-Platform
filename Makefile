.PHONY: install dev test typecheck scan

install:
	pnpm --dir apps/api install

dev:
	pnpm --dir apps/api run dev

test:
	pnpm --dir apps/api run test

typecheck:
	pnpm --dir apps/api run typecheck

scan:
	gitleaks detect --source . --no-git --redact
	semgrep scan --config p/default .
	trivy fs --scanners vuln,misconfig,secret .
	checkov -d infrastructure/terraform
