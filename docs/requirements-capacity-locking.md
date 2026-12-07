# Home Requirements: capacity-driven selection locking

The Home Requirements page asks the server what the customer may still add (`POST /api/v1/projects/{id}/feasibility/capacity`, read-only, nothing saved) every time floors, rooms or optional spaces change.

- **Locking.** A "+" is disabled when adding one more room would make the whole selection infeasible on the confirmed land, with a short reason (no space left, maximum reached, needs 2+ floors, no verified size rule yet). Typed counts are held to the same limit.
- **Floor dependencies.** A staircase is added automatically for multi-floor homes; a balcony needs an upper floor. "Fewer floors" is locked while one of them exists.
- **Planning Summary.** Shows estimated area needed (largest floor), buildable area per floor, remaining capacity and, for several floors, the totals. When a selection does not fit, complete alternatives found by the same engine are offered ("Use this" only edits the form).
- **Drafts vs generation.** Infeasible selections can always be saved as drafts. Layout generation is refused (`REQUIREMENTS_INFEASIBLE`, `REQUIREMENTS_DEPENDENCY_UNMET`) by the backend as well as the button.
- **No invented rules.** Room types with no size in the generation policy are reported as unsupported and never given a dimension. Constraints are the synthetic development set, labelled as such; the real UDA rules remain pending human approval.
- **Provenance.** The land revision stores `measurementBasis` (`VERIFIED_DISTANCES`, `ESTIMATED_FROM_REPORTED_AREA`, `ESTIMATED_FROM_STATED_SCALE`). An estimated scale is labelled a preliminary planning estimate on the land page and in the fit panel.
