import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { parseDesignJson, designJsonSchema } from '../src/designJson'
import { designPrompt, exampleJSON } from '../src/designPrompt'
import { hardwareTypes, size, type Design, type Part } from '../src/model'
import { exportDesignJson } from '../src/exportDesign'
import { example, resolve } from '../src/design'

const board = {id:'Rail-1',length:36,width:'3 1/2',thickness:'3/4'}
const input = (parts:unknown[],unit='in') => JSON.stringify({version:1,unit,parts})

test('the public v1 files match the validator and the example copied in the AI prompt',()=>{
  const schema = readFileSync(new URL('../public/design-v1.schema.json',import.meta.url),'utf8')
  const sample = readFileSync(new URL('../public/design-v1.example.json',import.meta.url),'utf8')
  assert.deepEqual(JSON.parse(schema),designJsonSchema())
  assert.deepEqual(JSON.parse(sample),JSON.parse(exampleJSON))
  assert.ok(designPrompt.includes(exampleJSON))
  const design=parseDesignJson(sample)
  const [shelf,back,left,right,wall]=design.parts
  assert.equal(design.title,'Wall shelf')
  assert.deepEqual(size(shelf),{x:28,y:.75,z:4.5})
  assert.deepEqual([shelf.x,shelf.y,shelf.z],[1,3,.75])
  assert.equal(left.y,0)
  assert.equal(left.y+size(left).y,shelf.y)
  assert.equal(right.x,26)
  assert.equal(right.hardware,'l-bracket')
  assert.equal(wall.kind,'reference')
  assert.equal(wall.z+size(wall).z,back.z)
  const changed=resolve({...design,parts:design.parts.map(p=>p===back?{...p,x:5}:p)})
  assert.equal(changed.parts[0].x,6)
  assert.equal(changed.parts[2].x,3)
})

test('a typed title wins, and blank text creates a blank design',()=>{
  assert.deepEqual(parseDesignJson('  ', ' Bench '),{title:'Bench',unit:'in',parts:[]})
  assert.equal(parseDesignJson(exampleJSON,' Custom ').title,'Custom')
  assert.equal(parseDesignJson(input([board])).title,'Untitled project')
})

test('metric, fractional, explicit and signed measurements keep typed precision',()=>{
  const [part]=parseDesignJson(input([{...board,length:500,width:'4 1/2 in',thickness:'18 mm',
    x:-40,y:'-1/2 in',z:'12.6',orientation:'yzx'}],'mm')).parts
  assert.deepEqual(size(part),{x:18/25.4,y:500/25.4,z:4.5})
  assert.deepEqual([part.x,part.y,part.z],[-40/25.4,-.5,12.6/25.4])
  assert.equal(part.id,board.id)
})

test('hardware presets retain physical sizes and overrides use the project unit',()=>{
  const hardware=hardwareTypes.map(type=>({id:type,kind:'hardware',hardware:type}))
  const {parts}=parseDesignJson(input(hardware,'mm'))
  assert.deepEqual(parts.map(p=>p.hardware),hardwareTypes)
  assert.equal(parts[0].length,2)
  const [screw]=parseDesignJson(input([{...hardware[0],length:40,width:8,gauge:3}],'mm')).parts
  assert.equal(screw.length,40/25.4)
  assert.equal(screw.thickness,screw.width)
  assert.equal(screw.gauge,3/25.4)
  assert.throws(()=>parseDesignJson(input([{...hardware[0],width:.5,thickness:.75}])),/matching/)
  assert.throws(()=>parseDesignJson(input([{...hardware[0],gauge:1}])),/shaft/)
  assert.throws(()=>parseDesignJson(input([{...hardware[5],gauge:1}])),/thickness/)
})

test('invalid JSON, IDs, units, unknown fields and bad measurements never produce a partial design',()=>{
  assert.throws(()=>parseDesignJson('{bad'),/Invalid JSON/)
  assert.throws(()=>parseDesignJson('{"version":2,"unit":"in","parts":[]}'),/version/)
  assert.throws(()=>parseDesignJson(input([board],'cm')),/unit/)
  assert.throws(()=>parseDesignJson(input([])),/parts/)
  assert.throws(()=>parseDesignJson(input([board,board])),/Duplicate/)
  assert.throws(()=>parseDesignJson(input(Array(501).fill(board))),/500/)
  for(const change of [{id:'bad id'},{id:'a'.repeat(33)},{id:'__proto__'},{id:1},{length:0},
    {width:'1/0'},{thickness:'-1/8'},{length:1e7},{length:'0.001'},{z:'x'},
    {kind:'hardware',hardware:'bogus'},{orientation:'xyy'},{lengths:4},{kind:'board',hardware:'nail'}]){
    assert.throws(()=>parseDesignJson(input([board,{...board,id:'candidate',...change}])),/candidate|parts\[1\]/)
  }
})

test('reject invalid, competing, missing and cyclic attachments before storage',()=>{
  const a={...board,id:'a',anchors:{x:{target:'b',offset:'-1/2'}}}
  const b={...board,id:'b',x:2}
  assert.equal(parseDesignJson(input([a,b])).parts[0].x,1.5)
  assert.throws(()=>parseDesignJson(input([a])),/missing part b/)
  assert.throws(()=>parseDesignJson(input([{...a,x:0},b])),/both x/)
  assert.throws(()=>parseDesignJson(input([a,{...b,anchors:{z:{target:'a'}}}])),/circular/)
  assert.throws(()=>parseDesignJson(input([{...a,anchors:{y:{target:'b',to:.3}}},b])),/anchors.y.to/)
})
test('exact export preserves a blank project and omits private and revision fields',()=>{
  const blank:Design={title:'New drawing',unit:'mm',parts:[]}
  assert.deepEqual(parseDesignJson(exportDesignJson(blank)),blank)
  const original=example()
  const document={
    ...original,owner:'private',id:'private',revision:'private',updatedAt:'private',
    parts:original.parts.map(p=>({...p,extra:'private'})),
  }
  const text=exportDesignJson(document)
  assert.ok(!text.includes('private'))
  assert.deepEqual(parseDesignJson(text),original)
  assert.equal(parseDesignJson(text,'Rename').title,'Rename')
})

test('mixed units, off-grid locations and anchored rotated parts round-trip without drift',()=>{
  const first=parseDesignJson(input([{...board,length:'427 mm',width:'3 1/2 in',thickness:'20 mm',
    rotation:['z','x','-z'],x:'1/2 in',y:'-16 mm',z:'7/16 in'}],'mm'))
  const rail={...first.parts[0],x:1/3,y:-Math.SQRT2/3,z:1.23e-8}
  const shelf:Part={...rail,id:'P2',rotation:['-x','-y','z'],anchors:{
    x:{target:rail.id,from:.5,to:.5,offset:-2/3},
    y:{target:rail.id,from:0,to:1,offset:1/29},
  }}
  const original=resolve({...first,parts:[shelf,rail]})
  let next=original
  for (let i=0;i<3;i++) next=parseDesignJson(exportDesignJson(next))
  assert.deepEqual(next,original)
  const portable=JSON.parse(exportDesignJson(original))
  assert.equal(portable.measurements,'exact-inches')
  assert.equal(portable.unit,'mm')
  assert.equal(portable.parts[0].x,undefined)
  assert.equal(portable.parts[1].x,rail.x)
  assert.equal(portable.parts[0].anchors.x.offset,-2/3)
  portable.parts[0].x=2
  assert.throws(()=>parseDesignJson(JSON.stringify(portable)),/one position/)
})

test('legacy clamp envelopes, hardware, references and empty labels remain editable',()=>{
  const original=example()
  const clamp=original.parts.find(part=>part.kind==='hardware')!
  delete clamp.hardware
  delete clamp.gauge
  clamp.width=0.4
  clamp.material=''
  clamp.anchors={}
  const restored=parseDesignJson(exportDesignJson(original))
  assert.deepEqual(restored,original)
  const all=parseDesignJson(input(hardwareTypes.map(hardware=>({kind:'hardware',id:hardware,hardware}))))
  assert.deepEqual(parseDesignJson(exportDesignJson(all)),all)
})

test('ordered world-axis turns reject unsupported or oversized sequences on either import path',()=>{
  const valid=['x','-y','z','-x','y','-z']
  const parsed=parseDesignJson(input([{...board,rotation:valid}]))
  assert.deepEqual(parsed.parts[0].rotation,valid)
  for (const rotation of [['X'],['z','bad'],Array(257).fill('y'),[2],null,'xy']) {
    assert.throws(()=>parseDesignJson(input([{...board,rotation}])),/rotation/)
    const exact=JSON.parse(exportDesignJson(parsed))
    exact.parts[0].rotation=rotation
    assert.throws(()=>parseDesignJson(JSON.stringify(exact)),/rotation/)
  }
})
