# Crosscut

Design an assembly of measured rectangular parts, inspect it in linked orthographic views and print drawings, cut lists and assembly steps for the bench. See [product spec](spec.md), [implementation stack](stack.md) and [license](LICENSE).

[Open Crosscut](https://crosscut.northstarsoftware.com) · [Guest workspace](https://crosscut.misty-wave-36e4.workers.dev)

**Project status** Crosscut is open source under the MIT license. Outside contributions are currently paused. The hosted version may lag behind this branch, including stock planning and the additional print sheets.

## Try it out

1. From Projects, click the example to make your own copy. Change **Rear shelf → Depth** from 4 to `4 1/2`. The shelf should grow toward the rear while its inside edge stays flush. Select **Side** and expand it. Restore the original views, switch to mm and check for 114.3 mm. The 4½-inch board retains its precise size.
2. Change the backboard length. Linked parts follow immediately. Undo reverses the whole edit. Use **Edit attachments** to align a part along each axis. Drag in an elevation, top or underside view. The magnet constrains dragging to contact with a visible part envelope. Hide or show individual items using the eye icons. Hidden parts leave faint dotted outlines and still print. Drag directly in the three-quarter view to move in the front plane. Drag a coloured X, Y or Z handle at the bottom of the sidebar to move along that axis. Turn the magnet off for free positioning, including when all remaining parts follow the selection. Escape cancels a drag.
3. Click the pencil beside the project title to rename it in place. Enter or click away to apply the name. Escape cancels. Use **Home** to return to Projects. The card menu offers Rename, Duplicate, Export as JSON and Delete, plus Revisions when signed in. Paste an exported file’s contents into New project to restore its geometry. Guest saves are specific to one browser and origin. Sign in on the primary site to save a private server revision. **Save** or **Ctrl+S** writes a new revision. Unsaved edits have a local recovery journal. When signed in, it stays in this browser after the tab closes, until you sign out. Signing out deletes it, after a warning if drafts remain. Leaving the editor, including with the browser’s Back and Forward buttons, prompts you to save, discard or cancel. Projects lists any recovered draft. **Discard…** removes only that draft after a confirmation. Use Retry or export the unsaved design if saving fails.
4. Select **Print**. Check the fixed four-view concept and the measured parts list. Try Letter and A4 landscape. Written measurements govern. Hardware bounds are schematic. The reference desktop is excluded from the parts table.
5. Try the clipboard beside **Parts**. Paste tab- or comma-separated rows in the order name, length, width, actual thickness, material, quantity. For example, `Rail, 36 in, 3 1/2 in, 3/4 in, Oak, 2`. Material and quantity are optional. The terminal icon accepts a limited instruction such as “move the shelf up two inches” and asks which shelf to move.

Select a part and use **Rotation** to turn it about its centre in 45° steps. X runs left to right, Y runs vertically and Z runs back to front. The order matters. Reset removes all turns. Attachments and magnetic contact use the outer axis-aligned bounds. An angled face can leave a gap even when the bounds touch. Cut sizes remain unchanged. Intersecting solids render schematically.

Layout changes ease over 460 ms, with shorter feedback for fields and controls. Pointer dragging and wheel steps stay immediate. The app honours the operating system’s reduced-motion preference. Print sheets use the final measurements.

Wheel over any pane to zoom all views in steps. Shift-drag to pan a magnified view and click the percentage to fit. Drag the vertical divider to resize the parts panel. Double-click the divider to reset it.

For fasteners, clamps, brackets and straps, choose **Add part → Hardware** and select a [measured preset](src/hardware/README.md). Preset drawings are schematic and omit bracket holes. Magnetic placement uses rectangular bounds. Exact contact and centered attachments can produce off-grid positions. The ≈ symbol marks a rounded display of a preserved value.

## Measurements

Type fractions, decimals, feet and inches or metric in any project, such as `23/32`, `5' 6"`, `5 ft 6 in`, `18.5 mm` or `1.2 m`. Typed, pasted and imported sizes keep 1/64 inch or 0.1 mm. The editor says so when an entry was finer than that. Dragging, drawing and nudging move in steps of 1/16 inch or 1 mm and leave the sizes you did not change alone. Opening and saving an older project does not alter its measurements. An entry that cannot be read stays in its field with an explanation. Escape restores the previous value.

The example is a regular editable document. Its 63 × 10 × 1 inch panel has a full-length 4-inch rear shelf and a centered 62 × 7 inch inside shelf. Both are one inch thick, with their top faces 6 11/16 inches below the panel top. Pine, the existing desk and three C-clamps are illustrative. A 3/8-inch gap allows for the clamp frames. The shelf drop is an editable fixed offset. The model uses inches and explicit axis mappings. X increases right, Y up and Z toward the front. A part's position is its minimum corner.

## Plan stock and assemble a project

Open **New project → Open JSON** and choose [the 64-inch backboard trial](public/stock-backboard.example.json). This separate example preserves the original spec dimensions alongside the 63-inch desk project. Its shelf fits an offcut exactly after ¼ inch of trim at each end. Change shelf thickness from 1½ to 2 inches and watch **Stock** report one shortage. Undo restores the fit. The desktop and rear clearance are references.

- Select a board and open **Stock** at the bottom left of the drawing. **Add stock** starts with the selected board’s material and cross section. Enter actual sizes, the grain direction, kerf per cut and trim per end. Trim includes the material lost when squaring an end.
- **Use plan** applies the inventory to the working design. **Save** or **Ctrl+S** persists it. **Remove plan** clears the inventory without removing design parts. Undo restores either operation. Publishing a project includes its stock list. Remove the plan and save before sharing if you want to omit it.
- The planner places part lengths along the stock grain. Material, thickness and cross-grain width must match. It keeps previous assignments when possible, then tries remaining parts longest first in the shortest available space. If parts are still short, it retries from scratch and then searches for a tighter combination within a fixed amount of work. The same inventory always gives the same plan. A final exact fit needs no separation cut. Other parts need room for the full kerf. There is no guarantee of minimum waste.
- When boards are short, **Add boards to buy** proposes stock at an assumed length of 96 inches or 2400 mm. Edit the length to match your supplier. Width and thickness match the parts, so check that they are sold in those sizes. Boards you own are used first. Sheet 03 lists what to buy.
- **Cut list** in the print preview downloads a CSV of every board and hardware item with quantities. Text that a spreadsheet could run as a formula is prefixed with an apostrophe.
- In **Print**, choose **03 · Stock and cuts**, **04 · Assembly**, or **All four sheets**. Cut positions are measured from one original end along the grain. Assembly follows attachment targets first and draws each new part in black. Each position is the left, bottom, rear corner of the rotated bounds. Check real joinery, access and fit before building.

While you type in the inspector, the drawing previews valid values and names any linked parts that move. Enter or blur keeps the edit. Escape cancels. The instruction box previews the result and coordinate changes before **Move part**.

## Drawing boards

Press **P** or choose the pencil to draw boards directly in any flat view. Drag a rectangle, or click two opposite corners. Corners and edges snap to nearby boards while the magnet is on. A new board is one grid step thick until you set its thickness. Drag a green handle on the selected board to change one cut dimension while the opposite face stays put. Escape cancels a drawing and **P** returns to editing. The single-view button gives the drawing the whole workspace.

## Editing a selection

Use Shift-click in the list or the drawing, or turn on **Select multiple** beside Parts and tap. With several parts selected, the sidebar can duplicate, hide or remove them, or set one material or thickness. Each is a single undo step. Thickness skips hardware. The Align menu beside Redo places left, right, top, bottom or centre edges using the selection's X/Y bounds. Arrow keys nudge along X and Y and Page Up / Down move along Z. Each press moves 1/16 inch or 1 mm, or 1 inch or 10 mm with Shift. A quick run of presses undoes as one step. Press **?** for the full list of shortcuts. These commands work independently of the camera and the drag magnet. Group pastes retain attachments within the group.

## Revisions

Signed-in projects keep every save. Choose the clock beside the save status, or **Revisions** in the card menu, to preview an earlier one. **Open as copy** starts a separate project from it. **Restore as new revision** saves it again as the newest revision and keeps the rest. It counts toward the storage limits like any save. A project must be private to show its revisions, and only its owner can see them.

## Public projects

The [primary gallery](https://crosscut.northstarsoftware.com/#public) includes a [cubby bench](https://crosscut.northstarsoftware.com/#public/cubby-bench) based on [Ana White’s 1×12 Cubby Bench](https://www.ana-white.com/woodworking-projects/1x12-cubby-bench). The sample omits corner rounding, fasteners and the optional plywood back.

Private is the default. Use the Home card menu and confirm **Make public** to share a saved design. Guests can see, copy, print and download the shared revision. Hearts and publication require sign-in. A guest can sign in and confirm sharing a separate copy. Published plans stay read-only for everyone. Viewers can switch between inches and mm for themselves and copy a link to the plan. Confirm **Make private** to remove the listing, clear its hearts and resume editing. Copies and downloads remain with their recipients. The published plan includes the title, hidden parts and any stock inventory. The gallery does not list account names or historical revisions.

## New project from JSON

Open **New project** to paste a complete design beneath the project name, drop a JSON file or use **Open JSON**. A single Markdown code fence is accepted. Preview the design, part count and overall width, height and depth before creating it. Leave the JSON field empty for a blank workspace. The typed name takes precedence over the JSON title. **Copy AI prompt** includes format instructions and a worked example for generating a design. **Use example** fills the field with an editable wall shelf and its supports. The importer checks the whole assembly before creating a project. No external model is called.

- [Design JSON guide](DESIGN_JSON.md)
- [Crosscut v1 schema](public/design-v1.schema.json)
- [Complete wall shelf example](public/design-v1.example.json)

Select a part in the list or drawing and press **Ctrl+C**, then **Ctrl+V**. The editor keeps the copied measurements in memory while this project is open. Each paste adds one grid step to the right. Pasted parts have independent positions and new IDs. **Delete** or **Backspace** removes the selection and releases attachments in place. **Ctrl+Z** restores that edit including its links. Standard text editing shortcuts remain available in fields.

## Local setup

Use Node 22.13 or a newer supported release. Run `npm ci`, `npm test` and `npm run build`. After a build, `npm run test:smoke` checks the main guest flows in Chromium at desktop and phone widths. Install the browser with `npx playwright install chromium`, or set `CHROME_PATH` to one you have. `SMOKE_PORT` changes the port from 8791. For the local guest flow, run `npx wrangler d1 migrations apply crosscut --local`, then `npm run preview`. The preview command uses the latest compatibility date supported by the bundled local runtime (2026-09-28). Production keeps the date in `wrangler.jsonc`. For hot reloading, keep that Worker on port 8787 and run `npm run dev` in a second terminal. Vite proxies API and login paths to the local Worker.

The React and Vite client uses Three.js math for shared SVG projections. Hono handles the Worker API, Zod validates designs, and oauth4webapi implements OIDC with the registered issuer. The private issuer SDK is not a build dependency. D1 binds as DB. Guest editing, text moves and printing need no model service.

## Deployment

The operator helper reads a separate dotenv file from CROSSCUT_PACK or the sibling private service directory. Keep the pack outside the repository. It expects PROJECT and WORKER_NAME set to crosscut, plus CLOUDFLARE_ACCOUNT_ID, CLOUDFLARE_API_TOKEN, D1_DATABASE_ID, APP_ORIGIN, ISSUER, CLIENT_ID, CLIENT_SECRET and SESSION_SECRET. Use a separate confidential client and random session secret per deployment. Register the exact HTTPS origin with callback path `/auth/callback`. Only the registered host enables sign-in. Set the authorized route and database name in wrangler.jsonc before an independent deployment. ID tokens must be signed with EdDSA. Add the optional ID_TOKEN_ALG for a provider that uses another asymmetric algorithm, such as RS256 or ES256. Shared-secret and unsigned tokens are refused. On a `workers.dev` preview, the account link leads to the hosted site. Set VITE_ACCOUNT_URL to your own https address when building, or leave it empty to hide the link. The helper generates an ignored configuration containing identifiers and public settings. Only the deployment process receives the Cloudflare credentials.

Build first. On the intended dedicated database run `node scripts/service.mjs migrate`. Run `node scripts/service.mjs deploy` to publish the Worker. For first setup or rotation run `node scripts/service.mjs secrets` to provision both runtime secrets via standard input. Verify the Worker and DB binding, session endpoint, fresh sign-in, save, reopen, logout and second-account isolation. Never commit credentials or deployment configuration generated from a service pack.

## Usage controls

The hosted site's Cloudflare zone blocks an IP for 10 seconds after 30 requests in 10 seconds across `/api/` and `/auth/` on the Crosscut hostname. A Managed Challenge covers only `/auth/login`. These dashboard rules are separate from Worker deployments.

For the next release, apply migration 0003 before deploying the updated Worker. It counts existing revisions without pruning. Each account can retain 100 projects, 2,000 revisions and 25 MiB of JSON across those revisions. A rejected save leaves the previous revision intact. Export designs before deleting projects to reclaim space. Guest browser storage is separate.

The Worker configuration allows 12 requests per minute per IP for each sign-in step, 90 reads and 30 writes per minute per IP, with separate account limits on project routes. These counters are approximate and local to each Cloudflare location. Anonymous sample-only gallery results may be reused for 15 seconds in a warm Worker. Signed-in views and user publications bypass this cache. Neither rate limits nor budget emails guarantee a spending ceiling.

## Known limits

Migration 0002 adds the gallery, hearts and a sample. Existing designs remain private. Keep D1 revisions and publications intact during recovery. Deploy a compatible Worker with publication guards before accepting writes. Earlier writers do not enforce the read-only rule on shared designs.

Magnets align bounding boxes, so angled faces may leave gaps. Real account login, return visits and cross-account access still need testing on the live site. No physical print has been checked.

Dense or intersecting assemblies may have approximate occlusion or omit some ID leaders. Stock planning covers straight crosscuts. Ripping, sheet nesting, joinery, collision clearance and structural suitability remain outside the calculation. The input grammar supports direct moves only. Browser storage can be cleared and stays separate across hosts.
