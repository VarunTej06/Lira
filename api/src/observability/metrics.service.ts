import { Injectable } from '@nestjs/common';

type Labels = Record<string, string | number>;
interface Histogram { name: string; labels: Labels; counts: number[]; sum: number; count: number }

/** Upper bounds in seconds, from a fast answer to the 30 s provider timeout. */
const BUCKETS = [0.05, 0.1, 0.25, 0.5, 1, 2.5, 5, 10, 30];

const labelText = (labels: Labels): string => {
  const entries = Object.entries(labels);
  return entries.length ? `{${entries.map(([k, v]) => `${k}="${v}"`).join(',')}}` : '';
};

/** Counters and histograms for what matters: requests, sign-ups, sign-ins, locks, readiness, model calls. Served as plain text at /metrics, which the public site never forwards. */
@Injectable()
export class MetricsService {
  private readonly counters = new Map<string, number>();
  private readonly histograms = new Map<string, Histogram>();

  inc(name: string, labels: Labels = {}, amount = 1): void {
    if (!Number.isFinite(amount) || amount <= 0) return;
    const key = `${name}${labelText(labels)}`;
    this.counters.set(key, (this.counters.get(key) ?? 0) + amount);
  }

  /** Records one measurement, in seconds, in the histogram of that name and labels. */
  observe(name: string, labels: Labels, seconds: number): void {
    if (!Number.isFinite(seconds) || seconds < 0) return;
    const key = `${name}${labelText(labels)}`;
    let h = this.histograms.get(key);
    if (!h) { h = { name, labels, counts: BUCKETS.map(() => 0), sum: 0, count: 0 }; this.histograms.set(key, h); }
    BUCKETS.forEach((bound, i) => { if (seconds <= bound) h.counts[i] += 1; });
    h.sum += seconds;
    h.count += 1;
  }

  private renderHistograms(): string[] {
    const lines: string[] = [];
    let typed = '';
    for (const [, h] of [...this.histograms.entries()].sort(([a], [b]) => a.localeCompare(b))) {
      if (typed !== h.name) { lines.push(`# TYPE ${h.name} histogram`); typed = h.name; }
      for (const [i, bound] of BUCKETS.entries()) lines.push(`${h.name}_bucket${labelText({ ...h.labels, le: bound })} ${h.counts[i]}`);
      lines.push(`${h.name}_bucket${labelText({ ...h.labels, le: '+Inf' })} ${h.count}`, `${h.name}_sum${labelText(h.labels)} ${h.sum}`, `${h.name}_count${labelText(h.labels)} ${h.count}`);
    }
    return lines;
  }

  render(): string {
    const counters = [...this.counters.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([k, v]) => `${k} ${v}`);
    return `${[...counters, ...this.renderHistograms()].join('\n')}\n`;
  }
}
