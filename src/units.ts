import type {Unit} from './model'
export function format(value:number, unit:Unit):string {
  return unit==='mm' ? +(value*25.4).toFixed(3)+' mm' : +value.toFixed(4)+'″'
}
