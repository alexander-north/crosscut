# Crosscut

Design an assembly of measured rectangular parts, inspect it in linked orthographic views and print two schematic sheets for the bench. See [product spec](spec.md), [stack and workflow](stack.md) and [license](LICENSE).

[Open Crosscut](https://crosscut.northstarsoftware.com) · [Guest workspace](https://crosscut.misty-wave-36e4.workers.dev)

## First review

1. Change **Rear shelf → Depth** from 4 to `4 1/2`. The shelf should grow toward the rear while its inside edge stays flush. Select **Side** and expand it. Restore the original views, switch to mm and check for 114.3 mm.
2. Change the backboard length. Review the centering changes, then cancel or apply. Use **Edit attachments** to align a part along each axis. Drag in an elevation, top or underside view. Escape cancels a drag. The three-quarter view is for selection.
3. Use the project menu beside the logo for a blank project, the example, naming, copies and reopening. Guest saves are specific to one browser and origin. Sign in on the primary site to save a private server revision. Save explicitly before closing the tab or signing out.
4. Select **Print**. Check the fixed four-view concept and the measured parts list. Try Letter and A4 landscape. Written measurements govern. Hardware bounds are schematic. The reference desktop is excluded from the parts table.
5. Try the clipboard beside **Parts**. Paste tab- or comma-separated rows in the order name, length, width, actual thickness, material, quantity. For example, `Rail, 36 in, 3 1/2 in, 3/4 in, Oak, 2`. Material and quantity are optional. The terminal icon accepts a limited instruction such as “move the shelf up two inches” and asks which shelf to move.

The example is a regular editable document. Its 63 × 10 × 1 inch panel has a full-length 4-inch rear shelf and a centered 62 × 7 inch inside shelf. Both are one inch thick, with their top faces 6⅔ inches below the panel top. Pine, the existing desk and three simplified clamps are illustrative. The shelf drop is an editable fixed offset. The model uses inches and explicit axis mappings. X increases right, Y up and Z toward the front. A part's position is its minimum corner.

## Local setup

Use Node 22.13 or a newer supported release. Run `npm ci`, `npm test` and `npm run build`. For the local guest flow, run `npx wrangler d1 migrations apply crosscut --local`, then `npm run preview`. For hot reloading, keep that Worker on port 8787 and run `npm run dev` in a second terminal. Vite proxies API and login paths to the local Worker.

The React and Vite client uses Three.js math for shared SVG projections. Hono handles the Worker API, Zod validates designs, and oauth4webapi implements OIDC with the registered issuer. The private issuer SDK is not a build dependency. D1 binds as DB. Guest editing, text moves and printing need no model service.

## Deployment

The operator helper reads a separate dotenv file from CROSSCUT_PACK or the sibling private service directory. Keep the pack outside the repository. It expects PROJECT and WORKER_NAME set to crosscut, plus CLOUDFLARE_ACCOUNT_ID, CLOUDFLARE_API_TOKEN, D1_DATABASE_ID, APP_ORIGIN, ISSUER, CLIENT_ID, CLIENT_SECRET and SESSION_SECRET. Use a separate confidential client and random session secret per deployment. Register the exact HTTPS origin with callback path `/auth/callback`. Only the registered host enables sign-in. Set the authorized route and database name in wrangler.jsonc before an independent deployment. The helper generates an ignored configuration containing identifiers and public settings. Only the deployment process receives the Cloudflare credentials.

Build first. On the intended dedicated database run `node scripts/service.mjs migrate`. Run `node scripts/service.mjs deploy` to publish the Worker. For first setup or rotation run `node scripts/service.mjs secrets` to provision both runtime secrets via standard input. Verify the Worker and DB binding, session endpoint, fresh sign-in, save, reopen, logout and second-account isolation. Never commit credentials or deployment configuration generated from a service pack.

## Review build

Application source at d883de3. Worker version 8c331455-ec7d-43c3-9868-7cbf994f04d7. For rollback, select the preceding compatible deployment in the Worker version history and verify both hostnames. Leave D1 revisions intact. Check migration compatibility before rollback.

During the December 13 review, the automated suite passed 20 tests including simulated identities and owner checks. Live guest editing, copies, reopening and two-sheet Chromium PDF output passed. The primary host reached North Star Accounts when tested using the public DNS answer. Real account login, return and cross-account access still require live QA. No physical print was checked.

Dense or intersecting assemblies may have approximate occlusion or omit some ID leaders. This version does not calculate stock allocation, cut order, collision clearance or structural suitability. The input grammar supports direct moves only. Browser storage can be cleared and stays separate across hosts.
