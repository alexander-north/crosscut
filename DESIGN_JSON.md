# Crosscut design JSON v1

In **Projects → New project**, paste one JSON object below the name. A typed name overrides the optional JSON title. Leave the JSON field empty to start blank. A validation error keeps the text available for correction and creates nothing.

**Copy AI prompt** copies the format, placement rules and a complete example. Paste the prompt into your preferred assistant, add the project description, then paste only the resulting JSON into Crosscut. Crosscut sends no request to an AI service. **Use example** fills the text area directly.

- [Version 1 JSON Schema](public/design-v1.schema.json) defines the accepted fields.
- [Wall shelf example](public/design-v1.example.json) includes forward references, center alignment, brackets and a reference wall.

## Export and reopen

On the Projects page, open a card’s **…** menu and choose **Export as JSON**. To open the download as a new project, paste its contents into **New project**. **Duplicate** creates an independent project directly from the card.

The exported object contains the design title, display unit and measured parts. It omits account details, project ID, revision history and view settings. The marker `"measurements": "exact-inches"` means numeric dimensions, positions and offsets are stored in inches at full precision, even if `unit` is `mm`. Keep this marker on exports. The file includes either a position or an anchor on each axis. Empty projects can also be exported and restored.

For a new hand-written design, omit the marker to use the project unit and normal editor rounding.

## Minimal example

```json
{
  "version": 1,
  "unit": "in",
  "title": "Shelf",
  "parts": [
    {"id": "back", "length": 30, "width": 6, "thickness": "3/4"},
    {
      "id": "shelf",
      "length": 28, "width": "4 1/2", "thickness": "3/4",
      "orientation": "xzy", "y": 3,
      "anchors": {
        "x": {"target": "back", "from": 0.5, "to": 0.5},
        "z": {"target": "back", "to": 1}
      }
    }
  ]
}
```

## Measurements and placement

Use `in` or `mm` for the project unit. Numbers and fractions such as `"3 1/2"` use that unit. Explicit suffixes such as `"3/4 in"`, `"5 ft 6 in"`, `"20 mm"`, `"2 cm"` and `"1.2 m"` override it. Inputs keep the nearest 1/64 inch or 0.1 mm, the same as typing in the editor. Board dimensions must remain positive after rounding. Use 1 to 500 parts, each with a unique case-sensitive string ID of 1–32 ASCII letters, digits, hyphens or underscores, starting with a letter or digit.

Each board or reference takes actual `length`, `width` and `thickness`. Its `orientation` maps these three dimensions to the world axes in that order. The default is `xyz`. Use `xzy` for a flat shelf spanning left to right. X increases right, Y up and Z toward the front.

Optional `rotation` is an ordered list of up to 256 turns after orientation. Each turn is 45 degrees around a world axis using the right-hand rule. Choose `"x"`, `"y"` or `"z"`, or prefix a minus sign to reverse the turn. For example, `["z", "z", "-x"]` turns 90 degrees around Z, then −45 degrees around X. Positions and anchors use the bounding box after rotation.

Each axis can have a minimum-corner coordinate such as `"x": -2`, or an anchor. Omitted coordinates default to zero. Anchors align the moving part’s `from` edge with the target’s `to` edge and then add the signed `offset`. Edge values are 0 for minimum, 0.5 for center and 1 for maximum. All three optional values default to zero. Targets may appear later in the array. Every target must exist and the complete dependency graph must be acyclic.

The default `kind` is `board`. Use `reference` to keep existing objects off the shopping list. For `hardware`, specify `hardware` as `screw`, `nail`, `c-clamp`, `l-bracket`, `c-bracket` or `strap`. Omitted dimensions use the [hardware preset](src/hardware/README.md). Use width for screw and nail head diameter. Use thickness for straps. All parts accept optional `name` and `material`.

The importer checks the schema, measurement ranges, hardware geometry, ID uniqueness, target references and placement before saving. Check dimensions and fit in the editor before building.

## Optional stock inventory

The [backboard trial](public/stock-backboard.example.json) shows a complete design with a top-level `stock` object. Omit it for a design without inventory. Use `kerf` for the width lost per cut and `trim` for the amount reserved at **each** end. Both must be nonnegative. Each entry in `boards` represents one physical piece.

```json
{
  "kerf": "1/8 in",
  "trim": "1/4 in",
  "boards": [
    {
      "id": "S1",
      "source": "offcut",
      "material": "Pine",
      "grain": "length",
      "length": "64 1/2 in",
      "width": "4 in",
      "thickness": "1 1/2 in"
    }
  ]
}
```

Use up to 500 pieces. Stock IDs are unique within the inventory and use 1–16 letters, digits, underscores or hyphens. The source is `board`, `offcut` or `buy`. Use `buy` for a piece you still need. The planner fills owned pieces first. Grain runs along `length` or `width`. Allow usable length after trim. The other dimension must match the part width. Normal JSON uses the project unit or explicit suffixes. Portable exports tagged `exact-inches` preserve all stock measurements in inches and may include a preferred `order` of part IDs on each piece. Crosscut checks fit again before displaying any cut.
