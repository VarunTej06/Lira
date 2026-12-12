import { describe, expect, it } from 'vitest';
import { MetricsService } from './metrics.service';

describe('the counters', () => {
  it('count per label set and print one line each, sorted', () => {
    const m = new MetricsService();
    m.inc('b_total', { outcome: 'ok' });
    m.inc('b_total', { outcome: 'ok' });
    m.inc('a_total');
    expect(m.render()).toBe('a_total 1\nb_total{outcome="ok"} 2\n');
  });
  it('add an amount other than one, and ignore one that is not a positive number', () => {
    const m = new MetricsService();
    m.inc('t_total', { direction: 'in' }, 25);
    m.inc('t_total', { direction: 'in' }, Number.NaN);
    m.inc('t_total', { direction: 'in' }, -3);
    expect(m.render()).toBe('t_total{direction="in"} 25\n');
  });
});

describe('the histograms', () => {
  it('print cumulative buckets, the sum and the count in the Prometheus text format', () => {
    const m = new MetricsService();
    m.observe('ai_request_duration_seconds', { provider: 'openai' }, 0.0625);
    m.observe('ai_request_duration_seconds', { provider: 'openai' }, 0.5);
    m.observe('ai_request_duration_seconds', { provider: 'openai' }, 64);
    const lines = m.render().split('\n');
    expect(lines).toContain('# TYPE ai_request_duration_seconds histogram');
    expect(lines).toContain('ai_request_duration_seconds_bucket{provider="openai",le="0.05"} 0');
    expect(lines).toContain('ai_request_duration_seconds_bucket{provider="openai",le="0.1"} 1');
    expect(lines).toContain('ai_request_duration_seconds_bucket{provider="openai",le="1"} 2');
    expect(lines).toContain('ai_request_duration_seconds_bucket{provider="openai",le="30"} 2');
    expect(lines).toContain('ai_request_duration_seconds_bucket{provider="openai",le="+Inf"} 3');
    expect(lines).toContain('ai_request_duration_seconds_sum{provider="openai"} 64.5625');
    expect(lines).toContain('ai_request_duration_seconds_count{provider="openai"} 3');
  });
  it('keep each label set apart, and write the type line once', () => {
    const m = new MetricsService();
    m.observe('d_seconds', { provider: 'a' }, 1);
    m.observe('d_seconds', { provider: 'b' }, 1);
    const out = m.render();
    expect(out.match(/# TYPE d_seconds histogram/g)).toHaveLength(1);
    expect(out).toContain('d_seconds_count{provider="a"} 1');
    expect(out).toContain('d_seconds_count{provider="b"} 1');
  });
  it('put a value exactly on a bound in that bucket, and drop a value that is not a number', () => {
    const m = new MetricsService();
    m.observe('e_seconds', {}, 0.1);
    m.observe('e_seconds', {}, Number.NaN);
    const out = m.render();
    expect(out).toContain('e_seconds_bucket{le="0.1"} 1');
    expect(out).toContain('e_seconds_count 1');
  });
});
