# Slopscan Python Audit — GitHub Action

Audit a public Python repository for the code smells that make reviews slow:
swallowed exceptions (`except: pass`), duplicated function bodies, unreferenced
private names, mutable default arguments and docstring bloat.

Runs on the free public scanner at [neeyau.app](https://neeyau.app/scan.html).
No signup, no token, no install.

## Usage

```yaml
name: code quality
on: [pull_request]

jobs:
  slopscan:
    runs-on: ubuntu-latest
    steps:
      - uses: brtnsnfinfr33dm-lab/slopscan-action@v1
        with:
          max_findings: 25   # fail the job above this; 0 = never fail
```

`repo` defaults to the repository the workflow runs in. Pass `owner/name` to
scan something else.

## Inputs

| input | default | meaning |
|---|---|---|
| `repo` | the current repository | `owner/name` or a full URL |
| `max_findings` | `0` | fail the job above this many findings; `0` never fails |
| `strict` | `false` | fail the job if the scanner is unreachable |
| `api` | `https://neeyau.app` | scanner endpoint, for self-hosting |

If the scanner is unreachable the action emits a warning and **passes** — a free
external service should never be able to break your build. Set `strict: true` if
you would rather it fail loudly.

## Outputs

| output | meaning |
|---|---|
| `total_findings` | total number of findings |
| `report_url` | permalink to the full HTML report |

The run summary gets a table of findings per category, and the report link is
attached so reviewers can click straight through.

## What it looks for

| check | why it matters |
|---|---|
| `bare_except` | `except: pass` hides real failures |
| `duplicate_body` | copy-pasted functions drift apart and double the review surface |
| `unreferenced_private` | dead `_helpers` nobody calls |
| `mutable_default` | the classic `def f(x=[])` bug |
| `docstring_bloat` | docstrings longer than the code they describe |

## Scope

This is a narrow, deterministic scan — five patterns, no type inference, no
dataflow. It is not a code review and it does not replace one. It is the
five-minute pass that tells you whether a deeper look is worth paying for.

If you want the deeper look, [scoped audits are here](https://neeyau.app/hire.html).

## License

MIT
