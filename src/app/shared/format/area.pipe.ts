import { Pipe, PipeTransform } from '@angular/core';

/**
 * Display-only rounding for measurements the server stores with floating-point noise
 * (399.999984, 239.99999039999997). Two decimals, trailing zeros dropped; the stored value is
 * never touched. Missing or non-finite input shows an em dash.
 */
export function displayMeasure(value: number | null | undefined, decimals = 2): string {
  if (typeof value !== 'number' || !Number.isFinite(value)) return '—';
  return String(Number(value.toFixed(decimals)));
}

@Pipe({ name: 'measure' })
export class MeasurePipe implements PipeTransform {
  transform(value: number | null | undefined, decimals = 2): string {
    return displayMeasure(value, decimals);
  }
}
