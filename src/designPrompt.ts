export const exampleJSON = `{
  "version": 1,
  "title": "Wall shelf",
  "unit": "in",
  "parts": [
    {
      "id": "shelf", "name": "Shelf", "material": "Oak",
      "length": 28, "width": "4 1/2", "thickness": "3/4",
      "orientation": "xzy",
      "anchors": {
        "x": {"target": "back", "from": 0.5, "to": 0.5},
        "y": {"target": "back", "offset": 3},
        "z": {"target": "back", "to": 1}
      }
    },
    {
      "id": "back", "name": "Back panel", "material": "Oak",
      "length": 30, "width": 6, "thickness": "3/4"
    },
    {
      "id": "left", "kind": "hardware", "hardware": "l-bracket",
      "x": 3, "anchors": {
        "y": {"target": "shelf", "from": 1},
        "z": {"target": "shelf"}
      }
    },
    {
      "id": "right", "kind": "hardware", "hardware": "l-bracket",
      "x": 26, "anchors": {
        "y": {"target": "shelf", "from": 1},
        "z": {"target": "shelf"}
      }
    },
    {
      "id": "wall", "name": "Wall", "kind": "reference",
      "length": 34, "width": 12, "thickness": 1,
      "x": -2, "y": -3, "z": -1
    }
  ]
}`

export const designPrompt = `Create one Crosscut v1 design from the project description below. Ask for any essential missing measurements first. Return only a JSON object, without code fences, comments or explanations.

Use version 1, unit "in" or "mm", a title and a parts array with 1–500 entries. Use a unique string id of 1–32 letters, digits, underscores or hyphens per part, starting with a letter or digit. Use separate entries for repeated parts. Optional name and material are strings. Use only these fields and the following measurements and placement fields.
- For kind "board" (default) and "reference" give actual length, width, thickness. Use "reference" for existing surroundings.
- For kind "hardware" choose hardware "screw", "nail", "c-clamp", "l-bracket", "c-bracket" or "strap". Omit dimensions to use the preset.
- Give lengths as numbers in the project unit or strings like "1 1/2 in" or "80 mm". Use 1/16 inch or 1 mm increments.
- X increases right, Y up, Z toward the viewer. The orientation string maps length, width, thickness in order to a permutation of xyz. Default boards use "xyz". A flat left-to-right shelf uses "xzy". A vertical leg uses "yxz".
- Optional rotation is an ordered list of 45-degree turns around world axes, using "x", "y", "z", "-x", "-y" or "-z". For example ["z","z"] turns 90 degrees. Positive turns follow the right-hand rule. Use at most 256 turns. Positions and anchors use the rotated bounding box.
- For each axis supply either an absolute x, y or z minimum coordinate (default 0) or an entry in anchors. Each anchor requires the target ID. Align this part’s from edge to the target’s to edge, then add offset along that axis. Edge values are 0 minimum, 0.5 center or 1 maximum. Omitted from, to and offset default to 0. Forward references are allowed. Avoid cycles.

Example
${exampleJSON}

My project (include the plan link, cut list and assembly diagram or measurements)\n`
