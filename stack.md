# Crosscut · Implementation stack

## Common foundation

Build a standalone TypeScript application with a single deployment. The product plan lives in [spec.md](spec.md). These are design choices for a future build. No dependencies, accounts or cloud resources are provisioned by this document.

| Area | Choice | Responsibility |
| --- | --- | --- |
| Starter | [Cloudflare React Router + Hono](https://github.com/cloudflare/templates/tree/main/react-router-hono-fullstack-template) | Use its React, Vite and Worker wiring. Check the template at kickoff. [React + Vite + Hono](https://github.com/cloudflare/templates/tree/main/vite-react-template) is the lighter fallback. |
| Interface | React, React Router, Tailwind CSS, [shadcn/ui](https://ui.shadcn.com/docs/components), Lucide | Add only the controls in use. Verify shadcn setup. Give the main workspace its own typography and interaction design. Pair colour with labels, line styles or symbols. |
| API | Hono on Cloudflare Workers, Zod | Serve the UI and same-origin API together. Validate user changes and provider responses. Keep provider credentials on the server. |
| Storage | Cloudflare D1, optional R2 | Store ownership, revisions, editable documents and preferences in D1. Add object storage only when retaining a file serves a user need. |
| Identity | x-auth via OIDC, with hosted auth as a fallback | Use x-auth once a clean checkout can install the SDK and a new user can complete public signup, login and return to the deployed app. Otherwise choose a working hosted provider such as Supabase Auth. |
| Output | Dedicated print layout, browser print and Save as PDF | Render from the same saved or explicitly selected revision as the editor. Use readable monochrome output, Letter and A4 margins, and intentional page breaks. |
| Delivery | Wrangler, GitHub and a stable public URL | Keep example settings free of secrets. Document local setup, bindings, migrations, callbacks, deployment and known limits. |

The identity provider establishes who signed in. The application maps the verified issuer and subject to its own user, owns the session and checks access on the server. A public reader gets only the published representation. Use a second account during review to check editing boundaries.

Keep calculations in plain TypeScript so the editor, previews and print layout can use the same rules. External services supply suggestions or source material. Preserve a useful manual path when they fail. For open source, document how to configure independent credentials and retain the attribution required by reused components.

## Crosscut implementation

**The assembly owns the measurements.** Keep actual board dimensions, reference objects, hardware, relationships, material and revision in a portable document. Use a consistent internal length representation that round-trips common inch fractions. Format quantities only for the display or printed sheet. Do not use pixels or rounded dimension labels as input to the cut list.

| Area | Proposed approach |
| --- | --- |
| Geometry | [Three.js](https://threejs.org/docs/) boxes for boards and simplified outlines for mounting hardware. Use explicit transforms and a consistent origin. Keep reference items out of material totals. |
| Placement | Resolve a small set of alignment and offset relationships in dependency order. Reject cycles and invalid measurements before committing a change. |
| Editing | React measurement fields and a selectable parts table. Parse common fractions, explicit units and structured rows. Preview proposed text changes before applying. |
| Drawing set | Project edges and dimension annotations into fixed views. Assemble SVG drawings and HTML parts tables in print CSS using the same project revision. |
| Later stock planning | Allocate lengths to compatible boards, respecting grain, trim and kerf. Preserve a record of every allocation and report unplaced parts. |

Use one Three.js scene with orthographic cameras at fixed orientations. A single renderer can draw into separate rectangles in one canvas. Draw only visible panes and update them on the same frame. A pointer event belongs to the pane under the cursor. Use that pane's bounds and camera for picking, then update the shared object once. Store view layout separately from physical geometry.

Use white faces, dark silhouette edges and a few fine construction lines. Hide triangulation. Keep line weights stable while moving. Select by object ID across views. Use the same projection definitions for printable linework with vector labels and dimensions. Avoid screenshots of the editing controls.

Use orthographic elevations for measured edits. Anchor dimensions to part endpoints and offset labels from the wood. A sheet can have a different display scale without affecting its measurements. If free-form instructions are added, let a provider propose a validated edit to a known part ID. The deterministic placement rules still resolve the assembly.

## Parallel ownership

| Owner | Deliverable |
| --- | --- |
| Lead | Coordinate system, example assembly, shared document, integration, tickets and deployment. |
| A · Persistence | Sign-in, private ownership, save/load and design copies. |
| B · Geometry | Units and fractions, part relationships, placement, derived dimensions and grouped parts. |
| C · Drafting | Pencil rendering, linked cameras, pane layouts, picking, drag interaction and dimension callouts. |
| D · Input and paper | Parts editor, paste review, concept sheet, elevation and printable parts list. |
| Reviewer · Final quarter | Check measurements across units, hidden axes, invalid relationships, reference exclusions and printed dimensions. |

Agree on the same part IDs and projection conventions before dividing work. B supplies measured values, C supplies the views and D composes the sheets. Keep the first drawing printable even if automatic text interpretation is deferred.

## GitHub workflow

The lead owns shared types, dependencies, integration and deployment. At kickoff, agree on one small example document, identify shared files and assign one owner per area. Use a GitHub issue for each independent outcome.

1. A worker claims the issue, creates a feature branch in its own Git worktree and makes incremental commits. Record decisions, blockers and changes that affect another worker in the issue.
2. Open a linked pull request. Leave a short issue handoff covering what works, where to try it, any changed assumptions, known gaps and the branch or PR. Keep merges and ticket closure with the lead.
3. The lead reads the handoff, checks the integrated build, resolves shared changes, merges while retaining the commit history and closes the issue after confirming the outcome.
4. Bring in the reviewer once the app works end to end. The reviewer tries the deployed experience, records reproducible defects and checks fixes. Skip elaborate CI/CD and dedicated test infrastructure during the initial sprint.

## First sprint

1. Scaffold the project, make the first commit, agree on interfaces, open issues and assign tasks.
2. Build in parallel, deploy early and integrate increments. Keep the primary workflow usable without optional providers.
3. Connect sign-in, editing, persistence and output on the deployed app. Cut secondary controls before cutting the end-to-end workflow.
4. Review the live product, including a fresh account, permissions, reload, edge cases, usability and print preview. Fix the highest-impact defects.
5. Document deployment and local setup, record known gaps and push the final changes.
