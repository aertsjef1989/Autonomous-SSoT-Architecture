# Security & Coordinated Vulnerability Disclosure (CVD) Policy

**Posture:** `NIS2-Aligned (Art. 21 Baseline) / Enterprise Readiness`

This repository maintains a Coordinated Vulnerability Disclosure (CVD) process aligned with **NIS2 Art. 21(2)(e)** vulnerability handling principles across its documentation workspace, CI/CD pipelines, and companion Next.js / PostgreSQL reference implementation.

## Supported Scope

* Static documentation book, build scripts, and offline Signal compilers (repo root, `scripts/`, `DESIGN_SYSTEM_Signal/`, `DEMO/`)
* CI/CD workflows and repository governance configuration (`.github/`)
* Companion Next.js 14 / Supabase reference application (`balaerion-app/`, `supabase/schema.sql`, `engine/`)

## Reporting a Vulnerability

Please **do not** open a public GitHub issue for suspected security vulnerabilities, secret exposures, RLS bypasses, or cryptographic defects.

1. **Preferred Channel (GitHub Private Vulnerability Reporting):** Submit a private advisory directly at `https://github.com/aertsjef1989/Autonomous-SSoT-Architecture/security/advisories/new`.
2. **Direct Maintainer Email:** Send details to `aertsjef1989@gmail.com` with subject prefix `[SECURITY CVD]`.

Include:

* Affected file path(s), workflow, or route endpoint
* Step-by-step minimal reproduction using synthetic `*.example` inputs
* Expected security invariant vs. observed behavior and potential impact

## Response Targets & Good-Faith Testing

* **Acknowledgement:** Best-effort within `72 hours`
* **Initial Triage:** Best-effort within `7 days`
* **Coordinated Fix & Advisory:** Best-effort `30 to 90 days` depending on severity and upstream dependencies

Researchers testing any live instance derived from this codebase must use synthetic placeholders only, never exfiltrate non-public records, and never run volumetric denial-of-service or free-tier API quota-exhaustion scans against upstream LLM, OSINT, or sports data providers.
