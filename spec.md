# Crosscut

**Design a woodworking project from measured parts and take a set of drawings to the bench.**

Crosscut is for someone who can describe the piece they want to make and wants to check dimensions, fit and material needs before committing lumber. [Implementation stack and team plan](stack.md)

## First project · A desk backboard

Begin with a 64-inch-wide panel, a 12-inch drop, a shallow shelf and three mounting clamps. Show the 2½-inch desktop and rear clearance as references. Compare a 1½-inch shelf with a 2-inch one. Check where the shelf sits, what clearance it leaves and which parts change. Keep the existing desk off the shopping list.

A user should be able to follow this example, replace the dimensions and print a useful set of drawings. Offer a blank design alongside the example.

## V1 · From dimensions to paper

1. Sign in and create, name, save or reopen a project. Choose inches with fractions or metric dimensions. Preserve the measured values when the display unit changes.
2. Enter a board, paste a short parts list or duplicate an existing part. Give each part a stable ID, name, material, actual thickness, width, length, orientation and position. Distinguish stock to buy, existing hardware and reference objects.
3. Place boards numerically or by dragging along visible axes. Provide flush, centered and offset placement. Show what a change will affect before applying a dependent edit. Reject circular relationships and keep the last valid layout available.
4. Select a piece in any view. Highlight it everywhere, including its row in the parts list. Editing the shelf depth should change only the affected dimensions and any explicitly attached parts.
5. Print the concept sheet and measured parts list together or individually. Reopen the project and make a variant without losing the first design.

### A fixed-view drafting table

Use a 3D assembly with fixed orthographic projections. Draw in fine black pencil lines on white with restrained dimension marks, clear silhouettes and legible labels. The front view establishes left and right. Name each view and indicate its orientation.

| Layout | Use |
| --- | --- |
| Four panes | Default to three-quarter, top, underside and side so a hidden shelf or bracket is easy to inspect. Front and back are also selectable. |
| Two panes | Split horizontally or vertically. Pair a measured elevation with the three-quarter view, or compare the top and underside. |
| One pane | Expand any view with a dedicated control. Restore the prior layout, selection and angles in one action. |

Every pane reads the same assembly and updates as a board moves. Keep the hidden axis fixed during a drag. Let the user edit it numerically or switch angles. The three-quarter view gives context. No free camera rotation is needed. Preserve all four standard views on the concept sheet regardless of the current pane layout.

### Text input

A constrained instruction such as “move the shelf up two inches” should target the existing shelf and preserve its depth, material and thickness. Preview the proposed change in numbers and in the drawing. If several shelves match, ask which one. If the instruction fails, leave the assembly intact. Start with direct editing and structured paste. Free-form interpretation can follow.

## Printable drawing set

| Sheet | Scope | Contents |
| --- | --- | --- |
| **01 · Concept** | V1 | Three-quarter, top, underside and side views, overall dimensions, part IDs and reference outlines. |
| **02 · Parts** | V1 | Labeled elevation and one row per group of identical parts. Include IDs, material, actual thickness, width, length and quantity. List hardware separately. |
| **03 · Stock and cuts** | Next | Available boards and offcuts, ordered cut positions, material lost to cuts, remaining stock and shortages. |
| **04 · Assembly** | Next | An ordered sequence with part IDs, hardware, orientation, position measurements and a small view of the result after each step. |

Every sheet carries the title, revision, units and sheet number. Use consistent IDs across sheets and a line style for reference objects that survives monochrome printing. Mark drawings as schematic unless calibrated. Written dimensions govern the build. An exploded view can supplement the parts sheet later.

## Next release · Plan around the lumber on hand

Enter the actual usable dimensions, material and grain direction of boards and offcuts, plus the width lost to each cut. Start with straight cuts along compatible stock. Keep thickness and width constraints explicit. Reserve any trim allowance. Report leftover lengths and any parts that do not fit, with a reason.

The valuable interaction is changing one dimension and immediately seeing which pieces still fit. Preserve a workable allocation where possible. Avoid claims of minimum waste. Sheet nesting, advanced joinery, arbitrary shapes and reconstruction from a calibrated photo are later ideas. Room planning is outside the product.

## Delivery and acceptance

**First sprint.** Start with the backboard example. Save a measured assembly, edit rectangular parts in linked views and print the concept and parts sheets. Prioritize those outputs over natural-language parsing, stock allocation or custom hardware geometry.

**Check the result.** Change the shelf depth by ½ inch. Confirm the relevant views, dimension callouts and parts row update together. Change units and reopen the project. The physical size and part IDs should remain the same. Print both sheets and confirm the desktop appears as a reference only. With stock planning enabled, a short board must produce a visible shortage.
