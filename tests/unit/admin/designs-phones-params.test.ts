import { describe, expect, it } from 'vitest';
import { MAX_PHONE_QUERY_LENGTH, parsePhonesParams, phonesHref } from '@/app/admin/designs/phones-params';

describe('parsePhonesParams', () => {
  it('no params: no search, no notice', () => {
    expect(parsePhonesParams({})).toEqual({ q: '', search: '', error: null });
  });

  it('keeps the search as typed and gives storage the text with its digits normalised', () => {
    expect(parsePhonesParams({ q: ' 0770  123 ' })).toEqual({ q: '0770 123', search: '0770 123', error: null });
    expect(parsePhonesParams({ q: '+964 770 123' }).search).toBe('+964 770 123');
    expect(parsePhonesParams({ q: '٠٧٧٠١٢٣' }).search).toBe('0770123');
  });

  it('a short or non-phone search is still sent to storage (which then matches nothing), never dropped to the full list', () => {
    expect(parsePhonesParams({ q: '07' })).toMatchObject({ q: '07', search: '07' });
    expect(parsePhonesParams({ q: '770' }).search).toBe('770');
    expect(parsePhonesParams({ q: 'abc' }).search).toBe('abc');
    expect(parsePhonesParams({ q: '   ' })).toMatchObject({ q: '', search: '' });
  });

  it('cuts a long search', () => {
    expect(parsePhonesParams({ q: '7'.repeat(500) }).q).toHaveLength(MAX_PHONE_QUERY_LENGTH);
  });

  it('only known notices pass', () => {
    expect(parsePhonesParams({ error: 'invalid' }).error).toBe('invalid');
    expect(parsePhonesParams({ error: 'notReady' }).error).toBe('notReady');
    expect(parsePhonesParams({ error: 'failed' }).error).toBe('failed');
    expect(parsePhonesParams({ error: '<script>' }).error).toBeNull();
    expect(parsePhonesParams({ error: ['failed', 'x'] }).error).toBe('failed');
  });
});

describe('phonesHref', () => {
  it('is the plain page without a search or notice', () => {
    expect(phonesHref('')).toBe('/admin/designs/phones');
    expect(phonesHref('   ')).toBe('/admin/designs/phones');
  });

  it('carries the search and the notice', () => {
    expect(phonesHref('0770 123')).toBe('/admin/designs/phones?q=0770+123');
    expect(phonesHref('', 'failed')).toBe('/admin/designs/phones?error=failed');
    expect(phonesHref('770', 'invalid')).toBe('/admin/designs/phones?q=770&error=invalid');
  });

  it('cuts a long search', () => {
    expect(phonesHref('7'.repeat(500))).toBe(`/admin/designs/phones?q=${'7'.repeat(MAX_PHONE_QUERY_LENGTH)}`);
  });
});
