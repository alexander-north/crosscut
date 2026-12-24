import { blank, stockSchema } from './stockSchema'
import { z } from 'zod'
import { axes, resolve } from './design'
import { hardwarePreset, normalizeHardware } from './hardware/presets'
import { hardwareTypes, rotationSteps, type Design, type Part, type Unit } from './model'
import { parseEdit } from './units'

const id = z.string().regex(/^[A-Za-z0-9][A-Za-z0-9_-]{0,31}$/,
  'Use 1–32 letters, digits, underscores or hyphens, starting with a letter or digit.').meta({id:'PartId'})
const label = z.string().min(1).max(160).regex(/\S/, 'Enter a nonempty name.').meta({id:'Label'})
const length = z.union([z.number(), z.string().max(64).regex(/\S/)])
  .describe('Number or fraction in the project unit. Strings may include in, ft, mm, cm or m.').meta({id:'Measurement'})
const edge = z.literal([0, 0.5, 1]).describe('Minimum edge (0), center (0.5) or maximum edge (1). Defaults to 0.').meta({id:'Edge'})
const anchor = z.strictObject({
  target: id, from: edge.optional(), to: edge.optional(), offset: length.optional(),
}).describe('Place this part’s from edge on the target’s to edge plus offset. Do not also set this axis directly.').meta({id:'Anchor'})
const common = {
  id, name: label.optional(), material: label.optional(),
  rotation:z.array(z.enum(rotationSteps)).max(256).optional()
    .describe('Ordered 45° turns around world axes. A minus sign reverses the right-hand direction.'),
  orientation: z.enum(['xyz','xzy','yxz','yzx','zxy','zyx']).optional()
    .describe('World axes of length, width, thickness respectively. Defaults to xyz or the hardware preset.'),
  x: length.optional(), y: length.optional(), z: length.optional(),
  anchors: z.strictObject({ x:anchor.optional(), y:anchor.optional(), z:anchor.optional() }).optional(),
}
const shape = z.discriminatedUnion('kind', [
  z.strictObject({
    ...common, kind:z.enum(['board','reference']).optional(),
    length, width:length, thickness:length,
  }),
  z.strictObject({
    ...common, kind:z.literal('hardware'), hardware:z.enum(hardwareTypes),
    length:length.optional(), width:length.optional(), thickness:length.optional(), gauge:length.optional(),
  }),
])
const stockInput = z.strictObject({
  kerf:length, trim:length,
  boards:z.array(blank.omit({order:true}).extend({length,width:length,thickness:length})).max(500),
}).describe('Optional straight-cut inventory. Trim applies to each end. Part length follows grain.')
function stockFromJSON(input:z.infer<typeof stockInput>,unit:Unit){
  const read=(n:string|number)=>parseEdit(String(n),unit)
  return stockSchema.parse({
    kerf:read(input.kerf),trim:read(input.trim),
    boards:input.boards.map(b=>({...b,length:read(b.length),width:read(b.width),thickness:read(b.thickness)}))
  })
}
const schema = z.strictObject({
  version:z.literal(1), unit:z.enum(['in','mm']), title:label.optional(),
  parts:z.array(shape).min(1).max(500), stock:stockInput.optional(),
}).describe('Crosscut design v1. Part IDs must be unique. X right, Y up, Z toward the front. Positions use minimum corners. Forward references allowed. No cycles.')

// The portable form uses model-space inch values regardless of display unit.
// Its explicit dimensions avoid reapplying presets or snapping old geometry.
const coordinate = z.number().min(-1e6).max(1e6)
const dimension = z.number().positive().max(1e6)
const exactAnchor = z.strictObject({target:id, from:edge, to:edge, offset:coordinate}).meta({id:'ExactAnchor'})
const exactPart = z.strictObject({
  id, name:label, material:z.string().max(160), kind:z.enum(['board','reference','hardware']),
  length:dimension, width:dimension, thickness:dimension,
  hardware:z.enum(hardwareTypes).optional(), gauge:dimension.optional(),
  orientation:common.orientation.unwrap(), rotation:common.rotation,
  x:coordinate.optional(), y:coordinate.optional(), z:coordinate.optional(),
  anchors:z.strictObject({x:exactAnchor.optional(), y:exactAnchor.optional(), z:exactAnchor.optional()}).optional(),
})
const exactSchema = schema.extend({
  stock:stockSchema.optional(), measurements:z.literal('exact-inches'), parts:z.array(exactPart).max(500),
}).describe('Crosscut v1 portable export. All dimensions, positions and offsets are exact inch values. The unit field selects the displayed unit.')

export function designJsonSchema() {
  return z.toJSONSchema(z.union([schema,exactSchema]), { io:'input' })
}

function exactPartFromJSON(input:z.infer<typeof exactPart>):Part {
  for (const axis of axes) {
    if (Boolean(input.anchors?.[axis]) === (input[axis]!==undefined))
      throw Error(input.id+' needs exactly one position or anchor for '+axis+'.')
  }
  if (input.kind!=='hardware' && (input.hardware!==undefined || input.gauge!==undefined))
    throw Error(input.id+' has hardware fields on a non-hardware part.')
  if (input.hardware==='strap' && input.gauge!==undefined)
    throw Error(input.id+' uses thickness instead of gauge.')
  if ((input.hardware==='screw' || input.hardware==='nail') && input.width!==input.thickness)
    throw Error(input.id+' needs matching head width and thickness.')
  // Legacy clamps intentionally have no hardware type or gauge. Their original
  // envelopes determine the frame dimensions in the same way as in the editor.
  return normalizeHardware({x:0,y:0,z:0,...input})
}

function partFromJSON(input:z.infer<typeof shape>, unit:Unit):Part {
  function measured(value:number|string,field:string,positive=false) {
    const n=parseEdit(String(value),unit)
    if (!Number.isFinite(n) || Math.abs(n)>1e6 || (positive && n<=0)) {
      throw Error('Check '+input.id+'.'+field+'. Enter a '+(positive?'positive ':'')+'measurement within 1,000,000 inches.')
    }
    return n
  }
  const kind=input.kind ?? 'board'
  let part:Part={
    id:input.id, name:input.name ?? input.id, kind,
    material:input.material ?? (kind==='reference'?'Existing':'Wood'),
    orientation:'xyz', length:0, width:0, thickness:0, x:0, y:0, z:0,
  }
  if(input.kind==='hardware') {
    part=hardwarePreset({...part,kind:'board'},input.hardware)
    part.name=input.name ?? part.name
    part.material=input.material ?? part.material
    if(input.gauge!==undefined) {
      if(input.hardware==='strap') throw Error(input.id+' uses thickness instead of gauge.')
      part.gauge=measured(input.gauge,'gauge',true)
    }
  }
  part.orientation=input.orientation ?? part.orientation
  if (input.rotation) part.rotation=input.rotation
  for(const key of ['length','width','thickness'] as const) {
    if(input[key]!==undefined) part[key]=measured(input[key],key,true)
  }
  if((part.hardware==='screw'||part.hardware==='nail') && input.thickness!==undefined && part.thickness!==part.width)
    throw Error(input.id+' needs matching head width and thickness. Specify width only to set the diameter.')
  for(const axis of axes) {
    const link=input.anchors?.[axis]
    if(link) {
      if(input[axis]!==undefined) throw Error(input.id+' sets both '+axis+' and anchors.'+axis+'. Choose one.')
      part.anchors ??= {}
      part.anchors[axis]={
        target:link.target, from:link.from ?? 0, to:link.to ?? 0,
        offset:measured(link.offset ?? 0,'anchors.'+axis+'.offset'),
      }
    } else part[axis]=measured(input[axis] ?? 0,axis)
  }
  try {return normalizeHardware(part)}
  catch (e) {throw Error(input.id+' — '+(e as Error).message)}
}

// Parse and resolve the entire proposal before invoking any project storage.
export function parseDesignJson(text:string, name=''):Design {
  const title=name.trim()
  if (title.length>160) throw Error('Use at most 160 characters for the project name.')
  if (!text.trim()) return { title:title || 'Untitled project', unit:'in', parts:[] }
  if (text.length>4_194_304) throw Error('Use at most 4,194,304 characters of JSON.')
  text=text.trim().replace(/^```(?:json)?\s*\n([\s\S]*?)\n\s*```$/i,'$1').trim()
  if(/^https?:\/\//i.test(text)) throw Error('This is a plan link. Use Copy AI prompt, then give your assistant the link, cut list and measurements. Paste its JSON here.')
  let raw:unknown
  try {raw=JSON.parse(text)}
  catch(e){
    const match=/position (\d+)/.exec((e as Error).message)
    const line=match?text.slice(0,Number(match[1])).split('\n').length:undefined
    throw Error('Invalid JSON'+(line?' near line '+line:'')+'. Paste one object with double-quoted keys. Check commas and brackets.')
  }
  const exact=typeof raw==='object' && raw!==null && 'measurements' in raw && raw.measurements==='exact-inches'
  const parsed=exact ? exactSchema.safeParse(raw) : schema.safeParse(raw)
  if (!parsed.success) {
    throw Error(parsed.error.issues.slice(0,8).map(issue=>{
      const path=issue.path.map(k=>typeof k==='number'?'['+k+']':'.'+String(k)).join('').slice(1)
      return (path || 'Design')+' — '+issue.message
    }).join('\n'))
  }
  const {data}=parsed
  const errors:string[]=[]
  const parts:Part[]=[]
  function collect(build:()=>Part){
    try { parts.push(build()) } catch(e){ errors.push((e as Error).message) }
  }
  if('measurements' in data) for(const item of data.parts)collect(()=>exactPartFromJSON(item))
  else for(const item of data.parts)collect(()=>partFromJSON(item,data.unit))
  if(errors.length)throw Error(errors.slice(0,8).join('\n')+'\nExamples include 12, "3/4 in" and "20 mm".')
  const ids=new Set<string>()
  for (const item of parts) {
    if(ids.has(item.id)) throw Error('Duplicate part ID '+item.id+'. Use a unique ID for each part.')
    ids.add(item.id)
  }
  for (const item of parts) for (const axis of axes) {
    const target=item.anchors?.[axis]?.target
    if(target && !ids.has(target)) throw Error(item.id+'.anchors.'+axis+' targets missing part '+target+'.')
  }
  const stock='measurements' in data?data.stock:data.stock && stockFromJSON(data.stock,data.unit)
  return resolve({title:title || (exact ? data.title : data.title?.trim()) || 'Untitled project',unit:data.unit,parts,
    ...(stock ? {stock} : {})})
}
