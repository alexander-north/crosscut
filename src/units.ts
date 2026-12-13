import type {Unit} from './model'
export function measure(value:number, unit:Unit) {
  if(unit==='mm') return String(+(value*25.4).toFixed(5))
  const n=Math.abs(value)
  for(const d of [2,4,8,16,32,64,3,6,12,24]) {
    const a=Math.round(n*d)
    if(Math.abs(a/d-n)>1e-9) continue
    if(a%d===0) return String(Math.round(value))
    return (value<0?'-':'')+(a>=d?Math.floor(n)+' ':'')+(a%d)+'/'+d
  }
  return String(+value.toFixed(6))
}
export function format(value:number, unit:Unit):string {
  return measure(value,unit)+(unit==='mm'?' mm':'″')
}
export function parseLength(input:string,unit:Unit):number {
  let s=input.trim().toLowerCase().replace(/[−–]/g,'-').replace(/[½¼¾⅛⅜⅝⅞]/g,c=>' '+['1/2','1/4','3/4','1/8','3/8','5/8','7/8']['½¼¾⅛⅜⅝⅞'.indexOf(c)]).trim()
  const suffix=s.match(/(mm|cm|inches|inch|in|″|")$/)?.[0]
  if(suffix) s=s.slice(0,-suffix.length).trim()
  const m=s.match(/^([+-]?)(?:(\d+)[ -]+)?(\d+)\s*\/\s*(\d+)$/)
  const n=m?(m[1]==='-'?-1:1)*(Number(m[2]||0)+Number(m[3])/Number(m[4])):/^[+-]?(?:\d+\.?\d*|\.\d+)$/.test(s)?Number(s):NaN
  return (suffix||unit)==='mm'?n/25.4:suffix==='cm'?n/2.54:n
}
